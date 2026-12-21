import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import {
  REMOTE_ORIGIN,
  applyState,
  createCircuitDoc,
  encodeState,
  fromBase64,
  readCircuit,
  toBase64,
  writeCircuit,
} from "../circuit-doc.ts";
import { bindDoc } from "../sync.ts";
import { PEER_COLOURS } from "../types.ts";
import { GATES, MAX_COLUMNS, MAX_QUBITS } from "../../circuit-builder/gates.ts";
import { builderReducer, emptyCircuit, initialBuilderState } from "../../circuit-builder/state.ts";

// ---------------------------------------------------------------- harness

/** Seeded PRNG so fuzz failures replay. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * In-memory broadcast network. Messages sit in `queue` until `flush`, which is
 * the "delay". `flush` can drop, duplicate and reorder each batch.
 */
class Net {
  constructor() {
    this.peers = new Map();
    this.queue = [];
    this.sent = [];
  }
  wire(id) {
    const subs = new Set();
    this.peers.set(id, subs);
    return {
      send: (m) => {
        this.sent.push({ from: id, m });
        for (const other of this.peers.keys()) {
          if (other !== id) this.queue.push({ to: other, m: structuredClone(m) });
        }
        return Promise.resolve();
      },
      subscribe: (fn) => {
        subs.add(fn);
        return () => subs.delete(fn);
      },
    };
  }
  /** Delivers queued messages, including any they cause, until the queue is empty. */
  flush({ drop = () => false, dup = false, reorder = null, maxRounds = 50 } = {}) {
    for (let round = 0; this.queue.length > 0; round++) {
      assert.ok(round < maxRounds, "message storm: flush did not settle");
      let batch = this.queue.splice(0);
      batch = batch.filter((d) => !drop(d));
      if (dup) batch = batch.flatMap((d) => [d, structuredClone(d)]);
      if (reorder === "reverse") batch.reverse();
      else if (typeof reorder === "function") batch = reorder(batch);
      for (const d of batch) for (const fn of [...this.peers.get(d.to)]) fn(structuredClone(d.m));
    }
  }
  /** Delivers only messages that pass `pick`, leaving the rest queued. */
  deliverWhere(pick) {
    const now = this.queue.filter(pick);
    this.queue = this.queue.filter((d) => !pick(d));
    for (const d of now) for (const fn of [...this.peers.get(d.to)]) fn(structuredClone(d.m));
  }
}

function makePeer(net, id, { seed } = {}) {
  const doc = createCircuitDoc(seed, id);
  const sync = bindDoc(doc, net.wire(id), id);
  return { id, doc, sync };
}

/** Applies a builder action on the peer's current view, then writes the result. */
function act(peer, action) {
  const before = readCircuit(peer.doc);
  const state = builderReducer(initialBuilderState(before), action);
  return writeCircuit(peer.doc, state.history.present, peer.id);
}

const place = (gate, col, wire) => ({ type: "place", gate, at: { col, wire } });
const move = (fc, fw, tc, tw) => ({ type: "move", from: { col: fc, wire: fw }, to: { col: tc, wire: tw } });
const remove = (col, wire) => ({ type: "remove", at: { col, wire } });

function assertValid(c) {
  assert.ok(Number.isInteger(c.qubits) && c.qubits >= 1 && c.qubits <= MAX_QUBITS, "qubits in range");
  assert.equal(c.init.length, c.qubits);
  assert.ok(c.columns.length <= MAX_COLUMNS);
  for (const col of c.columns) {
    assert.equal(col.length, c.qubits, "column length equals qubits");
    assert.ok(col.some((g) => g !== null), "no empty columns");
    let covered = 0;
    col.forEach((g, w) => {
      if (g === null) return;
      const def = GATES[g.gate];
      assert.ok(def, `known gate ${g.gate}`);
      assert.ok(Number.isInteger(g.span) && g.span >= def.minSpan && g.span <= def.maxSpan);
      assert.ok(w + g.span <= c.qubits, "span fits");
      assert.ok(w >= covered, "gates do not overlap");
      covered = w + g.span;
      if (def.param === null) assert.equal(g.arg, undefined);
      else assert.equal(typeof g.arg, "string");
    });
  }
}

