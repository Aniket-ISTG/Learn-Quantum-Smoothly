import test from "node:test";
import assert from "node:assert/strict";
import {
  HISTORY_LIMIT,
  emptyCircuit,
  initialBuilderState,
  builderReducer as reduce,
  gateAt,
  hasGates,
  isTrivial,
  canUndo,
  canRedo,
} from "../state.ts";

const run = (state, ...actions) => actions.reduce(reduce, state);
const present = (s) => s.history.present;
const place = (gate, col, wire) => ({ type: "place", gate, at: { col, wire } });
const at = (col, wire) => ({ col, wire });

test("emptyCircuit and initialBuilderState defaults", () => {
  const c = emptyCircuit();
  assert.equal(c.qubits, 2);
  assert.deepEqual(c.init, [0, 0]);
  assert.deepEqual(c.columns, []);
  const s = initialBuilderState();
  assert.deepEqual(present(s), c);
  assert.equal(s.selected, null);
  assert.equal(s.armed, null);
  assert.equal(canUndo(s), false);
  assert.equal(canRedo(s), false);
  assert.equal(isTrivial(present(s)), true);
  assert.equal(hasGates(present(s)), false);
});

test("place appends a column at columns.length", () => {
  const s = run(initialBuilderState(), place("H", 0, 0), place("X", 1, 1));
  const c = present(s);
  assert.equal(c.columns.length, 2);
  assert.deepEqual(c.columns[0], [{ gate: "H", span: 1 }, null]);
  assert.deepEqual(c.columns[1], [null, { gate: "X", span: 1 }]);
  assert.equal(hasGates(c), true);
  assert.equal(isTrivial(c), false);
  assert.equal(canUndo(s), true);
});

test("place beyond columns.length or at 256 is a no-op; defaults applied", () => {
  const s0 = initialBuilderState();
  assert.equal(reduce(s0, place("H", 1, 0)), s0);
  const s1 = run(s0, place("Rx", 0, 0), place("QFT", 1, 0));
  assert.equal(present(s1).columns[0][0].arg, "pi/2");
  assert.equal(present(s1).columns[1][0].span, 2);
  const full = initialBuilderState({
    qubits: 1,
    init: [0],
    columns: Array.from({ length: 256 }, () => [{ gate: "H", span: 1 }]),
  });
  assert.equal(reduce(full, place("H", 256, 0)), full);
});

test("place replaces gates overlapping in the column", () => {
  let s = run(initialBuilderState(), place("H", 0, 0), place("X", 0, 1));
  s = run(s, place("Z", 0, 0));
  assert.deepEqual(present(s).columns[0], [{ gate: "Z", span: 1 }, { gate: "X", span: 1 }]);
  s = run(s, place("QFT", 0, 0));
  assert.deepEqual(present(s).columns[0], [{ gate: "QFT", span: 2 }, null]);
  s = run(s, place("Y", 0, 1));
  assert.deepEqual(present(s).columns[0], [null, { gate: "Y", span: 1 }]);
});

test("place clamps span to qubits and top to qubits - span", () => {
  let s = run(initialBuilderState(), place("QFT", 0, 1));
  assert.deepEqual(present(s).columns[0], [{ gate: "QFT", span: 2 }, null]);
  s = run(initialBuilderState(), { type: "addQubit" }, place("QFT", 0, 2));
  assert.deepEqual(present(s).columns[0].map((g) => g && g.span), [null, 2, null]);
  s = run(initialBuilderState({ qubits: 1, init: [0], columns: [] }), place("QFT", 0, 0));
  assert.deepEqual(present(s).columns[0], [{ gate: "QFT", span: 1 }]);
});

test("move removes the source and places at target keeping span and arg", () => {
  let s = run(initialBuilderState(), place("Rx", 0, 0), { type: "setArg", at: at(0, 0), arg: "pi/3" });
  s = run(s, { type: "move", from: at(0, 0), to: at(1, 1) });
  const c = present(s);
  assert.equal(c.columns.length, 1);
  assert.deepEqual(c.columns[0], [null, { gate: "Rx", span: 1, arg: "pi/3" }]);
});

test("move to the same cell is a no-op; covered cell resolves to top", () => {
  let s = run(initialBuilderState(), place("QFT", 0, 0));
  assert.equal(reduce(s, { type: "move", from: at(0, 0), to: at(0, 0) }), s);
  assert.equal(reduce(s, { type: "move", from: at(0, 1), to: at(0, 0) }), s);
  s = run(s, { type: "move", from: at(0, 1), to: at(1, 0) });
  assert.deepEqual(present(s).columns.length, 1);
  assert.deepEqual(present(s).columns[0], [{ gate: "QFT", span: 2 }, null]);
});

