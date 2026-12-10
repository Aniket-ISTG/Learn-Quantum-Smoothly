const test = require("node:test");
const assert = require("node:assert/strict");
const { parseRequest } = require("../parse");

const req = (cols, extra = {}) => ({ circuit: { cols }, ...extra });

function fails(payload, code, col, wire) {
  assert.throws(
    () => parseRequest(payload),
    (err) => {
      assert.equal(err.name, "CircuitError");
      assert.equal(err.code, code);
      assert.equal(err.col, col);
      assert.equal(err.wire, wire);
      return true;
    }
  );
}

test("Bell", () => {
  const c = parseRequest(req([["H"], ["•", "X"]]));
  assert.equal(c.qubits, 2);
  assert.deepEqual(c.init, [0, 0]);
  assert.equal(c.columns.length, 2);
  assert.equal(c.columns[0].ops[0].wire, 0);
  assert.equal(c.columns[0].ops[0].gate.id, "H");
  assert.deepEqual(c.columns[1].controls, [{ wire: 0, value: 1 }]);
  assert.equal(c.columns[1].ops.length, 1);
  assert.equal(c.columns[1].ops[0].wire, 1);
  assert.equal(c.columns[1].ops[0].gate.id, "X");
});

test("Swap", () => {
  const c = parseRequest(req([["Swap", 1, "Swap"]]));
  assert.equal(c.qubits, 3);
  assert.equal(c.columns[0].ops.length, 1);
  assert.equal(c.columns[0].ops[0].wire, 0);
  assert.equal(c.columns[0].ops[0].partner, 2);
  assert.equal(c.columns[0].ops[0].gate.kind, "swap");
});

test("+=A with inputA", () => {
  const c = parseRequest({ circuit: { cols: [["+=A2", 1, "inputA1"]], init: [0, 0, 1] } });
  assert.equal(c.qubits, 3);
  assert.deepEqual(c.init, [0, 0, 1]);
  assert.deepEqual(c.columns[0].inputA, { wire: 2, height: 1 });
  assert.equal(c.columns[0].ops[0].gate.id, "+=A2");
});

test("Measure then Z", () => {
  const c = parseRequest(req([["H"], ["Measure"], ["Z"]]));
  assert.deepEqual(c.columns[1].measures, [0]);
  assert.equal(c.columns[2].ops[0].gate.id, "Z");
});

test("wire count, empty columns, displays, extra keys", () => {
  const c = parseRequest({ circuit: { cols: [[], [1, null], ["Bloch", "Chance2"]], init: ["+"], gates: [] }, qubits: 2, extra: 1 });
  assert.equal(c.qubits, 3);
  assert.deepEqual(c.init, ["+", 0, 0]);
  assert.equal(c.columns.length, 1);
  assert.equal(c.columns[0].index, 2);
  assert.deepEqual(c.columns[0].displays.map((d) => d.wire), [0, 1]);
  assert.equal(parseRequest(req([])).qubits, 1);
  assert.equal(parseRequest(req([])).columns.length, 0);
});

test("measured wire rules that are allowed", () => {
  parseRequest(req([["Measure"], ["X"]]));
  parseRequest(req([["Measure", "Measure"], ["•", "X"]]));
  parseRequest(req([[1, "Measure"], ["•", "Measure"]]));
  parseRequest(req([["Measure"], [1, "H"]]));
  parseRequest(req([["Measure"], ["Z"]]));
});

test("INVALID_REQUEST", () => {
  fails(null, "INVALID_REQUEST");
  fails([], "INVALID_REQUEST");
  fails({}, "INVALID_REQUEST");
  fails({ circuit: {} }, "INVALID_REQUEST");
  fails({ circuit: { cols: "H" } }, "INVALID_REQUEST");
  fails({ circuit: { cols: [["H"], "H"] } }, "INVALID_REQUEST", 1);
  fails({ circuit: { cols: [], init: [0, 2] } }, "INVALID_REQUEST", undefined, 1);
  fails({ circuit: { cols: [], init: "0" } }, "INVALID_REQUEST");
  fails(req([], { qubits: 0 }), "INVALID_REQUEST");
  fails(req([], { qubits: 1.5 }), "INVALID_REQUEST");
  fails(req([], { qubits: "2" }), "INVALID_REQUEST");
});

test("TOO_MANY_QUBITS", () => {
  fails(req([], { qubits: 11 }), "TOO_MANY_QUBITS");
  fails({ circuit: { cols: [], init: new Array(11).fill(0) } }, "TOO_MANY_QUBITS");
  fails(req([[1, 1, 1, 1, 1, 1, 1, 1, 1, 1, "H"]]), "TOO_MANY_QUBITS", 0, 10);
  fails(req([["H"], ["QFT11"]]), "TOO_MANY_QUBITS", 1, 0);
  assert.equal(parseRequest(req([], { qubits: 10 })).qubits, 10);
});

test("TOO_MANY_COLUMNS", () => {
  fails(req(new Array(257).fill(["H"])), "TOO_MANY_COLUMNS");
  assert.equal(parseRequest(req(new Array(256).fill(["H"]))).columns.length, 256);
});

test("UNKNOWN_GATE", () => {
  fails(req([["H"], ["•", "Nope"]]), "UNKNOWN_GATE", 1, 1);
  fails(req([["__proto__"]]), "UNKNOWN_GATE", 0, 0);
  fails(req([["~abc"]]), "UNKNOWN_GATE", 0, 0);
});

test("INVALID_ARG", () => {
  fails(req([[1, { id: "Rxft", arg: "1+" }]]), "INVALID_ARG", 0, 1);
  fails(req([[{ id: "Z^ft", arg: "x".repeat(201) }]]), "INVALID_ARG", 0, 0);
});

test("GATE_OVERLAP", () => {
  fails(req([["QFT2", "X"]]), "GATE_OVERLAP", 0, 1);
  fails(req([["H"], ["QFT3", 1, "•"]]), "GATE_OVERLAP", 1, 2);
  fails(req([["+=A2", "inputA1"]]), "GATE_OVERLAP", 0, 1);
});

test("SWAP_PAIR", () => {
  fails(req([["H"], [1, "Swap"]]), "SWAP_PAIR", 1, 1);
  fails(req([["Swap", "Swap", "Swap"]]), "SWAP_PAIR", 0, 0);
});

test("MISSING_INPUT_A", () => {
  fails(req([["H"], [1, "+=A1"]]), "MISSING_INPUT_A", 1, 1);
  fails(req([["-=A1", 1, "inputA1", "inputA1"]]), "MISSING_INPUT_A", 0, 0);
});

test("MEASURED_REMIX", () => {
  fails(req([["Measure"], ["H"]]), "MEASURED_REMIX", 1, 0);
  fails(req([["Measure"], ["QFT2"]]), "MEASURED_REMIX", 1, 0);
  fails(req([[1, "Measure"], ["•", "X"]]), "MEASURED_REMIX", 1, 1);
  fails(req([["Measure"], ["X", "X"], ["Swap", "Swap"]]), "MEASURED_REMIX", 2, 0);
  fails(req([["Measure"], ["+=A1", "inputA1"]]), "MEASURED_REMIX", 1, 0);
});

test("CONTROLLED_MEASURE", () => {
  fails(req([["•", "Measure"]]), "CONTROLLED_MEASURE", 0, 1);
  fails(req([["◦", "Measure"]]), "CONTROLLED_MEASURE", 0, 1);
});