/** Delivers everything, has every peer ask for a sync, and checks they all match. */
function converge(net, peers, flushOpts) {
  net.flush(flushOpts);
  for (const p of peers) p.sync.requestSync();
  net.flush();
  const first = readCircuit(peers[0].doc);
  assertValid(first);
  for (const p of peers.slice(1)) {
    assert.deepEqual(readCircuit(p.doc), first, `${p.id} matches ${peers[0].id}`);
  }
  return first;
}

function trio() {
  const net = new Net();
  const a = makePeer(net, "a");
  const b = makePeer(net, "b");
  const c = makePeer(net, "c");
  return { net, a, b, c, all: [a, b, c] };
}

function duo(circuitActions = []) {
  const net = new Net();
  const a = makePeer(net, "a");
  const b = makePeer(net, "b");
  for (const action of circuitActions) act(a, action);
  converge(net, [a, b]);
  return { net, a, b, all: [a, b] };
}

// ---------------------------------------------------------------- basics

test("base64 round trips bytes of every length", () => {
  for (const n of [0, 1, 2, 3, 100, 70000]) {
    const u = new Uint8Array(n).map((_, i) => (i * 31) % 256);
    const s = toBase64(u);
    assert.equal(typeof s, "string");
    assert.match(s, /^[A-Za-z0-9+/]*={0,2}$/);
    assert.deepEqual(fromBase64(s), u);
  }
});

