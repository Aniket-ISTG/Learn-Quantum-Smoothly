/**
 * Challenge checks. Plan: .ccgu/plan/backend.md "Grading".
 * runCheck(challenge, params, circuit) -> {passed, reason, message}. Sync, never throws on bad circuits.
 * Grades from |0...0|: any `init` on the submitted circuit is zeroed (its length still sets the qubit count).
 * Messages never contain the expected answer.
 */
const { simulateCircuit } = require("../circuit");
const { resolveGate } = require("../circuit/gates");

const FIDELITY_TOL = 1e-6;
const UNITARY_TOL = 1e-6;
const DEFAULT_TVD = 1e-6;
const DEFAULT_MIN_PROBABILITY = 0.99;
const MAX_UNITARY_QUBITS = 6;
const NOT_GATES = new Set(["control", "anti_control", "bloch", "chance", "amps", "density", "spacer", "measure"]);

const fail = (reason, message) => ({ passed: false, reason, message });
const OK = { passed: true, reason: "ok", message: "Correct." };

const entryId = (e) => (e && typeof e === "object" ? e.id : e);
const isEmpty = (e) => e === 1 || e === null || e === undefined;

/** Entries of a raw circuit, skipping empty cells. */
function entries(circuit) {
  const out = [];
  for (const col of circuit.cols || []) {
    if (!Array.isArray(col)) continue;
    for (const e of col) if (!isEmpty(e)) out.push(e);
  }
  return out;
}

function isForbidden(id, forbidden) {
  return forbidden.some((f) => (f.endsWith("*") ? String(id).startsWith(f.slice(0, -1)) : id === f));
}

/** Number of entries that are real gates (not controls, displays, spacers or Measure). */
function countGates(circuit) {
  let n = 0;
  for (const e of entries(circuit)) if (!NOT_GATES.has(resolveGate(e).kind)) n++;
  return n;
}

const zeroInit = (circuit) => ({ ...circuit, init: (circuit.init || []).map(() => 0) });

function simulate(circuit) {
  const { status, body } = simulateCircuit({ circuit });
  return status === 200 ? body : null;
}

function marginal(probabilities, wires) {
  const out = new Array(1 << wires.length).fill(0);
  probabilities.forEach((p, idx) => {
    let m = 0;
    wires.forEach((w, j) => { if ((idx >> w) & 1) m |= 1 << j; });
    out[m] += p;
  });
  return out;
}

/** Sum conj(ref)*sub as [re, im]. */
function overlap(ref, sub) {
  let re = 0;
  let im = 0;
  for (let i = 0; i < ref.length; i++) {
    const [a, b] = ref[i];
    const [c, d] = sub[i];
    re += a * c + b * d;
    im += a * d - b * c;
  }
  return [re, im];
}

function checkState(ref, sub) {
  const [re, im] = overlap(ref.amplitudes, sub.amplitudes);
  const fidelity = re * re + im * im;
  return fidelity >= 1 - FIDELITY_TOL ? OK : fail("wrong_state", "The final state does not match the target state.");
}

function checkUnitary(refCircuit, subCircuit, n) {
  if (n > MAX_UNITARY_QUBITS) return fail("invalid_circuit", `Unitary checks support at most ${MAX_UNITARY_QUBITS} qubits.`);
  const refCols = [];
  const subCols = [];
  for (let k = 0; k < 1 << n; k++) {
    const init = Array.from({ length: n }, (_, w) => ((k >> w) & 1 ? 1 : 0));
    const r = simulate({ ...refCircuit, init });
    const s = simulate({ ...subCircuit, init });
    if (!r || !s) return fail("invalid_circuit", "The circuit could not be simulated.");
    refCols.push(r.amplitudes);
    subCols.push(s.amplitudes);
  }
  const [re, im] = overlap(refCols.flat(), subCols.flat());
  const norm = Math.hypot(re, im);
  const phase = norm > 0 ? [re / norm, im / norm] : [1, 0]; // e^{i phi}
  let maxDiff = 0;
  for (let k = 0; k < refCols.length; k++) {
    for (let i = 0; i < refCols[k].length; i++) {
      const [a, b] = refCols[k][i];
      const pr = a * phase[0] - b * phase[1];
      const pi = a * phase[1] + b * phase[0];
      const [c, d] = subCols[k][i];
      maxDiff = Math.max(maxDiff, Math.hypot(c - pr, d - pi));
    }
  }
  return maxDiff <= UNITARY_TOL ? OK : fail("wrong_unitary", "The circuit does not implement the target operation.");
}

