const test = require("node:test");
const assert = require("node:assert/strict");
const { simulate } = require("../simulate");
const { resolveGate } = require("../gates");

const s = Math.SQRT1_2;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} !~ ${b}`);
const closeAll = (a, b) => {
  assert.equal(a.length, b.length);
  for (let i = 0; i < b.length; i++) close(a[i], b[i]);
};
const closeAmps = (a, b) => {
  assert.equal(a.length, b.length);
  for (let i = 0; i < b.length; i++) {
    close(a[i][0], b[i][0]);
    close(a[i][1], b[i][1]);
  }
};
const closeBloch = (b, [x, y, z]) => {
  close(b.x, x);
  close(b.y, y);
  close(b.z, z);
};

// Hand-built NormalizedCircuit helpers (what parse.js would produce).
const g = (entry) => resolveGate(entry);
const op = (wire, entry, extra = {}) => ({ wire, gate: g(entry), ...extra });
const ctl = (wire, value = 1) => ({ wire, value });
const disp = (wire, entry) => ({ wire, gate: g(entry) });
const col = (index, parts = {}) => ({
  index,
  controls: [],
  ops: [],
  inputA: null,
  measures: [],
  displays: [],
  ...parts,
});
const circuit = (qubits, columns, init) => ({
  qubits,
  init: init ?? Array.from({ length: qubits }, () => 0),
  columns,
});
const BELL = () =>
  circuit(2, [col(0, { ops: [op(0, "H")] }), col(1, { controls: [ctl(0)], ops: [op(1, "X")] })]);

test("empty circuit returns the init state", () => {
  const r = simulate(circuit(2, [], [1, "i"]));
  assert.equal(r.qubits, 2);
  closeAll(r.probabilities, [0, 0.5, 0, 0.5]);
  closeBloch(r.bloch[0], [0, 0, -1]);
  closeBloch(r.bloch[1], [0, 1, 0]);
  assert.deepEqual(r.displays, []);
  assert.deepEqual(r.measurements, []);
  assert.deepEqual(r.measuredWires, []);
  assert.deepEqual(r.measurementDistribution, {});
});

test("H|0> gives amps [s, s]", () => {
  const r = simulate(circuit(1, [col(0, { ops: [op(0, "H")] })]));
  closeAmps(r.amplitudes, [[s, 0], [s, 0]]);
  closeAll(r.probabilities, [0.5, 0.5]);
  closeBloch(r.bloch[0], [1, 0, 0]);
});

test("X|0> gives p = [0, 1]", () => {
  const r = simulate(circuit(1, [col(0, { ops: [op(0, "X")] })]));
  closeAll(r.probabilities, [0, 1]);
});

test("Bell: probabilities, amplitudes, Bloch vectors", () => {
  const r = simulate(BELL());
  closeAll(r.probabilities, [0.5, 0, 0, 0.5]);
  closeAmps(r.amplitudes, [[s, 0], [0, 0], [0, 0], [s, 0]]);
  closeBloch(r.bloch[0], [0, 0, 0]);
  closeBloch(r.bloch[1], [0, 0, 0]);
});

test("GHZ3 has p[0] = p[7] = .5", () => {
  const r = simulate(
    circuit(3, [
      col(0, { ops: [op(0, "H")] }),
      col(1, { controls: [ctl(0)], ops: [op(1, "X")] }),
      col(2, { controls: [ctl(0)], ops: [op(2, "X")] }),
    ]),
  );
  close(r.probabilities[0], 0.5);
  close(r.probabilities[7], 0.5);
});

test("anti-control X acts when the control wire is 0", () => {
  const r = simulate(circuit(2, [col(0, { controls: [ctl(0, 0)], ops: [op(1, "X")] })]));
  closeAll(r.probabilities, [0, 0, 1, 0]);
});

test("a column holding only controls is a no-op", () => {
  const r = simulate(circuit(2, [col(0, { controls: [ctl(0)] })]));
  closeAll(r.probabilities, [1, 0, 0, 0]);
});

test("Rx(pi/2)|0> gives amps [[s, 0], [0, -s]]", () => {
  const r = simulate(circuit(1, [col(0, { ops: [op(0, { id: "Rxft", arg: "pi/2" })] })]));
  closeAmps(r.amplitudes, [[s, 0], [0, -s]]);
});

test("Ry(pi/3)|0> gives amps and Bloch", () => {
  const r = simulate(circuit(1, [col(0, { ops: [op(0, { id: "Ryft", arg: "pi/3" })] })]));
  closeAmps(r.amplitudes, [[Math.cos(Math.PI / 6), 0], [Math.sin(Math.PI / 6), 0]]);
  closeBloch(r.bloch[0], [Math.sin(Math.PI / 3), 0, Math.cos(Math.PI / 3)]);
});

test("Rz(pi/2)|0> has amp0 = e^{-i pi/4}", () => {
  const r = simulate(circuit(1, [col(0, { ops: [op(0, { id: "Rzft", arg: "pi/2" })] })]));
  close(r.amplitudes[0][0], Math.cos(Math.PI / 4));
  close(r.amplitudes[0][1], -Math.sin(Math.PI / 4));
});

test("init + then Z^1/2 gives Bloch (0, 1, 0)", () => {
  const r = simulate(circuit(1, [col(0, { ops: [op(0, "Z^½")] })], ["+"]));
  closeBloch(r.bloch[0], [0, 1, 0]);
});

test("T on |1> gives amp1 = e^{i pi/4}", () => {
  const r = simulate(circuit(1, [col(0, { ops: [op(0, "Z^¼")] })], [1]));
  close(r.amplitudes[1][0], Math.cos(Math.PI / 4));
  close(r.amplitudes[1][1], Math.sin(Math.PI / 4));
});

test("Swap exchanges two wires", () => {
  const r = simulate(circuit(2, [col(0, { ops: [op(0, "Swap", { partner: 1 })] })], [1, 0]));
  closeAll(r.probabilities, [0, 0, 1, 0]);
});

test("QFT2 on |01>: every amp has magnitude .5 and amp_y = .5 i^y", () => {
  const r = simulate(circuit(2, [col(0, { ops: [op(0, "QFT2")] })], [1, 0]));
  for (let y = 0; y < 4; y++) {
    const [re, im] = r.amplitudes[y];
    close(Math.hypot(re, im), 0.5);
    close(re, 0.5 * Math.cos((Math.PI / 2) * y));
    close(im, 0.5 * Math.sin((Math.PI / 2) * y));
  }
});

test("inc2 on |11> gives |00>, dec2 undoes it", () => {
  const up = simulate(circuit(2, [col(0, { ops: [op(0, "inc2")] })], [1, 1]));
  closeAll(up.probabilities, [1, 0, 0, 0]);
  const down = simulate(circuit(2, [col(0, { ops: [op(0, "dec2")] })], [0, 0]));
  closeAll(down.probabilities, [0, 0, 0, 1]);
});

test("+=A2 with inputA1 and init [0,0,1] gives p[5] = 1", () => {
  const r = simulate(
    circuit(
      3,
      [col(0, { ops: [op(0, "+=A2")], inputA: { wire: 2, height: 1 } })],
      [0, 0, 1],
    ),
  );
  close(r.probabilities[5], 1);
});

test("-=A2 subtracts the input register mod 2^n", () => {
  const r = simulate(
    circuit(
      3,
      [col(0, { ops: [op(0, "-=A2")], inputA: { wire: 2, height: 1 } })],
      [0, 0, 1],
    ),
  );
  close(r.probabilities[4 | 3], 1); // 0 - 1 mod 4 = 3, inputA wire stays 1
});

test("Measure after H: measurement record, Bloch zero, distribution", () => {
  const r = simulate(
    circuit(1, [col(0, { ops: [op(0, "H")] }), col(1, { measures: [0] })]),
  );
  assert.equal(r.measurements.length, 1);
  assert.equal(r.measurements[0].col, 1);
  assert.equal(r.measurements[0].wire, 0);
  close(r.measurements[0].p1, 0.5);
  closeBloch(r.bloch[0], [0, 0, 0]);
  assert.deepEqual(r.measuredWires, [0]);
  assert.deepEqual(Object.keys(r.measurementDistribution), ["0", "1"]);
  close(r.measurementDistribution["0"], 0.5);
  close(r.measurementDistribution["1"], 0.5);
  // deferred: the state vector is unchanged by Measure
  closeAmps(r.amplitudes, [[s, 0], [s, 0]]);
});

test("Bell + Measure both wires: distribution {00: .5, 11: .5}", () => {
  const c = BELL();
  c.columns.push(col(2, { measures: [0, 1] }));
  const r = simulate(c);
  assert.deepEqual(r.measuredWires, [0, 1]);
  assert.deepEqual(Object.keys(r.measurementDistribution).sort(), ["00", "11"]);
  close(r.measurementDistribution["00"], 0.5);
  close(r.measurementDistribution["11"], 0.5);
  assert.equal(r.measurements.length, 2);
});

test("measurementDistribution key puts the highest wire leftmost", () => {
  // wire 0 = 1, wire 2 = 0, measure wires 0 and 2 -> key "01"
  const r = simulate(
    circuit(3, [col(0, { ops: [op(0, "X")] }), col(1, { measures: [0, 2] })]),
  );
  assert.deepEqual(r.measuredWires, [0, 2]);
  assert.deepEqual(r.measurementDistribution, { "01": 1 });
});

test("measuring only one wire of Bell marginalizes the distribution", () => {
  const c = BELL();
  c.columns.push(col(2, { measures: [1] }));
  const r = simulate(c);
  assert.deepEqual(r.measuredWires, [1]);
  close(r.measurementDistribution["0"], 0.5);
  close(r.measurementDistribution["1"], 0.5);
});

test("measuring an already-measured wire is not listed twice", () => {
  const r = simulate(
    circuit(1, [
      col(0, { ops: [op(0, "H")] }),
      col(1, { measures: [0] }),
      col(2, { measures: [0] }),
    ]),
  );
  assert.equal(r.measurements.length, 1);
  assert.equal(r.measurements[0].col, 1);
});

test("measurement records the column index, not the position in columns", () => {
  const r = simulate(circuit(1, [col(4, { ops: [op(0, "H")] }), col(7, { measures: [0] })]));
  assert.equal(r.measurements[0].col, 7);
});

test("controlled Bloch display: conditionProbability 0.5", () => {
  const c = BELL();
  c.columns.push(col(2, { controls: [ctl(0)], displays: [disp(1, "Bloch")] }));
  const r = simulate(c);
  assert.equal(r.displays.length, 1);
  const d = r.displays[0];
  assert.equal(d.col, 2);
  assert.equal(d.wire, 1);
  assert.equal(d.span, 1);
  assert.equal(d.kind, "bloch");
  close(d.conditionProbability, 0.5);
  closeBloch(d.bloch, [0, 0, -1]); // wire 1 is |1> given wire 0 = 1
});

test("uncontrolled Bloch display has conditionProbability 1", () => {
  const c = BELL();
  c.columns.push(col(2, { displays: [disp(1, "Bloch")] }));
  const d = simulate(c).displays[0];
  assert.equal(d.conditionProbability, 1);
  closeBloch(d.bloch, [0, 0, 0]);
});

test("displays read the state entering the column, conditioned on controls", () => {
  const r = simulate(
    circuit(2, [
      col(0, { ops: [op(0, "H")] }),
      col(1, { controls: [ctl(0)], ops: [op(1, "X")], displays: [disp(1, "Chance")] }),
    ]),
  );
  const d = r.displays[0];
  assert.equal(d.kind, "chance");
  close(d.conditionProbability, 0.5);
  closeAll(d.probabilities, [1, 0]); // before the X ran
  closeAll(r.probabilities, [0.5, 0, 0, 0.5]);
});

test("display with an impossible condition gets null fields", () => {
  // wire 0 stays |0>, so "control wire 0 = 1" has probability 0
  const r = simulate(
    circuit(2, [
      col(0, {
        controls: [ctl(0)],
        displays: [disp(1, "Bloch")],
      }),
      col(1, { controls: [ctl(0)], displays: [disp(1, "Chance")] }),
      col(2, { controls: [ctl(0)], displays: [disp(1, "Amps1")] }),
      col(3, { controls: [ctl(0)], displays: [disp(1, "Density")] }),
    ]),
  );
  assert.equal(r.displays.length, 4);
  for (const d of r.displays) assert.equal(d.conditionProbability, 0);
  assert.equal(r.displays[0].bloch, null);
  assert.equal(r.displays[1].probabilities, null);
  assert.equal(r.displays[2].probabilities, null);
  assert.equal(r.displays[2].pure, null);
  assert.equal(r.displays[2].amplitudes, null);
  assert.equal(r.displays[3].density, null);
});

test("Amps2 over both wires of a Bell pair is pure (Tr rho^2 = 1)", () => {
  const c = BELL();
  c.columns.push(col(2, { displays: [disp(0, "Amps2")] }));
  const d = simulate(c).displays[0];
  assert.equal(d.kind, "amps");
  assert.equal(d.span, 2);
  assert.equal(d.conditionProbability, 1);
  closeAll(d.probabilities, [0.5, 0, 0, 0.5]);
  assert.equal(d.pure, true);
  closeAmps(d.amplitudes, [[s, 0], [0, 0], [0, 0], [s, 0]]);
});

test("Amps2 on a Bell wire plus a spectator: not pure, amplitudes null", () => {
  // Bell on wires 0,1; Amps2 covers wires 1,2, so wire 1 is entangled with the outside
  const r = simulate(
    circuit(3, [
      col(0, { ops: [op(0, "H")] }),
      col(1, { controls: [ctl(0)], ops: [op(1, "X")] }),
      col(2, { displays: [disp(1, "Amps2")] }),
    ]),
  );
  const d = r.displays[0];
  assert.equal(d.span, 2);
  closeAll(d.probabilities, [0.5, 0.5, 0, 0]);
  assert.equal(d.pure, false);
  assert.equal(d.amplitudes, null);
});

test("Amps2 on a measured Bell pair: not pure, amplitudes null", () => {
  const c = BELL();
  c.columns.push(col(2, { measures: [0, 1] }));
  c.columns.push(col(3, { displays: [disp(0, "Amps2")] }));
  const d = simulate(c).displays[0];
  closeAll(d.probabilities, [0.5, 0, 0, 0.5]);
  assert.equal(d.pure, false);
  assert.equal(d.amplitudes, null);
});

test("Amps1 on a pure superposition: pure, amplitudes with real positive max", () => {
  const r = simulate(
    circuit(1, [col(0, { ops: [op(0, "H")] }), col(1, { displays: [disp(0, "Amps1")] })]),
  );
  const d = r.displays[0];
  assert.equal(d.pure, true);
  closeAll(d.probabilities, [0.5, 0.5]);
  closeAmps(d.amplitudes, [[s, 0], [s, 0]]);
});

test("Amps1 on an entangled wire is not pure", () => {
  const c = BELL();
  c.columns.push(col(2, { displays: [disp(1, "Amps1")] }));
  const d = simulate(c).displays[0];
  assert.equal(d.pure, false);
  assert.equal(d.amplitudes, null);
});

test("Amps2 on a product state returns the pure amplitudes", () => {
  const r = simulate(
    circuit(
      2,
      [col(0, { displays: [disp(0, "Amps2")] })],
      ["+", 1],
    ),
  );
  const d = r.displays[0];
  assert.equal(d.pure, true);
  closeAmps(d.amplitudes, [[0, 0], [0, 0], [s, 0], [s, 0]]);
});

test("Density display: Bell wire is maximally mixed", () => {
  const c = BELL();
  c.columns.push(col(2, { displays: [disp(0, "Density")] }));
  const d = simulate(c).displays[0];
  assert.equal(d.kind, "density");
  assert.equal(d.density.length, 2);
  closeAmps(d.density[0], [[0.5, 0], [0, 0]]);
  closeAmps(d.density[1], [[0, 0], [0.5, 0]]);
});

test("Density2 on a Bell pair is the pure Bell projector", () => {
  const c = BELL();
  c.columns.push(col(2, { displays: [disp(0, "Density2")] }));
  const d = simulate(c).displays[0];
  assert.equal(d.density.length, 4);
  assert.equal(d.density[0].length, 4);
  close(d.density[0][3][0], 0.5);
  close(d.density[3][0][0], 0.5);
});

test("density over a measured wire drops coherences between measured bits", () => {
  const r = simulate(
    circuit(1, [
      col(0, { ops: [op(0, "H")] }),
      col(1, { measures: [0] }),
      col(2, { displays: [disp(0, "Density")] }),
    ]),
  );
  const d = r.displays[0];
  closeAmps(d.density[0], [[0.5, 0], [0, 0]]);
  closeAmps(d.density[1], [[0, 0], [0.5, 0]]);
});

test("Bloch display on a measured wire reports x = y = 0", () => {
  const r = simulate(
    circuit(1, [
      col(0, { ops: [op(0, "H")] }),
      col(1, { measures: [0] }),
      col(2, { displays: [disp(0, "Bloch")] }),
    ]),
  );
  closeBloch(r.displays[0].bloch, [0, 0, 0]);
});

test("a display in the same column as a Measure sees the pre-measure state", () => {
  const r = simulate(
    circuit(2, [
      col(0, { ops: [op(0, "H")] }),
      col(1, { measures: [0], displays: [disp(1, "Bloch")] }),
    ]),
  );
  closeBloch(r.displays[0].bloch, [0, 0, 1]);
});

test("Z on a measured wire keeps the deferred measurement", () => {
  const r = simulate(
    circuit(1, [
      col(0, { ops: [op(0, "H")] }),
      col(1, { measures: [0] }),
      col(2, { ops: [op(0, "Z")] }),
    ]),
  );
  closeAmps(r.amplitudes, [[s, 0], [-s, 0]]);
  assert.deepEqual(r.measuredWires, [0]);
});

test("displays come back in column order, then wire order", () => {
  const r = simulate(
    circuit(3, [
      col(2, { displays: [disp(2, "Bloch"), disp(0, "Bloch")] }),
      col(5, { displays: [disp(1, "Chance")] }),
    ]),
  );
  assert.deepEqual(
    r.displays.map((d) => [d.col, d.wire]),
    [[2, 0], [2, 2], [5, 1]],
  );
});

test("output snapping: tiny numbers are exactly 0", () => {
  const r = simulate(
    circuit(2, [
      col(0, { ops: [op(0, "H")] }),
      col(1, { ops: [op(0, "H")] }),
      col(2, { displays: [disp(0, "Density"), disp(1, "Bloch")] }),
    ]),
  );
  // H then H leaves ~1e-17 residue in amp1 without snapping
  assert.ok(Object.is(r.amplitudes[1][0], 0));
  assert.ok(Object.is(r.probabilities[1], 0));
  const nums = [];
  JSON.parse(JSON.stringify(r), (_, v) => {
    if (typeof v === "number") nums.push(v);
    return v;
  });
  for (const v of nums) assert.ok(v === 0 || Math.abs(v) >= 1e-12, `unsnapped ${v}`);
  for (const v of nums) assert.ok(!Object.is(v, -0));
});

test("response has the contract shape and survives JSON", () => {
  const r = simulate(BELL());
  const back = JSON.parse(JSON.stringify(r));
  assert.deepEqual(Object.keys(back).sort(), [
    "amplitudes",
    "bloch",
    "displays",
    "measuredWires",
    "measurementDistribution",
    "measurements",
    "probabilities",
    "qubits",
  ]);
  assert.equal(back.probabilities.length, 4);
  assert.equal(back.amplitudes.length, 4);
  assert.equal(back.bloch.length, 2);
});

test("simulate does not mutate its input", () => {
  const c = BELL();
  const before = JSON.stringify(c);
  simulate(c);
  assert.equal(JSON.stringify(c), before);
});
