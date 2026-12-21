import * as Y from "yjs";
import {
  DEFAULT_QUBITS,
  GATES,
  INIT_CYCLE,
  MAX_COLUMNS,
  MAX_FORMULA_LENGTH,
  MAX_QUBITS,
  MIN_QUBITS,
} from "../circuit-builder/gates";
import type { CircuitState, Column, InitValue, PlacedGate } from "../circuit-builder/types";

/**
 * Doc layout. Cells are keyed by column id and top wire, never by index:
 *   meta   Y.Map   { qubits }
 *   init   Y.Map   wire -> InitValue
 *   order  Y.Array column ids, left to right
 *   cols   Y.Map   column id -> Y.Map (wire -> PlacedGate JSON)
 * Peers can produce any shape of this (empty columns, overlaps, out-of-range
 * wires), so `readCircuit` normalises and every peer reads the same circuit.
 */

export const REMOTE_ORIGIN = "remote";
const SEED_ORIGIN = "seed";

type CellMap = Y.Map<unknown>;

function parts(doc: Y.Doc) {
  return {
    meta: doc.getMap<unknown>("meta"),
    init: doc.getMap<unknown>("init"),
    order: doc.getArray<unknown>("order"),
    cols: doc.getMap<unknown>("cols"),
  };
}

// ---------------------------------------------------------------- base64

const CHUNK = 0x8000;

export function toBase64(u: Uint8Array): string {
  let s = "";
  for (let i = 0; i < u.length; i += CHUNK) {
    s += String.fromCharCode(...u.subarray(i, i + CHUNK));
  }
  return btoa(s);
}

/** Throws on text that is not base64. */
export function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ---------------------------------------------------------------- normalisation

function normaliseQubits(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return DEFAULT_QUBITS;
  return Math.min(MAX_QUBITS, Math.max(MIN_QUBITS, Math.trunc(v)));
}

function normaliseInitValue(v: unknown): InitValue {
  return INIT_CYCLE.includes(v as InitValue) ? (v as InitValue) : 0;
}

function wireOf(key: string): number | null {
  const n = Number(key);
  return Number.isInteger(n) && n >= 0 && String(n) === key ? n : null;
}

function normaliseCell(raw: unknown, wire: number, qubits: number): PlacedGate | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as { gate?: unknown; span?: unknown; arg?: unknown };
  if (typeof r.gate !== "string" || !Object.hasOwn(GATES, r.gate)) return null;
  const def = GATES[r.gate as keyof typeof GATES];
  const hi = Math.min(def.maxSpan, qubits - wire);
  if (hi < def.minSpan) return null;
  const asked = typeof r.span === "number" && Number.isFinite(r.span) ? Math.trunc(r.span) : def.defaultSpan;
  const span = Math.min(hi, Math.max(def.minSpan, asked));
  const g: PlacedGate = { gate: def.key, span };
  if (def.param !== null) {
    const arg = typeof r.arg === "string" ? r.arg.trim().slice(0, MAX_FORMULA_LENGTH) : "";
    g.arg = arg === "" ? def.defaultArg : arg;
  }
  return g;
}

/** Clamps each cell, then keeps the lowest top wire where gates overlap. */
function normaliseColumn(entries: Iterable<[string, unknown]>, qubits: number): Column {
  const found: { wire: number; raw: unknown }[] = [];
  for (const [key, raw] of entries) {
    const wire = wireOf(key);
    if (wire !== null && wire < qubits) found.push({ wire, raw });
  }
  found.sort((a, b) => a.wire - b.wire);
  const col: Column = Array<PlacedGate | null>(qubits).fill(null);
  let covered = 0;
  for (const { wire, raw } of found) {
    if (wire < covered) continue;
    const g = normaliseCell(raw, wire, qubits);
    if (g === null) continue;
    col[wire] = g;
    covered = wire + g.span;
  }
  return col;
}

function isEmpty(col: Column): boolean {
  return col.every((g) => g === null);
}

function gateCount(col: Column): number {
  let n = 0;
  for (const g of col) if (g !== null) n++;
  return n;
}

interface Entry {
  id: string;
  column: Column;
}