test("peer colours are four hex strings", () => {
  assert.equal(PEER_COLOURS.length, 4);
  for (const c of PEER_COLOURS) assert.match(c, /^#[0-9a-f]{6}$/);
});

test("a fresh doc reads as the empty circuit", () => {
  const doc = createCircuitDoc();
  assert.deepEqual(readCircuit(doc), emptyCircuit());
});

test("createCircuitDoc seeds a circuit that reads back", () => {
  const seed = {
    qubits: 3,
    init: [0, "+", 1],
    columns: [
      [{ gate: "H", span: 1 }, null, null],
      [null, { gate: "Rx", span: 1, arg: "pi/3" }, null],
      [{ gate: "QFT", span: 3 }, null, null],
    ],
  };
  assert.deepEqual(readCircuit(createCircuitDoc(seed)), seed);
});

test("writeCircuit of an unchanged circuit returns false and emits no update", () => {
  const doc = createCircuitDoc({
    qubits: 2,
    init: [0, 0],
    columns: [[{ gate: "H", span: 1 }, null]],
  });
  let updates = 0;
  doc.on("update", () => updates++);
  const same = readCircuit(doc);
  assert.equal(writeCircuit(doc, same, "u"), false);
  assert.equal(writeCircuit(doc, structuredClone(same), "u"), false);
  assert.equal(updates, 0);
  const changed = structuredClone(same);
  changed.columns[0][1] = { gate: "X", span: 1 };
  assert.equal(writeCircuit(doc, changed, "u"), true);
  assert.equal(updates, 1);
  assert.deepEqual(readCircuit(doc), changed);
  assert.equal(writeCircuit(doc, changed, "u"), false);
  assert.equal(updates, 1);
});

test("writeCircuit uses the given origin and one transaction per call", () => {
  const doc = createCircuitDoc();
  const origins = [];
  doc.on("update", (_u, origin) => origins.push(origin));
  const next = initialBuilderState();
  let s = builderReducer(next, place("H", 0, 0));
  s = builderReducer(s, place("X", 1, 1));
  s = builderReducer(s, { type: "addQubit" });
  assert.equal(writeCircuit(doc, s.history.present, "me"), true);
  assert.deepEqual(origins, ["me"]);
});

test("writeCircuit is idempotent for values that normalise (arg on a plain gate, empty column)", () => {
  const doc = createCircuitDoc();
  const messy = {
    qubits: 2,
    init: [0, 0],
    columns: [[{ gate: "H", span: 1, arg: "junk" }, null], [null, null]],
  };
  assert.equal(writeCircuit(doc, messy, "u"), true);
  assert.deepEqual(readCircuit(doc).columns, [[{ gate: "H", span: 1 }, null]]);
  assert.equal(writeCircuit(doc, messy, "u"), false);
});

test("writeCircuit keeps column ids across an edit", () => {
  const doc = createCircuitDoc();
  act({ doc, id: "u" }, place("H", 0, 0));
  act({ doc, id: "u" }, place("X", 1, 1));
  const ids = () => doc.getArray("order").toArray();
  const before = ids();
  assert.equal(before.length, 2);
  act({ doc, id: "u" }, place("Z", 1, 0));
  assert.deepEqual(ids(), before);
  act({ doc, id: "u" }, remove(0, 0));
  assert.deepEqual(ids(), [before[1]]);
});

// ---------------------------------------------------------------- normalisation

test("readCircuit normalises hostile raw data into a valid circuit", () => {
  const doc = new Y.Doc();
  doc.transact(() => {
    doc.getMap("meta").set("qubits", 99);
    const init = doc.getMap("init");
    init.set("0", "+");
    init.set("1", "bogus");
    init.set("2", 1);
    init.set("40", 1);
    const order = doc.getArray("order");
    order.push(["c1", "c1", "c2", "c3", "ghost", "c4"]);
    const cols = doc.getMap("cols");
    const c1 = new Y.Map();
    c1.set("0", { gate: "QFT", span: 3 });
    c1.set("1", { gate: "H", span: 1 }); // inside the QFT: dropped
    c1.set("3", { gate: "X", span: 1 });
    c1.set("12", { gate: "X", span: 1 }); // past MAX_QUBITS
    c1.set("x", { gate: "X", span: 1 });
    cols.set("c1", c1);
    const c2 = new Y.Map();
    c2.set("0", { gate: "Nope", span: 1 });
    c2.set("1", { gate: "H", span: 1 });
    c2.get("1");
    cols.set("c2", c2);
    const c3 = new Y.Map();
    c3.set("9", { gate: "Chance", span: 10 }); // clamped to the wires left
    c3.set("2", { gate: "H", span: Number.NaN });
    c3.set("5", { gate: "Rz", span: 1, arg: "" });
    c3.set("6", { gate: "Swap", span: 1, arg: "pi" });
    c3.set("7", { gate: "Rz", span: 1, arg: 7 });
    cols.set("c3", c3);
    cols.set("c4", new Y.Map()); // empty
  });
  const c = readCircuit(doc);
  assertValid(c);
  assert.equal(c.qubits, MAX_QUBITS);
  assert.deepEqual(c.init.slice(0, 3), ["+", 0, 1]);
  assert.equal(c.columns.length, 3, "dupes, ghosts and empty columns are dropped");
  assert.deepEqual(c.columns[0][0], { gate: "QFT", span: 3 });
  assert.equal(c.columns[0][1], null);
  assert.deepEqual(c.columns[0][3], { gate: "X", span: 1 });
  assert.deepEqual(c.columns[1][1], { gate: "H", span: 1 });
  assert.equal(c.columns[1][0], null);
  assert.deepEqual(c.columns[2][9], { gate: "Chance", span: 1 });
  assert.deepEqual(c.columns[2][2], { gate: "H", span: 1 });
  assert.deepEqual(c.columns[2][5], { gate: "Rz", span: 1, arg: GATES.Rz.defaultArg });
  assert.deepEqual(c.columns[2][6], { gate: "Swap", span: 1 });
  assert.deepEqual(c.columns[2][7], { gate: "Rz", span: 1, arg: GATES.Rz.defaultArg });
});

test("readCircuit drops a gate that no longer fits after the qubit count shrinks", () => {
  const doc = createCircuitDoc({
    qubits: 3,
    init: [0, 0, 0],
    columns: [[null, null, { gate: "QFT", span: 1 }], [null, { gate: "QFT", span: 2 }, null]],
  });
  doc.getMap("meta").set("qubits", 2);
  const c = readCircuit(doc);
  assertValid(c);
  assert.equal(c.columns.length, 1);
  assert.deepEqual(c.columns[0], [null, { gate: "QFT", span: 1 }]);
});

test("readCircuit caps columns at MAX_COLUMNS", () => {
  const doc = new Y.Doc();
  doc.transact(() => {
    const order = doc.getArray("order");
    const cols = doc.getMap("cols");
    for (let i = 0; i < MAX_COLUMNS + 20; i++) {
      order.push([`k${i}`]);
      const m = new Y.Map();
      m.set("0", { gate: "H", span: 1 });
      cols.set(`k${i}`, m);
    }
  });
  assert.equal(readCircuit(doc).columns.length, MAX_COLUMNS);
});

// ---------------------------------------------------------------- two peers

test("concurrent places in one column (different wires) both land", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, place("H", 0, 0)]);
  act(a, place("X", 0, 1));
  act(b, place("Z", 0, 2));
  const c = converge(net, [a, b]);
  assert.deepEqual(c.columns, [[{ gate: "H", span: 1 }, { gate: "X", span: 1 }, { gate: "Z", span: 1 }]]);
});

