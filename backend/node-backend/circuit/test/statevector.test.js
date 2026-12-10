const test = require("node:test");
const assert = require("node:assert/strict");
const sv = require("../statevector");

const s = Math.SQRT1_2;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} !~ ${b}`);
const closeAll = (a, b) => {
  assert.equal(a.length, b.length);
  for (let i = 0; i < b.length; i++) close(a[i], b[i]);
};
const amp = (st, i) => [st.re[i], st.im[i]];
const C = (re, im = 0) => [re, im];
const H = [C(s), C(s), C(s), C(-s)];
const X = [C(0), C(1), C(1), C(0)];
const Z = [C(1), C(0), C(0), C(-1)];
const bloch = (st, w) => sv.blochFromDensity(sv.reducedDensity(st, [w], 0));
const checkBloch = (b, [x, y, z]) => { close(b.x, x); close(b.y, y); close(b.z, z); };

test("createState handles init values", () => {
  const st = sv.createState(2, [1, "+"]);
  assert.equal(st.n, 2);
  assert.ok(st.re instanceof Float64Array && st.im instanceof Float64Array);
  closeAll(sv.probabilities(st), [0, 0.5, 0, 0.5]);
  const m = sv.createState(1, ["-i"]);
  checkBloch(bloch(m, 0), [0, -1, 0]);
  closeAll(sv.probabilities(sv.createState(3)), [1, 0, 0, 0, 0, 0, 0, 0]);
});

test("H and X", () => {
  const st = sv.createState(1, [0]);
  sv.applyMatrix(st, 0, H, 0, 0);
  close(st.re[0], s); close(st.re[1], s);
  const x = sv.createState(1, [0]);
  sv.applyMatrix(x, 0, X, 0, 0);
  closeAll(sv.probabilities(x), [0, 1]);
});

test("Bell state", () => {
  const st = sv.createState(2, [0, 0]);
  sv.applyMatrix(st, 0, H, 0, 0);
  sv.applyMatrix(st, 1, X, 1, 1);
  closeAll(sv.probabilities(st), [0.5, 0, 0, 0.5]);
  close(st.re[0], s); close(st.re[3], s);
  checkBloch(bloch(st, 0), [0, 0, 0]);
  checkBloch(bloch(st, 1), [0, 0, 0]);
});

test("GHZ3", () => {
  const st = sv.createState(3, [0, 0, 0]);
  sv.applyMatrix(st, 0, H, 0, 0);
  sv.applyMatrix(st, 1, X, 1, 1);
  sv.applyMatrix(st, 2, X, 1, 1);
  const p = sv.probabilities(st);
  close(p[0], 0.5); close(p[7], 0.5);
});

test("anti-control", () => {
  const st = sv.createState(2, [0, 0]);
  sv.applyMatrix(st, 1, X, 1, 0);
  closeAll(sv.probabilities(st), [0, 0, 1, 0]);
});

test("Rx, Ry, Rz, S-phase, T", () => {
  const th = Math.PI / 2;
  const c = Math.cos(th / 2), sn = Math.sin(th / 2);
  const rx = sv.createState(1, [0]);
  sv.applyMatrix(rx, 0, [C(c), C(0, -sn), C(0, -sn), C(c)], 0, 0);
  closeAll(amp(rx, 0), [s, 0]);
  closeAll(amp(rx, 1), [0, -s]);

  const t3 = Math.PI / 3;
  const ry = sv.createState(1, [0]);
  sv.applyMatrix(ry, 0, [C(Math.cos(t3 / 2)), C(-Math.sin(t3 / 2)), C(Math.sin(t3 / 2)), C(Math.cos(t3 / 2))], 0, 0);
  closeAll(amp(ry, 0), [Math.cos(Math.PI / 6), 0]);
  closeAll(amp(ry, 1), [Math.sin(Math.PI / 6), 0]);
  checkBloch(bloch(ry, 0), [Math.sin(t3), 0, Math.cos(t3)]);

  const rz = sv.createState(1, [0]);
  sv.applyMatrix(rz, 0, [C(Math.cos(-th / 2), Math.sin(-th / 2)), C(0), C(0), C(Math.cos(th / 2), Math.sin(th / 2))], 0, 0);
  closeAll(amp(rz, 0), [Math.cos(Math.PI / 4), -Math.sin(Math.PI / 4)]);

  const sg = sv.createState(1, ["+"]);
  sv.applyMatrix(sg, 0, [C(1), C(0), C(0), C(0, 1)], 0, 0);
  checkBloch(bloch(sg, 0), [0, 1, 0]);

  const tg = sv.createState(1, [1]);
  sv.applyMatrix(tg, 0, [C(1), C(0), C(0), C(s, s)], 0, 0);
  closeAll(amp(tg, 1), [s, s]);
});

test("swap", () => {
  const st = sv.createState(2, [1, 0]);
  sv.applySwap(st, 0, 1, 0, 0);
  closeAll(sv.probabilities(st), [0, 0, 1, 0]);
  const c = sv.createState(3, [1, 0, 1]); // index 5; control on wire 2
  sv.applySwap(c, 0, 1, 4, 4);
  closeAll(sv.probabilities(c), [0, 0, 0, 0, 0, 0, 1, 0]);
});

test("QFT2 on |01> and inverse", () => {
  const st = sv.createState(2, [1, 0]);
  sv.applyQft(st, 0, 2, false, 0, 0);
  for (let y = 0; y < 4; y++) {
    const ang = (Math.PI / 2) * y;
    closeAll(amp(st, y), [0.5 * Math.cos(ang), 0.5 * Math.sin(ang)]);
  }
  sv.applyQft(st, 0, 2, true, 0, 0);
  closeAll(sv.probabilities(st), [0, 1, 0, 0]);
});

test("inc2 on |11> gives |00>, and inputA add", () => {
  const st = sv.createState(2, [1, 1]);
  sv.applyPermutation(st, 0, 2, (l) => (l + 1) & 3, 0, 0);
  closeAll(sv.probabilities(st), [1, 0, 0, 0]);
  // +=A2 on wires 0,1 with inputA on wire 2 (1 bit): init [0,0,1] -> index 5
  const a = sv.createState(3, [0, 0, 1]);
  sv.applyPermutation(a, 0, 2, (l, i) => (l + ((i >> 2) & 1)) & 3, 0, 0);
  // wires 0,1 local 0 + 1 = 1 -> index 1 | 4 = 5
  close(sv.probabilities(a)[5], 1);
});

test("project", () => {
  const st = sv.createState(1, ["+"]);
  const r = sv.project(st, 1, 1);
  close(r.norm2, 0.5);
  closeAll(sv.probabilities(r.state), [0, 1]);
  assert.equal(sv.project(sv.createState(1, [0]), 1, 1).state, null);
});

test("reducedDensity with measured wire and Bloch", () => {
  const st = sv.createState(1, [0]);
  sv.applyMatrix(st, 0, H, 0, 0);
  checkBloch(bloch(st, 0), [1, 0, 0]);
  const rho = sv.reducedDensity(st, [0], 1); // wire 0 measured: off-diagonals dropped
  close(rho[0][1][0], 0); close(rho[1][0][0], 0);
  close(rho[0][0][0], 0.5);
  checkBloch(sv.blochFromDensity(rho), [0, 0, 0]);
  const zst = sv.createState(1, [1]);
  sv.applyMatrix(zst, 0, Z, 0, 0);
  checkBloch(bloch(zst, 0), [0, 0, -1]);
});

test("reducedAmps agrees with reducedDensity", () => {
  const st = sv.createState(3, [0, 0, 0]);
  sv.applyMatrix(st, 0, H, 0, 0);
  sv.applyMatrix(st, 1, X, 1, 1);
  sv.applyMatrix(st, 2, H, 2, 2);
  for (const [wires, mm] of [[[0], 0], [[0, 1], 0], [[1, 2], 2], [[0, 1, 2], 1]]) {
    const rho = sv.reducedDensity(st, wires, mm);
    const r = sv.reducedAmps(st, wires, mm);
    let p = 0;
    rho.forEach((row, a) => row.forEach((c, b) => { p += c[0] ** 2 + c[1] ** 2; }));
    assert.ok(Math.abs(p - r.purity) < 1e-9);
    rho.forEach((row, a) => {
      assert.ok(Math.abs(row[a][0] - r.diag[a]) < 1e-9);
      assert.ok(Math.abs(row[r.k][0] - r.column[a][0]) < 1e-9);
      assert.ok(Math.abs(row[r.k][1] - r.column[a][1]) < 1e-9);
    });
  }
});
