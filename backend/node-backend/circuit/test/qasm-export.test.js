const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { toQasm, angleText } = require("../qasm-export");
const { toCode } = require("../code-export");
const { simulateCircuit } = require("../index");
const { HttpError } = require("../../lib/http");
const { buildFixtures, FIXTURE_PATH } = require("./write-fixtures");

const req = (cols, init, qubits) => {
  const circuit = { cols };
  if (init) circuit.init = init;
  return qubits ? { circuit, qubits } : { circuit };
};
const body = (r) => {
  const out = simulateCircuit(r);
  assert.equal(out.status, 200, JSON.stringify(out.body));
  return out.body;
};
const throwsGate = (r, col, wire) =>
  assert.throws(
    () => toQasm(r),
    (err) =>
      err instanceof HttpError &&
      err.code === "UNSUPPORTED_GATE" &&
      err.status === 422 &&
      err.extra.col === col &&
      err.extra.wire === wire,
  );
const lines = (qasm) => qasm.trim().split("\n");

test("Bell circuit golden QASM", () => {
  const out = toQasm(req([["H"], ["•", "X"]]));
  assert.equal(
    out.qasm,
    ['OPENQASM 2.0;', 'include "qelib1.inc";', "qreg q[2];", "h q[0];", "cx q[0],q[1];", ""].join("\n"),
  );
  assert.equal(out.qubits, 2);
  assert.deepEqual(out.measuredWires, []);
  assert.deepEqual(out.warnings, []);
  assert.deepEqual(out.ops, [
    { name: "h", qubits: [0], params: [] },
    { name: "cx", qubits: [0, 1], params: [] },
  ]);
});

test("measure adds creg; {measurements:false} drops measure and creg", () => {
  const r = req([["H"], ["•", "X"], ["Measure", "Measure"]]);
  const withM = toQasm(r);
  assert.equal(
    withM.qasm,
    [
      "OPENQASM 2.0;", 'include "qelib1.inc";', "qreg q[2];", "creg c[2];",
      "h q[0];", "cx q[0],q[1];", "measure q[0] -> c[0];", "measure q[1] -> c[1];", "",
    ].join("\n"),
  );
  assert.deepEqual(withM.measuredWires, [0, 1]);
  const without = toQasm(r, { measurements: false });
  assert.ok(!without.qasm.includes("creg"));
  assert.ok(!without.qasm.includes("measure"));
  assert.ok(without.ops.every((o) => o.name !== "measure"));
  assert.deepEqual(without.measuredWires, [0, 1]);
  assert.equal(toQasm(req([["H"]])).qasm.includes("creg"), false);
});

test("a repeated Measure on one wire is emitted once", () => {
  const out = toQasm(req([["Measure"], ["Measure"]]));
  assert.equal(out.ops.filter((o) => o.name === "measure").length, 1);
});

test("angle text", () => {
  assert.equal(angleText(Math.PI / 2), "pi/2");
  assert.equal(angleText(-Math.PI / 4), "-pi/4");
  assert.equal(angleText(Math.PI), "pi");
  assert.equal(angleText(-Math.PI), "-pi");
  assert.equal(angleText(3 * Math.PI / 4), "3*pi/4");
  assert.equal(angleText(Math.PI / 1024), "pi/1024");
  assert.equal(angleText(0), "0");
  assert.equal(angleText(0.3), "0.3");
  assert.equal(angleText(-1), "-1.0");
  assert.equal(angleText(1 / 3), "0.333333333333333");
  assert.equal(angleText(Math.PI / 3), "1.0471975511966");
});

test("angles in exported QASM come from formulas", () => {
  const rx = (arg) => toQasm(req([[{ id: "Rxft", arg }]])).qasm;
  assert.ok(rx("pi/2").includes("rx(pi/2) q[0];"));
  assert.ok(rx("-pi/4").includes("rx(-pi/4) q[0];"));
  assert.ok(rx("pi*3/8").includes("rx(3*pi/8) q[0];"));
  assert.ok(rx(0.3).includes("rx(0.3) q[0];"));
  assert.ok(rx("1/3").includes("rx(0.333333333333333) q[0];"));
  assert.ok(rx("pi/3").includes("rx(1.0471975511966) q[0];"));
});