test("concurrent places on the same cell converge to one winner", () => {
  const { net, a, b } = duo([place("H", 0, 0)]);
  act(a, place("X", 0, 1));
  act(b, place("Y", 0, 1));
  const c = converge(net, [a, b]);
  assert.ok(["X", "Y"].includes(c.columns[0][1].gate));
});

test("a multi-wire gate and a single gate placed over it resolve the same on both peers", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, place("H", 0, 0)]);
  act(a, place("QFT", 0, 1)); // wires 1..2
  act(b, place("Z", 0, 2));
  const c = converge(net, [a, b]);
  assert.equal(c.columns.length, 1);
});

test("concurrent moves in different columns", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, place("H", 0, 0), place("X", 1, 0), place("Z", 2, 0)]);
  act(a, move(0, 0, 0, 2));
  act(b, move(2, 0, 2, 1));
  const c = converge(net, [a, b]);
  assert.equal(c.columns.length, 3);
  assert.deepEqual(c.columns[0][2], { gate: "H", span: 1 });
  assert.deepEqual(c.columns[2][1], { gate: "Z", span: 1 });
});

test("concurrent moves of different gates within one column", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, { type: "addQubit" }, place("H", 0, 0), place("X", 0, 1)]);
  act(a, move(0, 0, 0, 2));
  act(b, move(0, 1, 0, 3));
  const c = converge(net, [a, b]);
  assert.deepEqual(c.columns, [[null, null, { gate: "H", span: 1 }, { gate: "X", span: 1 }]]);
});

test("one peer moves a gate the other removes", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, place("H", 0, 0)]);
  act(a, move(0, 0, 0, 2));
  act(b, remove(0, 0));
  converge(net, [a, b]);
});

test("both peers move the same gate to different cells", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, place("H", 0, 0)]);
  act(a, move(0, 0, 0, 1));
  act(b, move(0, 0, 0, 2));
  const c = converge(net, [a, b]);
  assertValid(c);
});

test("both peers append a column at once", () => {
  const { net, a, b } = duo([place("H", 0, 0)]);
  act(a, place("X", 1, 0));
  act(b, place("Z", 1, 1));
  const c = converge(net, [a, b]);
  assert.equal(c.columns.length, 3);
  const gates = c.columns.slice(1).flatMap((col) => col.filter(Boolean).map((g) => g.gate)).sort();
  assert.deepEqual(gates, ["X", "Z"]);
});

