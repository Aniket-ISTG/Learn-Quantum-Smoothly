import test from "node:test";
import assert from "node:assert/strict";
import {
  toQuirkJson,
  toQuirkJsonText,
  fromQuirkJson,
  phaseArgToQuirk,
  phaseArgFromQuirk,
} from "../quirk-json.ts";

const g = (gate, span = 1, arg) => (arg === undefined ? { gate, span } : { gate, span, arg });
const circ = (qubits, columns, init) => ({
  qubits,
  init: init ?? Array(qubits).fill(0),
  columns,
});

const bell = circ(2, [[g("H"), null], [g("Control"), g("X")]]);

function roundTrip(c) {
  const r = fromQuirkJson(toQuirkJson(c));
  assert.equal(r.ok, true);
  assert.deepEqual(r.circuit, c);
}

test("Bell serializes exactly", () => {
  assert.equal(toQuirkJsonText(bell), '{"cols":[["H"],["•","X"]]}');
  roundTrip(bell);
});

test("S emits Z^half", () => {
  const c = circ(2, [[g("S"), null]]);
  assert.deepEqual(toQuirkJson(c).cols, [["Z^½"]]);
  roundTrip(c);
});

test("QFT3 at wire 1", () => {
  const c = circ(4, [[null, g("QFT", 3), null, null]]);
  assert.deepEqual(toQuirkJson(c).cols, [[1, "QFT3"]]);
  roundTrip(c);
});

test("Rx keeps its arg", () => {
  const c = circ(2, [[g("Rx", 1, "pi/3"), null]]);
  assert.deepEqual(toQuirkJson(c).cols, [[{ id: "Rxft", arg: "pi/3" }]]);
  roundTrip(c);
});

test("Phase arg rule", () => {
  const c = circ(2, [[g("Phase", 1, "pi/2"), null]]);
  assert.deepEqual(toQuirkJson(c).cols, [[{ id: "Z^ft", arg: "(pi/2)/pi" }]]);
  assert.equal(phaseArgToQuirk("pi/2"), "(pi/2)/pi");
  assert.equal(phaseArgFromQuirk("(pi/2)/pi"), "pi/2");
  assert.equal(phaseArgFromQuirk("0.5"), "(0.5)*pi");
  assert.equal(phaseArgFromQuirk(0.5), "(0.5)*pi");
  roundTrip(c);
  const r = fromQuirkJson({ cols: [[{ id: "Z^ft", arg: "(pi/2)/pi" }]] });
  assert.equal(r.circuit.columns[0][0].arg, "pi/2");
});

test("init is trimmed or omitted", () => {
  assert.equal("init" in toQuirkJson(bell), false);
  const c = circ(2, [[g("H"), null]], [1, 0]);
  assert.deepEqual(toQuirkJson(c).init, [1]);
  roundTrip(c);
});

test("round trips a mixed circuit and accepts text", () => {
  const c = circ(3, [
    [g("H"), g("Chance", 2), null],
    [g("Swap"), null, g("Swap")],
    [g("Measure"), null, g("Control")],
  ]);
  roundTrip(c);
  const r = fromQuirkJson(toQuirkJsonText(c, true));
  assert.deepEqual(r.circuit, c);
});

test("empty cells accept 1 and null; qubits at least 2", () => {
  const r = fromQuirkJson({ cols: [[null, "H"], [1]] });
  assert.equal(r.ok, true);
  assert.equal(r.circuit.qubits, 2);
  assert.equal(r.circuit.columns[0][1].gate, "H");
});

test("errors name column and qubit", () => {
  let r = fromQuirkJson({ cols: [["H"], [1, "Nope"]] });
  assert.equal(r.ok, false);
  assert.match(r.error, /column 2/);
  assert.match(r.error, /q1/);

  r = fromQuirkJson({ cols: [["H"], ["QFT3", "X"]] });
  assert.equal(r.ok, false);
  assert.match(r.error, /column 2/);
  assert.match(r.error, /q1/);

  r = fromQuirkJson({ cols: [[1, 1, 1, 1, 1, 1, 1, 1, 1, 1, "H"]] });
  assert.equal(r.ok, false);
  assert.match(r.error, /column 1/);
  assert.match(r.error, /q10/);
});

test("rejects bad input", () => {
  assert.equal(fromQuirkJson("{nope").ok, false);
  assert.equal(fromQuirkJson({}).ok, false);
  assert.equal(fromQuirkJson(null).ok, false);
});

test("spacer string is an empty cell", () => {
  const r = fromQuirkJson({ cols: [["\u2026", "H"], [1]] });
  assert.equal(r.ok, true);
  assert.equal(r.circuit.columns[0][1].gate, "H");
});