test("single-wire gate names", () => {
  const ids = ["H", "X", "Y", "Z", "Z^½", "Z^-½", "Z^¼", "Z^-¼"];
  const out = toQasm(req(ids.map((id) => [id])));
  assert.deepEqual(out.ops.map((o) => o.name), ["h", "x", "y", "z", "s", "sdg", "t", "tdg"]);
  const rot = toQasm(req([[{ id: "Rxft", arg: "pi/2" }], [{ id: "Ryft", arg: "pi/2" }], [{ id: "Rzft", arg: "pi/2" }], [{ id: "Z^ft", arg: "1/2" }]]));
  assert.deepEqual(rot.ops.map((o) => o.name), ["rx", "ry", "rz", "u1"]);
  assert.ok(Math.abs(rot.ops[3].params[0] - Math.PI / 2) < 1e-12);
  assert.ok(rot.qasm.includes("u1(pi/2) q[0];"));
});

test("controlled gate names", () => {
  const names = (cols) => toQasm(req(cols)).ops.map((o) => o.name + o.qubits.join(""));
  assert.deepEqual(names([["•", "H"]]), ["ch01"]);
  assert.deepEqual(names([["•", "Y"]]), ["cy01"]);
  assert.deepEqual(names([["•", "Z"]]), ["cz01"]);
  assert.deepEqual(names([["•", "•", "X"]]), ["ccx012"]);
  assert.deepEqual(names([["•", "Z^½"]]), ["cu101"]);
  assert.deepEqual(names([["•", { id: "Rzft", arg: "pi/2" }]]), ["crz01"]);
  assert.deepEqual(names([["•", { id: "Rxft", arg: "pi/2" }]]), ["cu301"]);
  const rx = toQasm(req([["•", { id: "Rxft", arg: "pi/2" }]]));
  assert.ok(rx.qasm.includes("cu3(pi/2,-pi/2,pi/2) q[0],q[1];"));
  const ry = toQasm(req([["•", { id: "Ryft", arg: "pi/4" }]]));
  assert.ok(ry.qasm.includes("cu3(pi/4,0,0) q[0],q[1];"));
  assert.ok(toQasm(req([["•", "Z^¼"]])).qasm.includes("cu1(pi/4) q[0],q[1];"));
  assert.ok(toQasm(req([["•", "Z^-½"]])).qasm.includes("cu1(-pi/2) q[0],q[1];"));
});

test("two-control Z is wrapped in h on the target", () => {
  const out = toQasm(req([["•", "•", "Z"]]));
  assert.deepEqual(lines(out.qasm).slice(3), ["h q[2];", "ccx q[0],q[1],q[2];", "h q[2];"]);
  // target above the controls
  const top = toQasm(req([["Z", "•", "•"]]));
  assert.deepEqual(lines(top.qasm).slice(3), ["h q[0];", "ccx q[1],q[2],q[0];", "h q[0];"]);
});

test("Swap and controlled Swap", () => {
  const plain = toQasm(req([["Swap", "Swap"]]));
  assert.deepEqual(lines(plain.qasm).slice(3), ["cx q[0],q[1];", "cx q[1],q[0];", "cx q[0],q[1];"]);
  const ctl = toQasm(req([["•", "Swap", "Swap"]]));
  assert.deepEqual(lines(ctl.qasm).slice(3), ["cx q[2],q[1];", "ccx q[0],q[1],q[2];", "cx q[2],q[1];"]);
});

test("init values emit their preparation gates", () => {
  const out = toQasm(req([], [0, 1, "+", "-", "i", "-i"]));
  assert.deepEqual(
    lines(out.qasm).slice(3),
    ["x q[1];", "h q[2];", "x q[3];", "h q[3];", "h q[4];", "s q[4];", "h q[5];", "sdg q[5];"],
  );
  assert.equal(out.qubits, 6);
});

test("anti-control is wrapped in x before and after the column", () => {
  const out = toQasm(req([["◦", "X"]]));
  assert.deepEqual(lines(out.qasm).slice(3), ["x q[0];", "cx q[0],q[1];", "x q[0];"]);
});

test("anti-control with a two-control gate wraps only the anti-control wire", () => {
  const out = toQasm(req([["◦", "•", "X"]]));
  assert.deepEqual(lines(out.qasm).slice(3), ["x q[0];", "ccx q[0],q[1],q[2];", "x q[0];"]);
});