test("both peers append several columns in a row", () => {
  const { net, a, b } = duo();
  for (let i = 0; i < 4; i++) {
    act(a, place("H", i, 0));
    act(b, place("X", i, 1));
  }
  const c = converge(net, [a, b]);
  assert.equal(c.columns.length, 8);
});

test("one peer empties a column while the other edits it", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, place("H", 0, 0), place("X", 0, 1), place("Z", 1, 0)]);
  act(a, remove(0, 0));
  act(a, remove(0, 1));
  act(b, place("Y", 0, 2));
  const c = converge(net, [a, b]);
  assertValid(c);
  assert.ok(c.columns.length >= 1);
});

test("one peer empties a column while the other changes a gate's argument", () => {
  const { net, a, b } = duo([place("Rx", 0, 0), place("H", 1, 0)]);
  act(a, remove(0, 0));
  act(b, { type: "setArg", at: { col: 0, wire: 0 }, arg: "pi/8" });
  converge(net, [a, b]);
});

test("one peer deletes a column while the other edits the one after it", () => {
  const { net, a, b } = duo([place("H", 0, 0), place("X", 1, 0)]);
  act(a, remove(0, 0));
  act(b, place("Z", 1, 1));
  const c = converge(net, [a, b]);
  assert.deepEqual(c.columns, [[{ gate: "X", span: 1 }, { gate: "Z", span: 1 }]]);
});

test("addQubit races a gate placed on the new wire", () => {
  const { net, a, b } = duo([place("H", 0, 0)]);
  act(a, { type: "addQubit" });
  act(a, place("X", 0, 2));
  act(b, { type: "addQubit" });
  act(b, place("Z", 1, 2));
  const c = converge(net, [a, b]);
  assert.equal(c.qubits, 3);
});

test("removeQubit races a gate on the doomed wire", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, place("H", 0, 0)]);
  act(a, { type: "removeQubit" });
  act(b, place("QFT", 0, 1));
  const c = converge(net, [a, b]);
  assert.equal(c.qubits, 2);
  const net2 = duo([{ type: "addQubit" }, place("H", 0, 0)]);
  act(net2.a, { type: "removeQubit" });
  act(net2.b, place("X", 1, 2));
  assert.equal(converge(net2.net, net2.all).qubits, 2);
});

test("removeQubit then addQubit does not resurrect a deleted gate", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, place("H", 0, 2)]);
  act(a, { type: "removeQubit" });
  act(a, { type: "addQubit" });
  const c = converge(net, [a, b]);
  assert.equal(c.qubits, 3);
  assert.equal(c.columns.length, 0);
});

test("cycleInit races converge on one value", () => {
  const { net, a, b } = duo();
  act(a, { type: "cycleInit", wire: 0 });
  act(b, { type: "cycleInit", wire: 0 });
  act(b, { type: "cycleInit", wire: 0 });
  act(a, { type: "cycleInit", wire: 1 });
  const c = converge(net, [a, b]);
  assert.ok([0, 1, "+", "-", "i", "-i"].includes(c.init[0]));
  assert.equal(c.init[1], 1);
});

test("clear races an edit", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, place("H", 0, 0), place("X", 1, 1), { type: "cycleInit", wire: 0 }]);
  act(a, { type: "clear" });
  act(b, place("Z", 1, 2));
  act(b, place("Y", 2, 0));
  const c = converge(net, [a, b]);
  assertValid(c);
  assert.equal(c.init[0], 0, "clear's init reset wins over the earlier value");
});

test("clear on both peers at once", () => {
  const { net, a, b } = duo([place("H", 0, 0), place("X", 1, 1)]);
  act(a, { type: "clear" });
  act(b, { type: "clear" });
  const c = converge(net, [a, b]);
  assert.deepEqual(c, emptyCircuit());
});

