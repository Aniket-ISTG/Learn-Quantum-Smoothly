/**
 * Quirk circuit -> OpenQASM 2 (paper qelib1 gate names only).
 * Mapping table and decisions: .ccgu/plan/backend.md, "Circuit export and import".
 * Wire w is Qiskit qubit w (wire 0 = least significant bit).
 */
const { parseRequest } = require("./parse");
const { evaluateFormula } = require("./formula");
const { HttpError, CODES } = require("../lib/http");

const PI = Math.PI;
const RATIONAL_TOL = 1e-12;
const MAX_DENOMINATOR = 1024;

/**
 * Angle text for QASM and generated Python: `pi*p/q` when theta/pi is p/q with q a
 * power of two up to 1024 (within 1e-12), otherwise 15 significant digits.
 * @param {number} theta radians
 */
function angleText(theta) {
  const x = theta / PI;
  for (let q = 1; q <= MAX_DENOMINATOR; q *= 2) {
    const p = Math.round(x * q);
    if (Math.abs(x - p / q) <= RATIONAL_TOL) {
      if (p === 0) return "0";
      const sign = p < 0 ? "-" : "";
      const a = Math.abs(p);
      const num = a === 1 ? "pi" : `${a}*pi`;
      return q === 1 ? `${sign}${num}` : `${sign}${num}/${q}`;
    }
  }
  return decimalText(theta);
}

/** 15 significant digits, trailing zeros trimmed but one digit kept after the point. */
function decimalText(v) {
  const [mant, exp] = v.toPrecision(15).split("e");
  let m = mant.includes(".") ? mant.replace(/0+$/, "") : `${mant}.`;
  if (m.endsWith(".")) m += "0";
  return exp === undefined ? m : `${m}e${exp}`;
}

/** theta/pi as "p/q" (power-of-two q), an integer, or a decimal. Used for Cirq exponents. */
function turnText(theta) {
  const x = theta / PI;
  for (let q = 1; q <= MAX_DENOMINATOR; q *= 2) {
    const p = Math.round(x * q);
    if (Math.abs(x - p / q) <= RATIONAL_TOL) return p === 0 ? "0" : q === 1 ? `${p}` : `${p}/${q}`;
  }
  return decimalText(x);
}

const argOf = (entry) => (entry !== null && typeof entry === "object" ? entry.arg : undefined);
const valueOf = (entry) => {
  const arg = argOf(entry);
  return arg === undefined || arg === null ? 0 : evaluateFormula(arg);
};

// Fixed phase gates: [uncontrolled name, angle for cu1]
const PHASE = {
  "Z^½": ["s", PI / 2],
  "Z^-½": ["sdg", -PI / 2],
  "Z^¼": ["t", PI / 4],
  "Z^-¼": ["tdg", -PI / 4],
};
const PAULI = { H: "h", X: "x", Y: "y", Z: "z" };
const CONTROLLED_PAULI = { H: "ch", X: "cx", Y: "cy", Z: "cz" };
// Gates equal to e^{i alpha} R(theta): [axis rotation name, theta, alpha]
const ROOTS = {
  "X^½": ["rx", PI / 2, PI / 4],
  "X^-½": ["rx", -PI / 2, -PI / 4],
  "Y^½": ["ry", PI / 2, PI / 4],
  "Y^-½": ["ry", -PI / 2, -PI / 4],
};

/**
 * @param {unknown} payload {circuit, qubits?}
 * @param {{measurements?: boolean}} [options]
 * @returns {{qubits: number, qasm: string, ops: {name: string, qubits: number[], params: number[]}[], measuredWires: number[], warnings: string[]}}
 */
