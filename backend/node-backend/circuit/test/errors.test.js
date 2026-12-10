const test = require("node:test");
const assert = require("node:assert/strict");
const { CircuitError, CODES, STATUS, toErrorBody } = require("../errors");
const types = require("../types");

test("there are 12 codes and each has an HTTP status", () => {
  const codes = Object.values(CODES);
  assert.equal(codes.length, 12);
  for (const code of codes) {
    assert.equal(typeof STATUS[code], "number", `status for ${code}`);
  }
});

test("statuses match the contract", () => {
  assert.equal(STATUS[CODES.INVALID_JSON], 400);
  assert.equal(STATUS[CODES.INVALID_REQUEST], 400);
  assert.equal(STATUS[CODES.TOO_MANY_QUBITS], 422);
  assert.equal(STATUS[CODES.CONTROLLED_MEASURE], 422);
  assert.equal(STATUS[CODES.INTERNAL], 500);
});

test("CircuitError carries code, status, col and wire", () => {
  const err = new CircuitError(CODES.UNKNOWN_GATE, "nope", { col: 2, wire: 1 });
  assert.ok(err instanceof Error);
  assert.equal(err.code, "UNKNOWN_GATE");
  assert.equal(err.status, 422);
  assert.equal(err.col, 2);
  assert.equal(err.wire, 1);
  assert.equal(err.message, "nope");
});

test("toErrorBody drops undefined col and wire", () => {
  const body = toErrorBody(new CircuitError(CODES.INVALID_ARG, "bad"));
  assert.deepEqual(body, { error: "bad", code: "INVALID_ARG" });
  assert.ok(!("col" in body));
  assert.ok(!("wire" in body));
  const full = toErrorBody(new CircuitError(CODES.GATE_OVERLAP, "x", { col: 0, wire: 3 }));
  assert.deepEqual(full, { error: "x", code: "GATE_OVERLAP", col: 0, wire: 3 });
});

test("types constants", () => {
  assert.equal(types.MAX_QUBITS, 10);
  assert.equal(types.MAX_COLUMNS, 256);
  assert.equal(types.MAX_FORMULA_LENGTH, 200);
  assert.equal(types.EPS, 1e-12);
  assert.deepEqual(types.INIT_VALUES, [0, 1, "+", "-", "i", "-i"]);
});