test("an edit made after a clear survives on both peers", () => {
  const { net, a, b } = duo([place("H", 0, 0), place("X", 1, 1)]);
  act(a, { type: "clear" });
  converge(net, [a, b]);
  act(b, place("Z", 0, 1));
  const c = converge(net, [a, b]);
  assert.deepEqual(c.columns, [[null, { gate: "Z", span: 1 }]]);
});

// ---------------------------------------------------------------- joining and repair

test("late joiner catches up through sync1 and sync2", () => {
  const net = new Net();
  const a = makePeer(net, "a");
  const b = makePeer(net, "b");
  act(a, { type: "addQubit" });
  act(a, place("H", 0, 0));
  act(b, place("X", 1, 1));
  converge(net, [a, b]);
  const late = makePeer(net, "late");
  assert.deepEqual(readCircuit(late.doc), emptyCircuit());
  late.sync.requestSync();
  net.flush();
  assert.deepEqual(readCircuit(late.doc), readCircuit(a.doc));
  const first = net.sent.find((s) => s.from === "late");
  assert.equal(first.m.t, "sync1");
  assert.equal(typeof first.m.sv, "string");
  const replies = net.sent.filter((s) => s.m.t === "sync2" && s.m.to === "late");
  assert.ok(replies.length >= 1);
  for (const r of replies) assert.equal(r.m.to, "late");
});

test("a sync2 addressed to someone else is ignored", () => {
  const net = new Net();
  const a = makePeer(net, "a");
  const b = makePeer(net, "b");
  const c = makePeer(net, "c");
  act(a, place("H", 0, 0));
  net.queue = [];
  c.sync.requestSync();
  net.deliverWhere((d) => d.to === "a");
  const toC = net.queue.filter((d) => d.m.t === "sync2");
  assert.ok(toC.length >= 1);
  net.deliverWhere((d) => d.to === "b" && d.m.t === "sync1");
  net.deliverWhere((d) => d.to === "b" && d.m.t === "sync2");
  assert.deepEqual(readCircuit(b.doc), emptyCircuit(), "b did not take c's diff");
  net.flush();
  assert.deepEqual(readCircuit(c.doc), readCircuit(a.doc));
});

test("offline edits on both sides merge after reconnect", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, place("H", 0, 0)]);
  // both go offline: everything they send is lost
  act(a, place("X", 1, 1));
  act(a, place("Z", 2, 2));
  act(b, place("Y", 1, 0));
  act(b, { type: "cycleInit", wire: 2 });
  net.queue = [];
  a.sync.requestSync(); // reconnect
  net.flush();
  const c = converge(net, [a, b]);
  assert.equal(c.columns.length >= 3, true);
});

test("a dropped update is repaired by sync1 when the next update shows the gap", () => {
  const { net, a, b } = duo([place("H", 0, 0)]);
  act(a, place("X", 1, 0));
  net.queue = []; // the first update never arrives
  act(a, place("Z", 2, 0));
  net.flush();
  assert.deepEqual(readCircuit(b.doc), readCircuit(a.doc), "gap triggered a repair without an explicit sync");
  const repair = net.sent.find((s) => s.from === "b" && s.m.t === "sync1");
  assert.ok(repair, "b asked for the missing state");
});

test("a dropped update with nothing after it is repaired by requestSync", () => {
  const { net, a, b } = duo([place("H", 0, 0)]);
  act(a, place("X", 1, 0));
  net.queue = [];
  assert.notDeepEqual(readCircuit(b.doc), readCircuit(a.doc));
  b.sync.requestSync();
  net.flush();
  assert.deepEqual(readCircuit(b.doc), readCircuit(a.doc));
});

test("duplicated and reversed delivery is harmless", () => {
  const { net, a, b } = duo();
  act(a, place("H", 0, 0));
  act(a, place("X", 1, 0));
  act(b, place("Z", 0, 1));
  act(a, place("Y", 2, 1));
  converge(net, [a, b], { dup: true, reorder: "reverse" });
});