/** Every distinct column id in `order`, empty ones included, plus raw indexes to clean up. */
function effectiveColumns(doc: Y.Doc, qubits: number): { entries: Entry[]; extras: number[] } {
  const { order, cols } = parts(doc);
  const seen = new Set<string>();
  const entries: Entry[] = [];
  const extras: number[] = [];
  order.toArray().forEach((id, i) => {
    if (typeof id !== "string" || seen.has(id)) {
      extras.push(i);
      return;
    }
    seen.add(id);
    const map = cols.get(id);
    const cells: [string, unknown][] = [];
    if (map instanceof Y.Map) (map as CellMap).forEach((v, k) => cells.push([k, v]));
    entries.push({ id, column: normaliseColumn(cells, qubits) });
  });
  return { entries, extras };
}

function readQubits(doc: Y.Doc): number {
  return normaliseQubits(parts(doc).meta.get("qubits"));
}

export function readCircuit(doc: Y.Doc): CircuitState {
  const { init } = parts(doc);
  const qubits = readQubits(doc);
  const values: InitValue[] = [];
  for (let w = 0; w < qubits; w++) values.push(normaliseInitValue(init.get(String(w))));
  const columns = effectiveColumns(doc, qubits)
    .entries.map((e) => e.column)
    .filter((c) => !isEmpty(c))
    .slice(0, MAX_COLUMNS);
  return { qubits, init: values, columns };
}

/** The circuit `readCircuit` would return for a doc holding exactly `c`. */
function normaliseCircuit(c: CircuitState): CircuitState {
  const qubits = normaliseQubits(c.qubits);
  const init: InitValue[] = [];
  for (let w = 0; w < qubits; w++) init.push(normaliseInitValue(c.init[w]));
  const columns = c.columns
    .map((col) => normaliseColumn(col.map((g, w): [string, unknown] => [String(w), g]), qubits))
    .filter((col) => !isEmpty(col))
    .slice(0, MAX_COLUMNS);
  return { qubits, init, columns };
}

function cellEq(a: PlacedGate | null, b: PlacedGate | null): boolean {
  if (a === null || b === null) return a === b;
  return a.gate === b.gate && a.span === b.span && a.arg === b.arg;
}

function circuitEq(a: CircuitState, b: CircuitState): boolean {
  if (a.qubits !== b.qubits || a.columns.length !== b.columns.length) return false;
  if (a.init.some((v, i) => v !== b.init[i])) return false;
  return a.columns.every((col, i) => col.every((g, w) => cellEq(g, b.columns[i][w])));
}

function rawEq(raw: unknown, want: PlacedGate): boolean {
  if (typeof raw !== "object" || raw === null) return false;
  const r = raw as { gate?: unknown; span?: unknown; arg?: unknown };
  return r.gate === want.gate && r.span === want.span && r.arg === want.arg;
}

// ---------------------------------------------------------------- writing

const counters = new WeakMap<Y.Doc, number>();

function newColumnId(doc: Y.Doc): string {
  const { cols } = parts(doc);
  let n = counters.get(doc) ?? 0;
  let id: string;
  do {
    n += 1;
    id = `${doc.clientID.toString(36)}-${n}`;
  } while (cols.has(id));
  counters.set(doc, n);
  return id;
}

type Op = { k: "keep"; i: number; j: number } | { k: "del"; i: number } | { k: "ins"; j: number };

function diffCost(a: Column, b: Column): number {
  let n = 0;
  const len = Math.max(a.length, b.length);
  for (let w = 0; w < len; w++) if (!cellEq(a[w] ?? null, b[w] ?? null)) n++;
  return n;
}

/**
 * Edit-distance alignment of the doc's columns with the wanted ones. A match
 * costs the cells that differ; deleting or inserting costs the gates in the column.
 * Ties prefer keeping a column, so ids stay stable.
 */