test("remove by a covered cell", () => {
  let s = run(initialBuilderState(), place("QFT", 0, 0), place("H", 1, 0));
  s = run(s, { type: "remove", at: at(0, 1) });
  assert.equal(present(s).columns.length, 1);
  assert.equal(present(s).columns[0][0].gate, "H");
});

test("gateAt resolves covered cells to their top", () => {
  const s = run(initialBuilderState(), place("QFT", 0, 0));
  const hit = gateAt(present(s), at(0, 1));
  assert.deepEqual(hit.top, at(0, 0));
  assert.equal(hit.gate.gate, "QFT");
  assert.equal(gateAt(present(s), at(5, 0)), null);
});

test("setArg trims, ignores unchanged and non-param gates", () => {
  let s = run(initialBuilderState(), place("Rx", 0, 0), place("H", 1, 0));
  const s1 = reduce(s, { type: "setArg", at: at(0, 0), arg: "  pi/4 " });
  assert.equal(present(s1).columns[0][0].arg, "pi/4");
  assert.equal(reduce(s1, { type: "setArg", at: at(0, 0), arg: "pi/4" }), s1);
  assert.equal(reduce(s, { type: "setArg", at: at(1, 0), arg: "pi" }), s);
});

test("setSpan clamps and clears newly covered cells", () => {
  let s = run(initialBuilderState(), { type: "addQubit" }, place("QFT", 0, 0), place("H", 0, 2));
  s = run(s, { type: "setSpan", at: at(0, 0), span: 3 });
  assert.deepEqual(present(s).columns[0], [{ gate: "QFT", span: 3 }, null, null]);
  s = run(s, { type: "setSpan", at: at(0, 0), span: 99 });
  assert.equal(present(s).columns[0][0].span, 3);
  s = run(s, { type: "setSpan", at: at(0, 1), span: 0 });
  assert.equal(present(s).columns[0][0].span, 1);
});

test("addQubit and removeQubit respect limits", () => {
  let s = run(initialBuilderState(), { type: "addQubit" });
  assert.equal(present(s).qubits, 3);
  assert.deepEqual(present(s).init, [0, 0, 0]);
  const max = initialBuilderState(emptyCircuit(10));
  assert.equal(reduce(max, { type: "addQubit" }), max);
  const min = initialBuilderState(emptyCircuit(1));
  assert.equal(reduce(min, { type: "removeQubit" }), min);
});

test("removeQubit shrinks spans reaching the wire and drops below minSpan", () => {
  let s = run(
    initialBuilderState(),
    { type: "addQubit" },
    place("QFT", 0, 1),
    place("Chance", 1, 1),
    { type: "setSpan", at: at(1, 1), span: 2 },
    place("H", 2, 2),
    { type: "cycleInit", wire: 2 },
  );
  s = run(s, { type: "removeQubit" });
  const c = present(s);
  assert.equal(c.qubits, 2);
  assert.deepEqual(c.init, [0, 0]);
  assert.deepEqual(c.columns[0], [null, { gate: "QFT", span: 1 }]);
  assert.deepEqual(c.columns[1], [null, { gate: "Chance", span: 1 }]);
  assert.equal(c.columns.length, 2);
});

test("cycleInit walks INIT_CYCLE and wraps", () => {
  let s = initialBuilderState();
  const seen = [];
  for (let i = 0; i < 6; i++) {
    s = reduce(s, { type: "cycleInit", wire: 0 });
    seen.push(present(s).init[0]);
  }
  assert.deepEqual(seen, [1, "+", "-", "i", "-i", 0]);
});

test("clear resets columns and init; no-op when already empty", () => {
  const s0 = initialBuilderState();
  assert.equal(reduce(s0, { type: "clear" }), s0);
  const s = run(s0, place("H", 0, 0), { type: "cycleInit", wire: 1 }, { type: "clear" });
  assert.deepEqual(present(s), emptyCircuit(2));
});

test("load replaces present", () => {
  const circuit = { qubits: 3, init: [0, 1, 0], columns: [[{ gate: "H", span: 1 }, null, null]] };
  const s = run(initialBuilderState(), { type: "load", circuit });
  assert.deepEqual(present(s), circuit);
  assert.equal(canUndo(s), true);
});

