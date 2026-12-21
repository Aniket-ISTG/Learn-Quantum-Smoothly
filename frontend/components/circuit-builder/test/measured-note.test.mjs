import test from "node:test";
import assert from "node:assert/strict";
import { measuredWireMessage } from "../measured-note.ts";

function circuit(qubits, columns) {
  return { qubits, init: Array(qubits).fill(0), columns };
}
const g = (gate) => ({ gate, span: 1 });

test("names the wire, the measure column and the gate column", () => {
  const c = circuit(3, [
    [null, null, null],
    [null, null, null],
    [null, null, g("Measure")],
    [null, null, null],
    [null, null, g("H")],
  ]);
  assert.equal(
    measuredWireMessage(c, 4, 2),
    "q2 is measured in column 3, so the H in column 5 cannot act on it. Move the gate before column 3 or onto another wire.",
  );
});

test("uses the gate title when it differs from the label", () => {
  const c = circuit(1, [[g("Measure")], [g("Sdg")]]);
  assert.match(measuredWireMessage(c, 1, 0), /the S† in column 2/);
});

test("uses the earliest measure on the wire", () => {
  const c = circuit(1, [[g("H")], [g("Measure")], [g("Measure")], [g("X")]]);
  assert.match(measuredWireMessage(c, 3, 0), /measured in column 2/);
});

test("falls back when no measure is found", () => {
  const c = circuit(2, [[g("H"), null], [g("X"), null]]);
  assert.equal(measuredWireMessage(c, 1, 0), "q0 was measured earlier");
});