function checkDistribution(ref, sub, wires, tol) {
  const p = marginal(ref.probabilities, wires);
  const q = marginal(sub.probabilities, wires);
  let tvd = 0;
  for (let i = 0; i < p.length; i++) tvd += Math.abs(p[i] - q[i]);
  tvd /= 2;
  return tvd <= tol ? OK : fail("wrong_distribution", "The measurement distribution does not match the target.");
}

function checkOutcome(sub, wires, bits, minProbability) {
  // bits: wires[0] is the rightmost character
  let want = 0;
  wires.forEach((w, j) => { if (bits[bits.length - 1 - j] === "1") want |= 1 << w; });
  let mask = 0;
  for (const w of wires) mask |= 1 << w;
  let p = 0;
  sub.probabilities.forEach((pr, idx) => { if ((idx & mask) === want) p += pr; });
  return p >= minProbability ? OK : fail("wrong_outcome", "The expected outcome does not appear with enough probability.");
}

/**
 * @param {object} challenge entry of CHALLENGES
 * @param {object} params case params
 * @param {{cols: any[][], init?: any[]}} circuit
 */
function runCheck(challenge, params, circuit) {
  if (!circuit || typeof circuit !== "object" || !Array.isArray(circuit.cols)) {
    return fail("invalid_circuit", "The circuit is not valid.");
  }
  const sub = zeroInit(circuit);
  const result = simulateCircuit({ circuit: sub });
  if (result.status !== 200) return fail("invalid_circuit", result.body.error || "The circuit is not valid.");
  const sim = result.body;

  const declared = challenge.qubits(params);
  if (sim.qubits !== declared) {
    return fail("wrong_qubit_count", `This challenge needs exactly ${declared} qubit(s); the circuit has ${sim.qubits}.`);
  }
  const forbidden = challenge.forbiddenGates || [];
  for (const e of entries(circuit)) {
    const id = entryId(e);
    if (isForbidden(id, forbidden)) return fail("forbidden_gate", `The gate "${id}" is not allowed in this challenge.`);
  }
  if (challenge.maxGates != null && countGates(circuit) > challenge.maxGates) {
    return fail("too_many_gates", `Use at most ${challenge.maxGates} gates.`);
  }
  const type = challenge.checkType;
  if ((type === "state" || type === "unitary") && sim.measuredWires.length > 0) {
    return fail("has_measurement", "Remove the Measure gates; this check needs the full quantum state.");
  }

  const cfg = challenge.check(params) || {};
  const refCircuit = () => (cfg.reference || challenge.solution)(params);
  switch (type) {
    case "state": {
      const ref = simulate(refCircuit());
      return ref ? checkState(ref, sim) : fail("invalid_circuit", "Reference could not be simulated.");
    }
    case "unitary":
      return checkUnitary(refCircuit(), sub, declared);
    case "distribution": {
      const ref = simulate(refCircuit());
      if (!ref) return fail("invalid_circuit", "Reference could not be simulated.");
      const wires = cfg.wires || Array.from({ length: declared }, (_, i) => i);
      return checkDistribution(ref, sim, wires, cfg.tol ?? DEFAULT_TVD);
    }
    case "outcome":
      return checkOutcome(sim, cfg.wires, challenge.expected(params), cfg.minProbability ?? DEFAULT_MIN_PROBABILITY);
    default:
      return fail("invalid_circuit", "Unknown check type.");
  }
}

module.exports = { runCheck, countGates, isForbidden };
