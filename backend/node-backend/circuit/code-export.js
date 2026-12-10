/**
 * Export op list -> Qiskit, Cirq and PennyLane source text.
 * Mapping: .ccgu/plan/backend.md, "Circuit export and import".
 */
const { angleText, turnText } = require("./qasm-export");

const A = angleText;

function qiskit(e) {
  const hasMeasure = e.ops.some((o) => o.name === "measure");
  const out = [
    "# Bit order: qubit k is circuit wire k; wire 0 is the least significant bit of the state index.",
    "from math import pi",
    "from qiskit import QuantumCircuit",
    "",
    hasMeasure ? `qc = QuantumCircuit(${e.qubits}, ${e.qubits})` : `qc = QuantumCircuit(${e.qubits})`,
  ];
  for (const { name, qubits: q, params: p } of e.ops) {
    switch (name) {
      case "u1": out.push(`qc.p(${A(p[0])}, ${q[0]})`); break;
      case "cu1": out.push(`qc.cp(${A(p[0])}, ${q[0]}, ${q[1]})`); break;
      case "cu3": out.push(`qc.cu(${A(p[0])}, ${A(p[1])}, ${A(p[2])}, 0, ${q[0]}, ${q[1]})`); break;
      case "measure": out.push(`qc.measure(${q[0]}, ${q[0]})`); break;
      default: out.push(`qc.${name}(${[...p.map(A), ...q].join(", ")})`);
    }
  }
  return out.join("\n") + "\n";
}

function cirq(e) {
  const out = [
    "# Bit order: wire 0 is the most significant bit of Cirq's state vector index (LineQubit order).",
    "import cirq",
    "from math import pi",
    "",
    `q = cirq.LineQubit.range(${e.qubits})`,
    "circuit = cirq.Circuit([",
  ];
  const add = (s) => out.push(`    ${s},`);
  const Q = (i) => `q[${i}]`;
  for (const { name, qubits: x, params: p } of e.ops) {
    switch (name) {
      case "h": add(`cirq.H(${Q(x[0])})`); break;
      case "x": add(`cirq.X(${Q(x[0])})`); break;
      case "y": add(`cirq.Y(${Q(x[0])})`); break;
      case "z": add(`cirq.Z(${Q(x[0])})`); break;
      case "s": add(`cirq.S(${Q(x[0])})`); break;
      case "sdg": add(`(cirq.S**-1)(${Q(x[0])})`); break;
      case "t": add(`cirq.T(${Q(x[0])})`); break;
      case "tdg": add(`(cirq.T**-1)(${Q(x[0])})`); break;
      case "rx": case "ry": case "rz": add(`cirq.${name}(${A(p[0])})(${Q(x[0])})`); break;
      case "u1": add(`cirq.ZPowGate(exponent=${turnText(p[0])})(${Q(x[0])})`); break;
      case "cx": add(`cirq.CNOT(${Q(x[0])}, ${Q(x[1])})`); break;
      case "cz": add(`cirq.CZ(${Q(x[0])}, ${Q(x[1])})`); break;
      case "cy": add(`cirq.Y.controlled()(${Q(x[0])}, ${Q(x[1])})`); break;
      case "ch": add(`cirq.H.controlled()(${Q(x[0])}, ${Q(x[1])})`); break;
      case "ccx": add(`cirq.CCX(${Q(x[0])}, ${Q(x[1])}, ${Q(x[2])})`); break;
      case "crz": add(`cirq.rz(${A(p[0])}).controlled()(${Q(x[0])}, ${Q(x[1])})`); break;
      case "cu1": add(`cirq.CZPowGate(exponent=${turnText(p[0])})(${Q(x[0])}, ${Q(x[1])})`); break;
      case "cu3":
        add(`cirq.CZPowGate(exponent=${turnText(p[2])})(${Q(x[0])}, ${Q(x[1])})`);
        add(`cirq.ry(${A(p[0])}).controlled()(${Q(x[0])}, ${Q(x[1])})`);
        add(`cirq.CZPowGate(exponent=${turnText(p[1])})(${Q(x[0])}, ${Q(x[1])})`);
        break;
      case "measure": add(`cirq.measure(${Q(x[0])}, key="c${x[0]}")`); break;
      default: throw new Error(`code-export: unknown op ${name}`);
    }
  }
  out.push("])");
  return out.join("\n") + "\n";
}

function pennylane(e) {
  const out = [
    "# Bit order: wire 0 is the most significant bit of the probs vector (first wire listed = leftmost bit).",
    "import pennylane as qml",
    "from math import pi",
    "",
    `dev = qml.device("default.qubit", wires=${e.qubits})`,
    "",
    "@qml.qnode(dev)",
    "def circuit():",
  ];
  const add = (s) => out.push(`    ${s}`);
  const W = (x) => `wires=[${x.join(", ")}]`;
  for (const { name, qubits: x, params: p } of e.ops) {
    switch (name) {
      case "h": add(`qml.Hadamard(wires=${x[0]})`); break;
      case "x": add(`qml.PauliX(wires=${x[0]})`); break;
      case "y": add(`qml.PauliY(wires=${x[0]})`); break;
      case "z": add(`qml.PauliZ(wires=${x[0]})`); break;
      case "s": add(`qml.S(wires=${x[0]})`); break;
      case "sdg": add(`qml.adjoint(qml.S(wires=${x[0]}))`); break;
      case "t": add(`qml.T(wires=${x[0]})`); break;
      case "tdg": add(`qml.adjoint(qml.T(wires=${x[0]}))`); break;
      case "rx": add(`qml.RX(${A(p[0])}, wires=${x[0]})`); break;
      case "ry": add(`qml.RY(${A(p[0])}, wires=${x[0]})`); break;
      case "rz": add(`qml.RZ(${A(p[0])}, wires=${x[0]})`); break;
      case "u1": add(`qml.PhaseShift(${A(p[0])}, wires=${x[0]})`); break;
      case "cx": add(`qml.CNOT(${W(x)})`); break;
      case "cz": add(`qml.CZ(${W(x)})`); break;
      case "cy": add(`qml.CY(${W(x)})`); break;
      case "ch": add(`qml.CH(${W(x)})`); break;
      case "ccx": add(`qml.Toffoli(${W(x)})`); break;
      case "crz": add(`qml.CRZ(${A(p[0])}, ${W(x)})`); break;
      case "cu1": add(`qml.ControlledPhaseShift(${A(p[0])}, ${W(x)})`); break;
      case "cu3":
        add(`qml.ControlledPhaseShift(${A(p[2])}, ${W(x)})`);
        add(`qml.CRY(${A(p[0])}, ${W(x)})`);
        add(`qml.ControlledPhaseShift(${A(p[1])}, ${W(x)})`);
        break;
      case "measure": break; // measured wires are returned through qml.probs below
      default: throw new Error(`code-export: unknown op ${name}`);
    }
  }
  const wires = e.measuredWires.length ? e.measuredWires : Array.from({ length: e.qubits }, (_, i) => i);
  add(`return qml.probs(wires=[${wires.join(", ")}])`);
  return out.join("\n") + "\n";
}

/**
 * @param {{qubits: number, ops: {name: string, qubits: number[], params: number[]}[], measuredWires: number[]}} exported result of toQasm
 * @returns {{qiskit: string, cirq: string, pennylane: string}}
 */
function toCode(exported) {
  return { qiskit: qiskit(exported), cirq: cirq(exported), pennylane: pennylane(exported) };
}

module.exports = { toCode };