test("inc3 and a 3-control X are UNSUPPORTED_GATE with col and wire", () => {
  throwsGate(req([["H"], ["inc3"]]), 1, 0);
  throwsGate(req([["H", "H"], [1, "dec2"]]), 1, 1);
  throwsGate(req([["•", "•", "•", "X"]]), 0, 3);
  throwsGate(req([["+=A2", 1, "inputA2"]]), 0, 0);
  throwsGate(req([["•", "QFT2"]]), 0, 1);
  throwsGate(req([["•", "•", "H"]]), 0, 2);
});

test("engine errors pass through as CircuitError", () => {
  assert.throws(() => toQasm(req([["Nope"]])), (e) => e.name === "CircuitError" && e.code === "UNKNOWN_GATE");
  assert.throws(() => toQasm({}), (e) => e.name === "CircuitError" && e.code === "INVALID_REQUEST");
});

test("X^1/2 adds one warning per gate id and drops the global phase uncontrolled", () => {
  const out = toQasm(req([["X^½"], ["X^½"], ["Y^-½"]]));
  assert.deepEqual(out.ops.map((o) => o.name), ["rx", "rx", "ry"]);
  assert.equal(out.warnings.length, 2);
  assert.ok(out.warnings[0].includes("X^½"));
  assert.ok(out.warnings[1].includes("Y^-½"));
  assert.ok(toQasm(req([["Z^½"]])).warnings.length === 0);
});

test("controlled X^1/2 keeps the phase on the control and warns nothing", () => {
  const out = toQasm(req([["•", "X^½"]]));
  assert.deepEqual(out.warnings, []);
  assert.deepEqual(lines(out.qasm).slice(3), ["u1(pi/4) q[0];", "cu3(pi/2,-pi/2,pi/2) q[0],q[1];"]);
  const y = toQasm(req([["•", "Y^-½"]]));
  assert.deepEqual(lines(y.qasm).slice(3), ["u1(-pi/4) q[0];", "cu3(-pi/2,0,0) q[0],q[1];"]);
  const ft = toQasm(req([["•", { id: "X^ft", arg: "1/2" }]]));
  assert.deepEqual(lines(ft.qasm).slice(3), ["u1(pi/4) q[0];", "cu3(pi/2,-pi/2,pi/2) q[0],q[1];"]);
});

test("QFT3 emits Qiskit's synthesis; the inverse mirrors it", () => {
  const out = toQasm(req([["QFT3"]]));
  assert.deepEqual(lines(out.qasm).slice(3), [
    "h q[2];", "cu1(pi/2) q[2],q[1];", "cu1(pi/4) q[2],q[0];",
    "h q[1];", "cu1(pi/2) q[1],q[0];", "h q[0];",
    "cx q[0],q[2];", "cx q[2],q[0];", "cx q[0],q[2];",
  ]);
  const inv = toQasm(req([["QFT†3"]]));
  assert.deepEqual(lines(inv.qasm).slice(3), [
    "cx q[0],q[2];", "cx q[2],q[0];", "cx q[0],q[2];",
    "h q[0];", "cu1(-pi/2) q[1],q[0];", "h q[1];",
    "cu1(-pi/4) q[2],q[0];", "cu1(-pi/2) q[2],q[1];", "h q[2];",
  ]);
  assert.deepEqual(toQasm(req([["QFT1"]])).ops.map((o) => o.name), ["h"]);
});

// ---- test-local converter: ops -> Quirk columns -------------------------------------------

