const test = require("node:test");
const assert = require("node:assert/strict");
const { simulateCircuit } = require("../index");

const s = Math.SQRT1_2;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} !~ ${b}`);
const closeAll = (a, b) => {
  assert.equal(a.length, b.length);
  b.forEach((v, i) => close(a[i], v));
};
const run = (cols, extra = {}) => {
  const r = simulateCircuit({ circuit: { cols, ...(extra.init ? { init: extra.init } : {}) } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};

test("H|0>", () => {
  const b = run([["H"]]);
  close(b.amplitudes[0][0], s);
  close(b.amplitudes[1][0], s);
});

test("X|0>", () => closeAll(run([["X"]]).probabilities, [0, 1]));

test("Bell", () => {
  const b = run([["H"], ["•", "X"]]);
  closeAll(b.probabilities, [0.5, 0, 0, 0.5]);
  b.amplitudes.forEach((a, i) => {
    close(a[0], [s, 0, 0, s][i]);
    close(a[1], 0);
  });
  b.bloch.forEach((v) => {
    close(v.x, 0);
    close(v.y, 0);
    close(v.z, 0);
  });
});

test("GHZ3", () => {
  const p = run([["H"], ["•", "X"], ["•", 1, "X"]]).probabilities;
  close(p[0], 0.5);
  close(p[7], 0.5);
});

test("anti-control", () => closeAll(run([["◦", "X"]]).probabilities, [0, 0, 1, 0]));

test("Rx(pi/2)", () => {
  const a = run([[{ id: "Rxft", arg: "pi/2" }]]).amplitudes;
  close(a[0][0], s);
  close(a[0][1], 0);
  close(a[1][0], 0);
  close(a[1][1], -s);
});

test("Ry(pi/3)", () => {
  const b = run([[{ id: "Ryft", arg: "pi/3" }]]);
  close(b.amplitudes[0][0], Math.cos(Math.PI / 6));
  close(b.amplitudes[1][0], Math.sin(Math.PI / 6));
  close(b.bloch[0].x, Math.sin(Math.PI / 3));
  close(b.bloch[0].y, 0);
  close(b.bloch[0].z, Math.cos(Math.PI / 3));
});

test("Rz(pi/2) amp0 = e^{-i pi/4}", () => {
  const a = run([[{ id: "Rzft", arg: "pi/2" }]]).amplitudes[0];
  close(a[0], Math.cos(Math.PI / 4));
  close(a[1], -Math.sin(Math.PI / 4));
});

test("init + then Z^1/2", () => {
  const b = run([["Z^½"]], { init: ["+"] }).bloch[0];
  close(b.x, 0);
  close(b.y, 1);
  close(b.z, 0);
});

test("T on |1>", () => {
  const a = run([["Z^¼"]], { init: [1] }).amplitudes[1];
  close(a[0], s);
  close(a[1], s);
});

test("QFT2 on |01>", () => {
  const a = run([["QFT2"]], { init: [1, 0] }).amplitudes;
  const im = [0, 1, 0, -1];
  const re = [1, 0, -1, 0];
  a.forEach((v, y) => {
    close(Math.hypot(v[0], v[1]), 0.5);
    // amp_y = .5 * i^y
    close(v[0], 0.5 * re[y]);
    close(v[1], 0.5 * im[y]);
  });
});

test("inc2 on |11> gives |00>", () => {
  closeAll(run([["inc2"]], { init: [1, 1] }).probabilities, [1, 0, 0, 0]);
});

test("+=A2 with inputA1, init [0,0,1]", () => {
  const p = run([["+=A2", 1, "inputA1"]], { init: [0, 0, 1] }).probabilities;
  close(p[5], 1);
});

test("Measure after H", () => {
  const b = run([["H"], ["Measure"]]);
  assert.deepEqual(b.measurements.map((m) => ({ ...m, p1: Math.round(m.p1 * 1e9) / 1e9 })), [
    { col: 1, wire: 0, p1: 0.5 },
  ]);
  close(b.bloch[0].x, 0);
  close(b.bloch[0].y, 0);
  close(b.bloch[0].z, 0);
  close(b.measurementDistribution["0"], 0.5);
  close(b.measurementDistribution["1"], 0.5);
});

test("Bell + Measure both wires", () => {
  const d = run([["H"], ["•", "X"], ["Measure", "Measure"]]).measurementDistribution;
  assert.deepEqual(Object.keys(d).sort(), ["00", "11"]);
  close(d["00"], 0.5);
  close(d["11"], 0.5);
});

test("errors map to status and code", () => {
  const r = simulateCircuit({ circuit: { cols: [["Nope"]] } });
  assert.equal(r.status, 422);
  assert.equal(r.body.code, "UNKNOWN_GATE");
  assert.equal(simulateCircuit(null).status, 400);
});
