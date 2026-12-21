const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("../grading/variational");
const { REASONS, LIMITS } = require("../lib/types");

const near = (a, b, tol = 1e-9, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""} ${a} vs ${b}`);
const CYCLE4 = [[0, 1], [1, 2], [2, 3], [3, 0]];
const H_ZZ_X = [[1, "ZZ"], [1, "IX"]]; // ground energy -sqrt(2), hand-derived in the test below
const basis = (n, idx) => Array.from({ length: 1 << n }, (_, i) => (i === idx ? 1 : 0));

// ---------- QAOA ----------

test("maxCut: 4-cycle is 4, triangle 2, path 3, 5-cycle 4", () => {
  assert.equal(V.maxCut(4, CYCLE4), 4);
  assert.equal(V.maxCut(3, [[0, 1], [1, 2], [2, 0]]), 2);
  assert.equal(V.maxCut(4, [[0, 1], [1, 2], [2, 3]]), 3);
  assert.equal(V.maxCut(5, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]]), 4);
});

test("expectedCut: single edge matches 1/2 + 1/2 sin(4b) sin(g) by hand", () => {
  const edge = [[0, 1]];
  near(V.expectedCut(2, edge, 0, 0.3), 0.5);
  near(V.expectedCut(2, edge, Math.PI / 2, Math.PI / 8), 1);
  near(V.expectedCut(2, edge, Math.PI / 2, -Math.PI / 8), 0);
  for (const [g, b] of [[0.7, 0.2], [2.1, 1.3], [3, 0.5]]) {
    near(V.expectedCut(2, edge, g, b), 0.5 + 0.5 * Math.sin(4 * b) * Math.sin(g), 1e-12);
  }
});

test("expectedCut never exceeds maxCut and equals n_edges/2 at gamma 0", () => {
  near(V.expectedCut(4, CYCLE4, 0, 0.4), 2);
  for (const [g, b] of [[0.5, 0.3], [1.9, 0.8], [3.1, 1.5]]) {
    const e = V.expectedCut(4, CYCLE4, g, b);
    assert.ok(e >= -1e-12 && e <= 4 + 1e-12);
  }
});

test("qaoaReference: single edge reaches 1 on the grid, 4-cycle p=1 optimum is 3 (ratio 0.75)", () => {
  const one = V.qaoaReference(2, [[0, 1]]);
  near(one.best, 1, 1e-3);
  assert.ok(one.gamma >= 0 && one.gamma <= Math.PI && one.beta >= 0 && one.beta <= Math.PI / 2);
  const c4 = V.qaoaReference(4, CYCLE4);
  near(c4.best, 3, 1e-3); // p=1 on a 4-cycle: 3/4 of every edge
  near(V.expectedCut(4, CYCLE4, c4.gamma, c4.beta), c4.best, 1e-12);
});

// ---------- VQE ----------

test("pauliEnergy: basis states", () => {
  near(V.pauliEnergy([[1, "ZZ"]], basis(2, 0)), 1);
  near(V.pauliEnergy([[1, "ZZ"]], basis(2, 1)), -1);
  near(V.pauliEnergy([[1, "IZ"]], basis(2, 1)), -1); // wire 0 is rightmost
  near(V.pauliEnergy([[1, "ZI"]], basis(2, 1)), 1);
  near(V.pauliEnergy([[1, "ZI"]], basis(2, 2)), -1);
  near(V.pauliEnergy([[0.5, "II"], [2, "ZI"]], basis(2, 3)), 0.5 - 2);
  near(V.pauliEnergy([[1, "XX"], [1, "IX"]], basis(2, 0)), 0);
});

test("pauliEnergy: Bell state has XX=1, YY=-1, ZZ=1, scaled by coefficients", () => {
  const s = Math.SQRT1_2;
  const bell = [s, 0, 0, s];
  near(V.pauliEnergy([[1, "XX"]], bell), 1);
  near(V.pauliEnergy([[1, "YY"]], bell), -1);
  near(V.pauliEnergy([[1, "ZZ"]], bell), 1);
  near(V.pauliEnergy([[0.25, "XX"], [0.5, "YY"], [2, "ZZ"]], bell), 0.25 - 0.5 + 2);
});

test("ansatzState: known angles", () => {
  const z = V.ansatzState([0, 0, 0, 0]);
  assert.equal(z.length, 4);
  near(z[0], 1);
  const x1 = V.ansatzState([Math.PI, 0, 0, 0]); // Ry(pi) on wire 0 -> |1>, CNOT flips wire 1 -> |11>
  near(Math.abs(x1[3]), 1, 1e-12);
  const x0 = V.ansatzState([0, Math.PI, 0, 0]); // wire 1 only -> index 2
  near(Math.abs(x0[2]), 1, 1e-12);
  const any = V.ansatzState([0.3, -1.1, 2.2, 0.9]);
  near(any.reduce((s, a) => s + a * a, 0), 1, 1e-12);
});

test("jacobiEigenvalues matches a hand-diagonalised 4x4 (1,2,3,4)", () => {
  const m = [[2, 1, 0, 0], [1, 2, 0, 0], [0, 0, 3, -1], [0, 0, -1, 3]];
  const ev = V.jacobiEigenvalues(m);
  [1, 2, 3, 4].forEach((e, i) => near(ev[i], e, 1e-10));
  const full = V.jacobiEigenvalues([[4, 1, 2, 0], [1, 3, 0, 1], [2, 0, 1, 1], [0, 1, 1, 2]]);
  near(full.reduce((a, b) => a + b, 0), 10, 1e-10); // trace preserved
});

test("groundEnergy: ZZ + X on wire 0 is -sqrt(2); diagonal Hamiltonian picks the lowest sign", () => {
  near(V.groundEnergy(H_ZZ_X), -Math.SQRT2, 1e-10);
  near(V.groundEnergy([[1, "ZI"], [1, "IZ"]]), -2, 1e-10);
  near(V.groundEnergy([[0.5, "II"], [1, "ZZ"]]), -0.5, 1e-10);
});

test("groundEnergy rejects a non-real-symmetric Hamiltonian", () => {
  assert.throws(() => V.groundEnergy([[1, "XY"]]));
});

test("minimizeAnsatz is deterministic and reaches the ground energy when the ansatz can", () => {
  const a = V.minimizeAnsatz(H_ZZ_X);
  const b = V.minimizeAnsatz(H_ZZ_X);
  assert.deepEqual(a, b);
  near(a.energy, V.groundEnergy(H_ZZ_X), 1e-6);
  near(V.pauliEnergy(H_ZZ_X, V.ansatzState(a.theta)), a.energy, 1e-12);
  assert.equal(a.theta.length, 4);
  // never below the true ground energy
  const h = [[0.3, "ZI"], [-0.4, "IZ"], [0.2, "ZZ"], [0.15, "XX"], [0.15, "YY"]];
  const r = V.minimizeAnsatz(h);
  assert.ok(r.energy >= V.groundEnergy(h) - 1e-9);
});

// ---------- gradeValues ----------

test("gradeValues qaoa: pass, fail and fixed messages", () => {
  const params = { n: 4, edges: CYCLE4 };
  const ref = V.qaoaReference(4, CYCLE4);
  const check = { threshold: Math.floor((0.95 * ref.best / 4) * 1000) / 1000 };
  const ok = V.gradeValues("expected_cut", params, check, [ref.gamma, ref.beta]);
  assert.deepEqual([ok.passed, ok.reason], [true, "ok"]);
  const bad = V.gradeValues("expected_cut", params, check, [0, 0]);
  assert.deepEqual([bad.passed, bad.reason], [false, "wrong_value"]);
  assert.ok(!/\d/.test(bad.message), "message carries no numbers");
});

test("gradeValues vqe: pass at the minimiser, fail far away", () => {
  const params = { hamiltonian: H_ZZ_X };
  const m = V.minimizeAnsatz(H_ZZ_X);
  assert.equal(V.gradeValues("energy", params, {}, m.theta).passed, true);
  const bad = V.gradeValues("energy", params, { tol: 1.6e-3 }, [0, 0, 0, 0]);
  assert.deepEqual([bad.passed, bad.reason], [false, "wrong_value"]);
});

test("gradeValues rejects bad values: non-finite, non-array, too many -> build_error; short -> wrong_value", () => {
  const params = { n: 2, edges: [[0, 1]] };
  const check = { threshold: 0.5 };
  for (const v of [[NaN, 1], [Infinity, 1], ["1", 2], [null, 1], "12", null, undefined, {}, [], Array(LIMITS.maxValues + 1).fill(0.1), [1, 2, 3]]) {
    const r = V.gradeValues("expected_cut", params, check, v);
    assert.deepEqual([r.passed, r.reason], [false, "build_error"], JSON.stringify(v));
  }
  const short = V.gradeValues("expected_cut", params, check, [1]);
  assert.deepEqual([short.passed, short.reason], [false, "wrong_value"]);
  const shortVqe = V.gradeValues("energy", { hamiltonian: H_ZZ_X }, {}, [0, 0, 0]);
  assert.equal(shortVqe.reason, "wrong_value");
  for (const r of ["build_error", "wrong_value"]) assert.ok(REASONS.includes(r));
});

test("gradeValues: unknown kind or malformed params is a build_error, never a throw", () => {
  assert.equal(V.gradeValues("nope", {}, {}, [1, 2]).reason, "build_error");
  assert.equal(V.gradeValues("expected_cut", {}, { threshold: 0.5 }, [1, 2]).reason, "build_error");
  assert.equal(V.gradeValues("energy", { hamiltonian: "x" }, {}, [0, 0, 0, 0]).reason, "build_error");
});