function opsToRequest(exported) {
  const n = exported.qubits;
  const cols = [];
  const put = (cells) => {
    const col = Array.from({ length: n }, () => 1);
    for (const [w, e] of Object.entries(cells)) col[w] = e;
    cols.push(col);
  };
  const Z = (lam) => ({ id: "Z^ft", arg: lam / Math.PI });
  const R = (id, th) => ({ id, arg: th });
  const ctl = (cs, t, gate) => put({ ...Object.fromEntries(cs.map((c) => [c, "•"])), [t]: gate });
  for (const { name, qubits: q, params: p } of exported.ops) {
    switch (name) {
      case "h": put({ [q[0]]: "H" }); break;
      case "x": put({ [q[0]]: "X" }); break;
      case "y": put({ [q[0]]: "Y" }); break;
      case "z": put({ [q[0]]: "Z" }); break;
      case "s": put({ [q[0]]: "Z^½" }); break;
      case "sdg": put({ [q[0]]: "Z^-½" }); break;
      case "t": put({ [q[0]]: "Z^¼" }); break;
      case "tdg": put({ [q[0]]: "Z^-¼" }); break;
      case "rx": put({ [q[0]]: R("Rxft", p[0]) }); break;
      case "ry": put({ [q[0]]: R("Ryft", p[0]) }); break;
      case "rz": put({ [q[0]]: R("Rzft", p[0]) }); break;
      case "u1": put({ [q[0]]: Z(p[0]) }); break;
      case "cx": ctl([q[0]], q[1], "X"); break;
      case "cy": ctl([q[0]], q[1], "Y"); break;
      case "cz": ctl([q[0]], q[1], "Z"); break;
      case "ch": ctl([q[0]], q[1], "H"); break;
      case "ccx": ctl([q[0], q[1]], q[2], "X"); break;
      case "crz": ctl([q[0]], q[1], R("Rzft", p[0])); break;
      case "cu1": ctl([q[0]], q[1], Z(p[0])); break;
      case "cu3": // controlled u3(theta, phi, lambda) = c-P(phi) c-Ry(theta) c-P(lambda)
        ctl([q[0]], q[1], Z(p[2]));
        ctl([q[0]], q[1], R("Ryft", p[0]));
        ctl([q[0]], q[1], Z(p[1]));
        break;
      case "measure": break;
      default: throw new Error(`converter: unknown op ${name}`);
    }
  }
  return { circuit: { cols }, qubits: n };
}

function equalUpToPhase(a, b, tol = 1e-9) {
  assert.equal(a.length, b.length);
  let k = 0;
  for (let i = 1; i < a.length; i++) if (Math.hypot(...a[i]) > Math.hypot(...a[k])) k = i;
  const [ar, ai] = a[k];
  const [br, bi] = b[k];
  const nb = Math.hypot(br, bi);
  assert.ok(nb > 1e-6, "reference amplitude vanished");
  // phase = a_k / b_k, unit modulus
  const pr = (ar * br + ai * bi) / (nb * nb);
  const pi_ = (ai * br - ar * bi) / (nb * nb);
  for (let i = 0; i < a.length; i++) {
    const er = b[i][0] * pr - b[i][1] * pi_;
    const ei = b[i][0] * pi_ + b[i][1] * pr;
    assert.ok(Math.abs(a[i][0] - er) < tol && Math.abs(a[i][1] - ei) < tol, `amp ${i}: [${a[i]}] vs [${er},${ei}]`);
  }
}

const roundTrip = (r) => {
  const exported = toQasm(r);
  equalUpToPhase(body(r).amplitudes, body(opsToRequest(exported)).amplitudes);
  return exported;
};

// Non-trivial input state so a wrong bit order or sign cannot hide.
const prep = [["H", 1, "Z^¼"], [1, { id: "Rxft", arg: 0.7 }, "H"], ["Z^¼", "Y^½", { id: "Ryft", arg: 1.1 }]];

test("QFT3 ops simulate to the original amplitudes up to global phase", () => {
  roundTrip(req([...prep, ["QFT3"]]));
  roundTrip(req([...prep, ["QFT3"]], [1, "+", "i"]));
});

test("QFT†3 ops simulate to the original amplitudes up to global phase", () => {
  roundTrip(req([...prep, ["QFT†3"]]));
  roundTrip(req([...prep, ["QFT3"], ["QFT†3"]]));
});

test("QFT2 and QFT on upper wires", () => {
  roundTrip(req([["H", "H", "Z^¼", "H"], [1, "QFT2", 1, 1], [1, 1, "QFT2"]]));
});

test("controlled Rx and controlled Swap ops match up to global phase", () => {
  roundTrip(req([...prep, ["•", { id: "Rxft", arg: 0.9 }, 1]]));
  roundTrip(req([...prep, [1, "•", { id: "Rxft", arg: "-pi/3" }]]));
  roundTrip(req([...prep, ["•", "Swap", "Swap"]]));
  roundTrip(req([...prep, ["Swap", "•", "Swap"]]));
  roundTrip(req([...prep, ["◦", "Swap", "Swap"]]));
});

