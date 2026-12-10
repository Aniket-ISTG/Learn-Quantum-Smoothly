const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluateFormula } = require("../formula");
const { CircuitError } = require("../errors");

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);

test("constants and basic arithmetic", () => {
  close(evaluateFormula("pi/2"), Math.PI / 2);
  close(evaluateFormula("π"), Math.PI);
  close(evaluateFormula("2pi"), 2 * Math.PI);
  close(evaluateFormula("e"), Math.E);
  close(evaluateFormula("1.5"), 1.5);
  close(evaluateFormula("2e-3"), 0.002);
  close(evaluateFormula("1/2"), 0.5);
  close(evaluateFormula("1 + 2 * 3"), 7);
  close(evaluateFormula("7 − 2 × 3 ÷ 2"), 4);
});

test("precedence", () => {
  close(evaluateFormula("-2^2"), -4);
  close(evaluateFormula("2^3^2"), 512);
  close(evaluateFormula("2^-1"), 0.5);
  close(evaluateFormula("2(1+1)"), 4);
  close(evaluateFormula("8/2/2"), 2);
  close(evaluateFormula("--3"), 3);
  close(evaluateFormula("+3"), 3);
});

test("t is zero", () => {
  close(evaluateFormula("pi t^2"), 0);
  close(evaluateFormula("t"), 0);
  close(evaluateFormula("cos(pi t)"), 1);
});

test("functions and root sign", () => {
  close(evaluateFormula("sin(pi/2)"), 1);
  close(evaluateFormula("sqrt(4)"), 2);
  close(evaluateFormula("√4"), 2);
  close(evaluateFormula("exp(0)"), 1);
  close(evaluateFormula("ln(e)"), 1);
  close(evaluateFormula("abs(-3)"), 3);
  close(evaluateFormula("atan(1)"), Math.PI / 4);
});

test("numbers pass through", () => {
  assert.equal(evaluateFormula(0.25), 0.25);
  assert.throws(() => evaluateFormula(Infinity), { code: "INVALID_ARG" });
  assert.throws(() => evaluateFormula(NaN), { code: "INVALID_ARG" });
});

test("bad input throws INVALID_ARG", () => {
  const bad = ["", "  ", "1+", "(1", "1)", "foo", "sin", "sin 1", "1/0", "ln(0)", "sqrt(-1)",
    "2^", "1 $ 2", "constructor", "__proto__", "x", "(", "*2", "1 2 +", "9".repeat(201)];
  for (const b of bad) {
    assert.throws(() => evaluateFormula(b), (e) => e instanceof CircuitError && e.code === "INVALID_ARG", b);
  }
  for (const b of [null, undefined, {}, [], true]) {
    assert.throws(() => evaluateFormula(b), { code: "INVALID_ARG" });
  }
});

test("length limit is 200", () => {
  assert.equal(evaluateFormula("1".padEnd(200, " ")), 1);
  assert.throws(() => evaluateFormula("1".padEnd(201, " ")), { code: "INVALID_ARG" });
});