test("applying remote updates does not re-broadcast them", () => {
  const { net, a, b } = duo();
  act(a, place("H", 0, 0));
  net.sent.length = 0;
  net.flush();
  assert.equal(net.sent.filter((s) => s.from === "b" && s.m.t === "update").length, 0);
  assert.deepEqual(readCircuit(b.doc), readCircuit(a.doc));
});

test("only local transactions broadcast an update, one message each", () => {
  const net = new Net();
  const a = makePeer(net, "a");
  makePeer(net, "b");
  act(a, place("H", 0, 0));
  act(a, place("X", 1, 0));
  const updates = net.sent.filter((s) => s.m.t === "update");
  assert.equal(updates.length, 2);
  for (const u of updates) {
    assert.equal(u.m.from, "a");
    assert.equal(typeof u.m.u, "string");
  }
});

test("cursor messages and garbage are ignored by bindDoc", () => {
  const net = new Net();
  const a = makePeer(net, "a");
  const b = makePeer(net, "b");
  const wireA = net.wire("injector");
  void wireA;
  const subs = net.peers.get("b");
  for (const fn of subs) {
    fn({ t: "cursor", from: "a", sel: { col: 0, wire: 0 } });
    fn({ t: "update", from: "a", u: "!!not base64!!" });
    fn({ t: "update", from: "a", u: toBase64(new Uint8Array([1, 2, 3])) });
    fn({ t: "sync2", from: "a", to: "b", u: "@@" });
    fn({ t: "sync1", from: "a", sv: "@@" });
    fn({ t: "nonsense" });
  }
  void a;
  assert.deepEqual(readCircuit(b.doc), emptyCircuit());
});

test("dispose stops both directions", () => {
  const net = new Net();
  const a = makePeer(net, "a");
  const b = makePeer(net, "b");
  b.sync.dispose();
  act(a, place("H", 0, 0));
  net.flush();
  assert.deepEqual(readCircuit(b.doc), emptyCircuit());
  net.sent.length = 0;
  act(b, place("X", 0, 1));
  assert.equal(net.sent.length, 0);
  b.sync.dispose();
});

// ---------------------------------------------------------------- snapshots

test("snapshot round trip through encodeState and applyState", () => {
  const net = new Net();
  const a = makePeer(net, "a");
  act(a, { type: "addQubit" });
  act(a, place("H", 0, 0));
  act(a, place("Rz", 1, 2));
  act(a, { type: "cycleInit", wire: 1 });
  const snap = encodeState(a.doc);
  assert.equal(typeof snap, "string");
  const fresh = createCircuitDoc();
  const origins = [];
  fresh.on("update", (_u, o) => origins.push(o));
  applyState(fresh, snap);
  assert.deepEqual(origins, [REMOTE_ORIGIN]);
  assert.deepEqual(readCircuit(fresh), readCircuit(a.doc));
  applyState(fresh, snap, "other");
  assert.deepEqual(readCircuit(fresh), readCircuit(a.doc));
});

test("a joiner that applied a snapshot and then syncs gets only the newer edits", () => {
  const net = new Net();
  const a = makePeer(net, "a");
  act(a, place("H", 0, 0));
  const snap = encodeState(a.doc);
  act(a, place("X", 1, 0));
  const j = makePeer(net, "j");
  applyState(j.doc, snap);
  assert.equal(readCircuit(j.doc).columns.length, 1);
  j.sync.requestSync();
  net.flush();
  assert.deepEqual(readCircuit(j.doc), readCircuit(a.doc));
});

test("a snapshot taken mid-conflict still converges with live peers", () => {
  const { net, a, b } = duo([{ type: "addQubit" }, place("H", 0, 0)]);
  act(a, place("X", 1, 0));
  act(b, place("Z", 1, 1));
  const snapA = encodeState(a.doc);
  const late = makePeer(net, "late");
  applyState(late.doc, snapA);
  late.sync.requestSync();
  converge(net, [a, b, late]);
});

test("applyState with garbage does not change the doc", () => {
  const doc = createCircuitDoc();
  assert.throws(() => applyState(doc, "@@@"));
  assert.deepEqual(readCircuit(doc), emptyCircuit());
});