test("every other mapped gate matches up to global phase", () => {
  const gates = [
    "H", "X", "Y", "Z", "Z^½", "Z^-½", "Z^¼", "Z^-¼", "X^½", "X^-½", "Y^½", "Y^-½",
    { id: "Rxft", arg: 0.4 }, { id: "Ryft", arg: -1.3 }, { id: "Rzft", arg: 2.2 },
    { id: "X^ft", arg: 0.37 }, { id: "Y^ft", arg: -0.61 }, { id: "Z^ft", arg: 0.83 },
  ];
  for (const g of gates) {
    roundTrip(req([...prep, [g]]));
    roundTrip(req([...prep, ["•", g]]));
    roundTrip(req([...prep, ["◦", g]]));
  }
  roundTrip(req([...prep, ["•", "•", "X"], ["•", "•", "Z"], ["X", "•", "•"], ["Z", "•", "•"]]));
  roundTrip(req([["H"], ["•", "X"], ["•", 1, "X"]], ["+", "-i", "i"]));
});

test("controlled gates are exact, including phase", () => {
  // |+> control: the relative phase between the control branches shows up in amplitudes.
  for (const g of ["X^½", "Y^-½", { id: "X^ft", arg: 0.37 }, { id: "Ryft", arg: 1.2 }]) {
    const r = req([["H"], ["•", g]]);
    const a = body(r).amplitudes;
    const b = body(opsToRequest(toQasm(r))).amplitudes;
    // exact controlled export: no phase freedom needed, compare directly
    for (let i = 0; i < a.length; i++) {
      assert.ok(Math.abs(a[i][0] - b[i][0]) < 1e-9 && Math.abs(a[i][1] - b[i][1]) < 1e-9, `amp ${i}`);
    }
  }
});

test("displays and spacers emit nothing", () => {
  const out = toQasm(req([["Bloch", "Chance2"], ["…", "Amps2"], ["Density"]]));
  assert.deepEqual(out.ops, []);
  assert.deepEqual(lines(out.qasm), ["OPENQASM 2.0;", 'include "qelib1.inc";', "qreg q[3];"]);
});

test("qubits option widens the register", () => {
  assert.ok(toQasm(req([["H"]], null, 3)).qasm.includes("qreg q[3];"));
});

test("only paper-qelib1 names are emitted", () => {
  const allowed = new Set("u3 u1 cx x y z h s sdg t tdg rx ry rz cz cy ch ccx crz cu1 cu3 measure".split(" "));
  for (const f of buildFixtures()) {
    for (const o of toQasm(f.request).ops) assert.ok(allowed.has(o.name), `${f.name}: ${o.name}`);
  }
});

// ---- code export -------------------------------------------------------------------------

test("toCode for Bell", () => {
  const code = toCode(toQasm(req([["H"], ["•", "X"]])));
  assert.deepEqual(Object.keys(code), ["qiskit", "cirq", "pennylane"]);
  assert.ok(code.qiskit.includes("qc = QuantumCircuit(2)"));
  assert.ok(code.qiskit.includes("qc.h(0)") && code.qiskit.includes("qc.cx(0, 1)"));
  assert.ok(code.qiskit.split("\n")[0].startsWith("#") && /least significant/.test(code.qiskit.split("\n")[0]));
  assert.ok(code.cirq.includes("q = cirq.LineQubit.range(2)"));
  assert.ok(code.cirq.includes("cirq.H(q[0])") && code.cirq.includes("cirq.CNOT(q[0], q[1])"));
  assert.ok(/most significant/.test(code.cirq.split("\n")[0]));
  assert.ok(code.pennylane.includes('dev = qml.device("default.qubit", wires=2)'));
  assert.ok(code.pennylane.includes("qml.Hadamard(wires=0)") && code.pennylane.includes("qml.CNOT(wires=[0, 1])"));
  assert.ok(code.pennylane.includes("return qml.probs(wires=[0, 1])"));
  assert.ok(/most significant/.test(code.pennylane.split("\n")[0]));
});