test("fully empty columns are dropped after an edit", () => {
  let s = run(initialBuilderState(), place("H", 0, 0), place("X", 1, 0), place("Z", 2, 0));
  s = run(s, { type: "remove", at: at(1, 0) });
  assert.equal(present(s).columns.length, 2);
  assert.equal(present(s).columns[1][0].gate, "Z");
});

test("a no-op edit pushes nothing", () => {
  const s = run(initialBuilderState(), place("H", 0, 0));
  assert.equal(reduce(s, place("H", 0, 0)), s);
  assert.equal(reduce(s, { type: "remove", at: at(0, 1) }), s);
  assert.equal(reduce(s, { type: "cycleInit", wire: 9 }), s);
  assert.equal(s.history.past.length, 1);
});

test("an edit pushes to past and clears future", () => {
  let s = run(initialBuilderState(), place("H", 0, 0), { type: "undo" });
  assert.equal(canRedo(s), true);
  s = reduce(s, place("X", 0, 1));
  assert.equal(canRedo(s), false);
  assert.equal(s.history.past.length, 1);
});

test("history is capped at 100", () => {
  let s = initialBuilderState(emptyCircuit(1));
  for (let i = 0; i < HISTORY_LIMIT + 20; i++) s = reduce(s, { type: "cycleInit", wire: 0 });
  assert.equal(HISTORY_LIMIT, 100);
  assert.equal(s.history.past.length, 100);
});

test("undo and redo swap and clear selected and armed", () => {
  let s = run(initialBuilderState(), place("H", 0, 0), place("X", 1, 0));
  s = run(s, { type: "select", at: at(0, 0) }, { type: "arm", item: { kind: "palette", gate: "Z" } });
  const u = reduce(s, { type: "undo" });
  assert.equal(present(u).columns.length, 1);
  assert.equal(u.selected, null);
  assert.equal(u.armed, null);
  assert.equal(canRedo(u), true);
  const r = run(u, { type: "select", at: at(0, 0) }, { type: "arm", item: { kind: "palette", gate: "Z" } }, { type: "redo" });
  assert.equal(present(r).columns.length, 2);
  assert.equal(r.selected, null);
  assert.equal(r.armed, null);
  const none = initialBuilderState();
  assert.equal(reduce(none, { type: "undo" }), none);
  assert.equal(reduce(none, { type: "redo" }), none);
});

test("select resolves covered to top, empty to null; never touches history", () => {
  let s = run(initialBuilderState(), place("QFT", 0, 0));
  const past = s.history.past;
  s = reduce(s, { type: "select", at: at(0, 1) });
  assert.deepEqual(s.selected, at(0, 0));
  s = reduce(s, { type: "select", at: at(1, 1) });
  assert.equal(s.selected, null);
  assert.equal(s.history.past, past);
});

test("selected is cleared when it stops being a gate top; armed cell cleared by edits", () => {
  let s = run(initialBuilderState(), place("H", 0, 0), place("X", 0, 1));
  s = run(s, { type: "select", at: at(0, 0) }, { type: "arm", item: { kind: "cell", from: at(0, 1) } });
  const kept = reduce(s, { type: "cycleInit", wire: 1 });
  assert.deepEqual(kept.selected, at(0, 0));
  assert.equal(kept.armed, null);
  const gone = reduce(s, { type: "remove", at: at(0, 0) });
  assert.equal(gone.selected, null);
  const pal = run(initialBuilderState(), { type: "arm", item: { kind: "palette", gate: "H" } }, place("H", 0, 0));
  assert.deepEqual(pal.armed, { kind: "palette", gate: "H" });
});

test("selection follows its gate when an earlier column is dropped; cleared when its own column is dropped", () => {
  let s = run(initialBuilderState(), place("H", 0, 0), place("X", 1, 0), place("Z", 2, 0));
  assert.equal(present(s).columns.length, 3);
  const sel = run(s, { type: "select", at: at(1, 0) });
  const after = reduce(sel, { type: "remove", at: at(0, 0) });
  assert.equal(present(after).columns.length, 2);
  assert.deepEqual(after.selected, at(0, 0));
  assert.equal(gateAt(present(after), after.selected).top.gate ?? present(after).columns[0][0].gate, "X");
  const own = reduce(sel, { type: "remove", at: at(1, 0) });
  assert.equal(own.selected, null);
});