// ---------------------------------------------------------------- three peers

test("three peers editing at once converge", () => {
  const { net, a, b, c, all } = trio();
  act(a, { type: "addQubit" });
  converge(net, all);
  act(a, place("H", 0, 0));
  act(b, place("X", 0, 1));
  act(c, place("Z", 0, 2));
  act(a, place("Y", 1, 1));
  act(b, place("S", 1, 2));
  act(c, { type: "cycleInit", wire: 1 });
  const out = converge(net, all);
  assert.equal(out.columns.length >= 2, true);
});

test("three peers with a delayed peer that edits stale state", () => {
  const { net, a, b, c, all } = trio();
  act(a, place("H", 0, 0));
  net.deliverWhere((d) => d.to === "b");
  act(b, place("X", 1, 0));
  act(c, place("Z", 0, 1)); // c has seen nothing
  const out = converge(net, all);
  assertValid(out);
});

// ---------------------------------------------------------------- fuzz

function randomAction(r, c) {
  const pick = (n) => Math.floor(r() * n);
  const keys = Object.keys(GATES);
  const cells = [];
  c.columns.forEach((col, ci) => col.forEach((g, wi) => g && cells.push({ col: ci, wire: wi })));
  const n = r();
  if (n < 0.34) {
    return {
      type: "place",
      gate: keys[pick(keys.length)],
      at: { col: pick(c.columns.length + 1), wire: pick(c.qubits) },
    };
  }
  if (n < 0.5 && cells.length) {
    return { type: "move", from: cells[pick(cells.length)], to: { col: pick(c.columns.length + 1), wire: pick(c.qubits) } };
  }
  if (n < 0.62 && cells.length) return { type: "remove", at: cells[pick(cells.length)] };
  if (n < 0.68 && cells.length) return { type: "setArg", at: cells[pick(cells.length)], arg: `pi/${1 + pick(9)}` };
  if (n < 0.74 && cells.length) return { type: "setSpan", at: cells[pick(cells.length)], span: 1 + pick(4) };
  if (n < 0.8) return { type: "addQubit" };
  if (n < 0.86) return { type: "removeQubit" };
  if (n < 0.94) return { type: "cycleInit", wire: pick(c.qubits) };
  return { type: "clear" };
}

for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
  test(`fuzz seed ${seed}: three peers, lossy duplicated reordered network`, () => {
    const r = rng(seed);
    const { net, all } = trio();
    for (let step = 0; step < 120; step++) {
      const p = all[Math.floor(r() * all.length)];
      act(p, randomAction(r, readCircuit(p.doc)));
      assertValid(readCircuit(p.doc));
      if (r() < 0.25) {
        net.flush({
          drop: () => r() < 0.2,
          dup: r() < 0.5,
          reorder: (batch) => batch.sort(() => r() - 0.5),
        });
      }
    }
    // the network heals: every peer syncs on reconnect
    converge(net, all);
  });
}

test("fuzz: a clean network with no repair needed leaves all peers equal after every flush", () => {
  const r = rng(99);
  const { net, all } = trio();
  for (let step = 0; step < 60; step++) {
    const p = all[Math.floor(r() * all.length)];
    act(p, randomAction(r, readCircuit(p.doc)));
    net.flush();
    const first = readCircuit(all[0].doc);
    for (const q of all.slice(1)) assert.deepEqual(readCircuit(q.doc), first);
  }
});

test("a peer-written state always reads back as written once normalised", () => {
  const r = rng(7);
  const doc = createCircuitDoc();
  let state = initialBuilderState();
  for (let i = 0; i < 200; i++) {
    state = builderReducer(state, randomAction(r, state.history.present));
    const next = state.history.present;
    writeCircuit(doc, next, "u");
    assert.deepEqual(readCircuit(doc), next);
    assert.equal(writeCircuit(doc, next, "u"), false);
  }
});