test("toCode maps rotations, controlled phases, cu3 and measurement", () => {
  const e = toQasm(req([
    [{ id: "Rxft", arg: "pi/2" }, "Z^ft"], ["•", { id: "Rxft", arg: "pi/2" }], ["•", "Z^¼"], ["•", { id: "Rzft", arg: 0.3 }],
    ["•", "Y"], ["•", "H"], ["•", "•", "X"], ["Z^-½", "Z^-¼"], ["Measure", "Measure"],
  ]));
  const { qiskit, cirq, pennylane } = toCode(e);
  assert.ok(qiskit.includes("QuantumCircuit(3, 3)"));
  assert.ok(qiskit.includes("qc.rx(pi/2, 0)") && qiskit.includes("qc.cu(pi/2, -pi/2, pi/2, 0, 0, 1)"));
  assert.ok(qiskit.includes("qc.cp(pi/4, 0, 1)") && qiskit.includes("qc.crz(0.3, 0, 1)"));
  assert.ok(qiskit.includes("qc.cy(0, 1)") && qiskit.includes("qc.ch(0, 1)") && qiskit.includes("qc.ccx(0, 1, 2)"));
  assert.ok(qiskit.includes("qc.sdg(0)") && qiskit.includes("qc.tdg(1)") && qiskit.includes("qc.measure(0, 0)"));
  assert.ok(cirq.includes("cirq.rx(pi/2)(q[0])"));
  assert.ok(cirq.includes("cirq.CZPowGate(exponent=1/4)(q[0], q[1])"));
  assert.ok(cirq.includes("cirq.ry(pi/2).controlled()(q[0], q[1])"));
  assert.ok(cirq.includes("cirq.rz(0.3).controlled()(q[0], q[1])"));
  assert.ok(cirq.includes("cirq.Y.controlled()(q[0], q[1])") && cirq.includes("cirq.H.controlled()(q[0], q[1])"));
  assert.ok(cirq.includes("cirq.CCX(q[0], q[1], q[2])") && cirq.includes("(cirq.S**-1)(q[0])") && cirq.includes("(cirq.T**-1)(q[1])"));
  assert.ok(cirq.includes('cirq.measure(q[0], key="c0")'));
  assert.ok(pennylane.includes("qml.CRY(pi/2, wires=[0, 1])"));
  assert.ok(pennylane.includes("qml.ControlledPhaseShift(pi/2, wires=[0, 1])"));
  assert.ok(pennylane.includes("qml.CRZ(0.3, wires=[0, 1])") && pennylane.includes("qml.Toffoli(wires=[0, 1, 2])"));
  assert.ok(pennylane.includes("qml.adjoint(qml.S(wires=0))") && pennylane.includes("qml.adjoint(qml.T(wires=1))"));
  assert.ok(pennylane.includes("return qml.probs(wires=[0, 1])"));
  assert.ok(!pennylane.includes("measure"));
});

test("toCode probs cover all wires when nothing is measured; measure-free ops skip creg", () => {
  const e = toQasm(req([["H", "H", "H"]]), { measurements: false });
  const code = toCode(e);
  assert.ok(code.pennylane.includes("return qml.probs(wires=[0, 1, 2])"));
  assert.ok(code.qiskit.includes("QuantumCircuit(3)\n") && !code.qiskit.includes("measure"));
});

// ---- fixtures ----------------------------------------------------------------------------

test("fixture set is complete", () => {
  const fixtures = buildFixtures();
  assert.ok(fixtures.length >= 12);
  const names = fixtures.map((f) => f.name);
  assert.equal(new Set(names).size, names.length);
  for (const must of ["bell", "x-wire0", "ghz3", "rx", "ry", "rz", "controlled-rx", "swap-control", "qft3", "init-values"]) {
    assert.ok(names.includes(must), `missing fixture ${must}`);
  }
  for (const f of fixtures) {
    assert.deepEqual(Object.keys(f), ["name", "request", "qasm", "probabilities", "code"]);
    assert.equal(f.probabilities.length, 2 ** toQasm(f.request).qubits);
    assert.ok(!f.qasm.includes("measure"), `${f.name}: fixtures stay measure-free`);
    assert.ok(Math.abs(f.probabilities.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  }
  const bell = fixtures.find((f) => f.name === "bell");
  assert.ok(Math.abs(bell.probabilities[0] - 0.5) < 1e-12 && Math.abs(bell.probabilities[3] - 0.5) < 1e-12);
  const x0 = fixtures.find((f) => f.name === "x-wire0");
  assert.deepEqual(x0.probabilities, [0, 1, 0, 0]);
});

test("fixture ops reproduce the fixture amplitudes up to global phase", () => {
  for (const f of buildFixtures()) {
    const exported = toQasm(f.request);
    equalUpToPhase(body(f.request).amplitudes, body(opsToRequest(exported)).amplitudes);
  }
});

test("fixture file equals a fresh in-memory generation", () => {
  const onDisk = fs.readFileSync(FIXTURE_PATH, "utf8");
  assert.deepEqual(JSON.parse(onDisk), buildFixtures());
  assert.equal(onDisk, JSON.stringify(buildFixtures(), null, 2) + "\n");
});