function toQasm(payload, { measurements = true } = {}) {
  const normalized = parseRequest(payload); // CircuitError passes through
  const cols = payload.circuit.cols;
  const n = normalized.qubits;
  const ops = [];
  const warnings = [];
  const warned = new Set();
  const measured = new Set();
  const emit = (name, qubits, params = []) => ops.push({ name, qubits, params });

  const warnPhase = (id) => {
    if (warned.has(id)) return;
    warned.add(id);
    warnings.push(
      `${id} is exported without its global phase; this does not change measurement results, but a controlled use of the same gate would.`,
    );
  };

  normalized.init.forEach((v, w) => {
    if (v === 1) emit("x", [w]);
    else if (v === "+") emit("h", [w]);
    else if (v === "-") { emit("x", [w]); emit("h", [w]); }
    else if (v === "i") { emit("h", [w]); emit("s", [w]); }
    else if (v === "-i") { emit("h", [w]); emit("sdg", [w]); }
  });

  function emitQft(top, height, inverse) {
    const seq = [];
    for (let j = height - 1; j >= 0; j--) {
      seq.push({ name: "h", qubits: [top + j], params: [] });
      for (let k = j - 1; k >= 0; k--) {
        seq.push({ name: "cu1", qubits: [top + j, top + k], params: [PI / 2 ** (j - k)] });
      }
    }
    for (let i = 0; i < Math.floor(height / 2); i++) {
      const a = top + i;
      const b = top + height - 1 - i;
      seq.push({ name: "cx", qubits: [a, b], params: [] });
      seq.push({ name: "cx", qubits: [b, a], params: [] });
      seq.push({ name: "cx", qubits: [a, b], params: [] });
    }
    if (inverse) {
      seq.reverse();
      for (const o of seq) o.params = o.params.map((p) => -p);
    }
    ops.push(...seq);
  }

  function emitOp(op, controls, colIndex) {
    const { gate, wire } = op;
    const id = gate.id;
    const k = controls.length;
    const entry = cols[colIndex][wire];
    const unsupported = (why) =>
      new HttpError(CODES.UNSUPPORTED_GATE, `${id} ${why} cannot be exported to OpenQASM 2.`, { col: colIndex, wire });

    if (gate.kind === "qft" || gate.kind === "qft_inv") {
      if (k > 0) throw unsupported("with controls");
      emitQft(wire, gate.height, gate.kind === "qft_inv");
      return;
    }
    if (gate.kind === "swap") {
      const a = wire;
      const b = op.partner;
      if (k === 0) {
        emit("cx", [a, b]); emit("cx", [b, a]); emit("cx", [a, b]);
      } else if (k === 1) {
        emit("cx", [b, a]); emit("ccx", [controls[0], a, b]); emit("cx", [b, a]);
      } else {
        throw unsupported("with two or more controls");
      }
      return;
    }
    if (gate.kind !== "matrix") throw unsupported("");
    if (k > 2) throw unsupported("with three or more controls");

    const c = controls;
    const t = wire;
    if (Object.hasOwn(PAULI, id)) {
      if (k === 0) emit(PAULI[id], [t]);
      else if (k === 1) emit(CONTROLLED_PAULI[id], [c[0], t]);
      else if (id === "X") emit("ccx", [c[0], c[1], t]);
      else if (id === "Z") { emit("h", [t]); emit("ccx", [c[0], c[1], t]); emit("h", [t]); }
      else throw unsupported("with two controls");
      return;
    }
    if (k === 2) throw unsupported("with two controls");

    if (Object.hasOwn(PHASE, id)) {
      const [name, lam] = PHASE[id];
      if (k === 0) emit(name, [t]);
      else emit("cu1", [c[0], t], [lam]);
    } else if (id === "Z^ft") {
      const lam = PI * valueOf(entry);
      if (k === 0) emit("u1", [t], [lam]);
      else emit("cu1", [c[0], t], [lam]);
    } else if (id === "Rxft" || id === "Ryft") {
      const th = valueOf(entry);
      const name = id === "Rxft" ? "rx" : "ry";
      if (k === 0) emit(name, [t], [th]);
      else emit("cu3", [c[0], t], id === "Rxft" ? [th, -PI / 2, PI / 2] : [th, 0, 0]);
    } else if (id === "Rzft") {
      const th = valueOf(entry);
      if (k === 0) emit("rz", [t], [th]);
      else emit("crz", [c[0], t], [th]);
    } else if (Object.hasOwn(ROOTS, id) || id === "X^ft" || id === "Y^ft") {
      let name, th, alpha;
      if (Object.hasOwn(ROOTS, id)) [name, th, alpha] = ROOTS[id];
      else {
        const f = valueOf(entry);
        name = id === "X^ft" ? "rx" : "ry";
        th = PI * f;
        alpha = (PI * f) / 2;
      }
      if (k === 0) {
        emit(name, [t], [th]);
        warnPhase(id);
      } else {
        emit("u1", [c[0]], [alpha]);
        emit("cu3", [c[0], t], name === "rx" ? [th, -PI / 2, PI / 2] : [th, 0, 0]);
      }
    } else {
      throw unsupported("");
    }
  }

  for (const column of normalized.columns) {
    const colIndex = column.index;
    if (column.inputA && !column.ops.some((o) => o.gate.kind === "add_a" || o.gate.kind === "sub_a")) {
      throw new HttpError(CODES.UNSUPPORTED_GATE, "inputA cannot be exported to OpenQASM 2.", {
        col: colIndex,
        wire: column.inputA.wire,
      });
    }
    const sorted = [...column.ops].sort((a, b) => a.wire - b.wire);
    if (sorted.length) {
      const controls = [...column.controls].sort((a, b) => a.wire - b.wire);
      const anti = controls.filter((x) => x.value === 0).map((x) => x.wire);
      const wires = controls.map((x) => x.wire);
      for (const w of anti) emit("x", [w]);
      for (const op of sorted) emitOp(op, wires, colIndex);
      for (const w of anti) emit("x", [w]);
    }
    for (const wire of column.measures) {
      if (measured.has(wire)) continue;
      measured.add(wire);
      if (measurements) emit("measure", [wire]);
    }
  }

  const measuredWires = [...measured].sort((a, b) => a - b);
  const hasMeasure = ops.some((o) => o.name === "measure");
  const out = ["OPENQASM 2.0;", 'include "qelib1.inc";', `qreg q[${n}];`];
  if (hasMeasure) out.push(`creg c[${n}];`);
  for (const o of ops) {
    if (o.name === "measure") {
      out.push(`measure q[${o.qubits[0]}] -> c[${o.qubits[0]}];`);
      continue;
    }
    const args = o.params.length ? `(${o.params.map(angleText).join(",")})` : "";
    out.push(`${o.name}${args} ${o.qubits.map((q) => `q[${q}]`).join(",")};`);
  }
  return { qubits: n, qasm: out.join("\n") + "\n", ops, measuredWires, warnings };
}

module.exports = { toQasm, angleText, turnText };
