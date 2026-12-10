import { DEFAULT_QUBITS, GATES, INIT_CYCLE, MAX_COLUMNS, MAX_QUBITS, parseQuirkId, quirkIdFor } from "./gates";
import type { CircuitState, Column, GateEntry, InitValue, PlacedGate, QuirkCircuit } from "./types";

/** UI phase angle (radians) to a Quirk "Z^ft" formula divided by pi. */
export function phaseArgToQuirk(phi: string): string {
  return "(" + phi + ")/pi";
}

/** Reverse of phaseArgToQuirk. Any other formula f becomes "(f)*pi". */
export function phaseArgFromQuirk(arg: string | number): string {
  const s = String(arg).trim();
  const m = /^\((.*)\)\/pi$/.exec(s);
  if (m) return m[1];
  return "(" + s + ")*pi";
}

function entryFor(g: PlacedGate): GateEntry {
  const id = quirkIdFor(g);
  const def = GATES[g.gate];
  if (def.param === null) return id;
  const arg = g.arg ?? def.defaultArg ?? "";
  return { id, arg: g.gate === "Phase" ? phaseArgToQuirk(arg) : arg };
}

export function toQuirkJson(c: CircuitState): QuirkCircuit {
  const cols: GateEntry[][] = c.columns.map((col) => {
    const row: GateEntry[] = [];
    for (let w = 0; w < c.qubits; w++) {
      const cell = col[w] ?? null;
      row.push(cell === null ? 1 : entryFor(cell));
    }
    while (row.length > 0 && row[row.length - 1] === 1) row.pop();
    return row;
  });
  const out: QuirkCircuit = { cols };
  const init = c.init.slice();
  while (init.length > 0 && init[init.length - 1] === 0) init.pop();
  if (init.length > 0) out.init = init;
  return out;
}

export function toQuirkJsonText(c: CircuitState, pretty = false): string {
  return JSON.stringify(toQuirkJson(c), null, pretty ? 2 : undefined);
}

type ImportResult = { ok: true; circuit: CircuitState } | { ok: false; error: string };

function fail(error: string): ImportResult {
  return { ok: false, error };
}

function isEmpty(e: unknown): boolean {
  return e === 1 || e === null || e === undefined || e === "\u2026";
}

export function fromQuirkJson(input: unknown): ImportResult {
  let data: unknown = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input);
    } catch (e) {
      return fail("Not valid JSON: " + (e instanceof Error ? e.message : "parse error"));
    }
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return fail("Expected an object with a cols array");
  }
  const obj = data as { cols?: unknown; init?: unknown };
  if (!Array.isArray(obj.cols)) return fail("Missing cols array");
  if (obj.cols.length > MAX_COLUMNS) {
    return fail("Too many columns: " + obj.cols.length + " (max " + MAX_COLUMNS + ")");
  }

  let init: InitValue[] = [];
  if (obj.init !== undefined) {
    if (!Array.isArray(obj.init)) return fail("init must be an array");
    for (let i = 0; i < obj.init.length; i++) {
      const v: unknown = obj.init[i];
      if (!INIT_CYCLE.some((x) => x === v)) return fail("Bad init value for qubit q" + i);
    }
    init = obj.init as InitValue[];
    if (init.length > MAX_QUBITS) {
      return fail("Too many qubits: init has " + init.length + " (max " + MAX_QUBITS + ")");
    }
  }

  type Parsed = { wire: number; placed: PlacedGate };
  const parsedCols: Parsed[][] = [];
  let used = 0;

  for (let c = 0; c < obj.cols.length; c++) {
    const raw: unknown = obj.cols[c];
    if (!Array.isArray(raw)) return fail("Column " + (c + 1) + " is not an array");
    const cells: Parsed[] = [];
    for (let w = 0; w < raw.length; w++) {
      const e: unknown = raw[w];
      if (isEmpty(e)) continue;
      let id: unknown = e;
      let arg: unknown;
      if (typeof e === "object") {
        id = (e as { id?: unknown }).id;
        arg = (e as { arg?: unknown }).arg;
      }
      const where = "column " + (c + 1) + ", qubit q" + w;
      if (typeof id !== "string") return fail("Unreadable gate at " + where);
      const parsed = parseQuirkId(id);
      if (parsed === null) return fail("Unknown gate \"" + id + "\" at " + where);
      if (w + parsed.span > MAX_QUBITS) {
        return fail("Too many qubits: gate at " + where + " reaches q" + (w + parsed.span - 1) + " (max " + MAX_QUBITS + ")");
      }
      for (let k = w + 1; k < w + parsed.span && k < raw.length; k++) {
        if (!isEmpty(raw[k])) {
          return fail("Overlap at column " + (c + 1) + ", qubit q" + k + ": inside the span of " + id + " at q" + w);
        }
      }
      const def = GATES[parsed.gate];
      const placed: PlacedGate = { gate: parsed.gate, span: parsed.span };
      if (def.param !== null) {
        const a = arg === undefined || arg === null || arg === "" ? undefined : String(arg).trim();
        if (a === undefined) placed.arg = def.defaultArg;
        else placed.arg = parsed.gate === "Phase" ? phaseArgFromQuirk(a) : a;
      }
      cells.push({ wire: w, placed });
      used = Math.max(used, w + parsed.span);
      w += parsed.span - 1;
    }
    parsedCols.push(cells);
  }

  const qubits = Math.max(DEFAULT_QUBITS, used, init.length);
  const columns: Column[] = parsedCols.map((cells) => {
    const col: Column = Array(qubits).fill(null);
    for (const { wire, placed } of cells) col[wire] = placed;
    return col;
  });
  const fullInit: InitValue[] = Array(qubits).fill(0);
  init.forEach((v, i) => {
    fullInit[i] = v;
  });
  return { ok: true, circuit: { qubits, init: fullInit, columns } };
}