function align(cur: Column[], want: Column[]): Op[] {
  const n = cur.length;
  const m = want.length;
  const curCost = cur.map(gateCount);
  const wantCost = want.map(gateCount);
  const w = m + 1;
  const dp = new Int32Array((n + 1) * w);
  for (let i = 1; i <= n; i++) dp[i * w] = dp[(i - 1) * w] + curCost[i - 1];
  for (let j = 1; j <= m; j++) dp[j] = dp[j - 1] + wantCost[j - 1];
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const keep = dp[(i - 1) * w + j - 1] + diffCost(cur[i - 1], want[j - 1]);
      const del = dp[(i - 1) * w + j] + curCost[i - 1];
      const ins = dp[i * w + j - 1] + wantCost[j - 1];
      dp[i * w + j] = Math.min(keep, del, ins);
    }
  }
  const ops: Op[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const here = dp[i * w + j];
    if (i > 0 && j > 0 && here === dp[(i - 1) * w + j - 1] + diffCost(cur[i - 1], want[j - 1])) {
      ops.push({ k: "keep", i: i - 1, j: j - 1 });
      i--;
      j--;
    } else if (i > 0 && here === dp[(i - 1) * w + j] + curCost[i - 1]) {
      ops.push({ k: "del", i: i - 1 });
      i--;
    } else {
      ops.push({ k: "ins", j: j - 1 });
      j--;
    }
  }
  return ops.reverse();
}

/** Brings one column's Y.Map to exactly `want`, touching only cells that differ. */
function syncCells(map: CellMap, want: Column): void {
  const wanted = new Set<string>();
  want.forEach((g, w) => {
    if (g === null) return;
    const key = String(w);
    wanted.add(key);
    if (!rawEq(map.get(key), g)) map.set(key, { ...g });
  });
  const stale: string[] = [];
  map.forEach((_v, k) => {
    if (!wanted.has(k)) stale.push(k);
  });
  for (const k of stale) map.delete(k);
}

/**
 * Writes `next` into the doc in one transaction tagged `origin`. Returns false,
 * and emits no update, when the doc already reads as `next`.
 */
export function writeCircuit(doc: Y.Doc, next: CircuitState, origin: string): boolean {
  const want = normaliseCircuit(next);
  if (circuitEq(readCircuit(doc), want)) return false;
  const { meta, init, order, cols } = parts(doc);
  const curQubits = readQubits(doc);

  doc.transact(() => {
    if (curQubits !== want.qubits) meta.set("qubits", want.qubits);

    const staleInit: string[] = [];
    init.forEach((_v, k) => {
      const w = wireOf(k);
      if (w === null || w >= want.qubits) staleInit.push(k);
    });
    for (const k of staleInit) init.delete(k);
    want.init.forEach((v, w) => {
      if (normaliseInitValue(init.get(String(w))) !== v) init.set(String(w), v);
    });

    const { entries, extras } = effectiveColumns(doc, curQubits);
    for (const i of [...extras].reverse()) order.delete(i, 1);

    const ops = align(
      entries.map((e) => e.column),
      want.columns,
    );
    let pos = 0;
    for (const op of ops) {
      if (op.k === "keep") {
        const id = entries[op.i].id;
        let map = cols.get(id);
        if (!(map instanceof Y.Map)) {
          map = new Y.Map();
          cols.set(id, map);
        }
        syncCells(map as CellMap, want.columns[op.j]);
        pos++;
      } else if (op.k === "del") {
        order.delete(pos, 1);
        cols.delete(entries[op.i].id);
      } else {
        const id = newColumnId(doc);
        order.insert(pos, [id]);
        const map: CellMap = new Y.Map();
        cols.set(id, map);
        syncCells(map, want.columns[op.j]);
        pos++;
      }
    }
  }, origin);
  return true;
}

// ---------------------------------------------------------------- doc and snapshots

export function createCircuitDoc(seed?: CircuitState, origin: string = SEED_ORIGIN): Y.Doc {
  const doc = new Y.Doc();
  if (seed) writeCircuit(doc, seed, origin);
  return doc;
}

/** Full state as base64, for snapshots. */
export function encodeState(doc: Y.Doc): string {
  return toBase64(Y.encodeStateAsUpdate(doc));
}

/** Merges a base64 update or snapshot into the doc. Throws on text that is not base64. */
export function applyState(doc: Y.Doc, b64: string, origin: string = REMOTE_ORIGIN): void {
  Y.applyUpdate(doc, fromBase64(b64), origin);
}
