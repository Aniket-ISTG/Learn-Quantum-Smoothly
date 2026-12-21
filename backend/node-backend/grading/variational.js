/**
 * QAOA and VQE grader maths. Plan: .ccgu/plan/backend.md "Grading".
 * Pure functions over a small statevector (<= 10 qubits, wire 0 = least significant bit of the index).
 * The learner only supplies numbers; everything here is recomputed in node and messages never carry
 * a number, a threshold or learner text.
 *
 * gradeValues(kind, params, check, values) -> { passed, reason, message }, never throws.
 *   kind "expected_cut" | "qaoa": params { n, edges: [[u, v], ...] }, check { threshold } (ratio E[cut] / Cmax),
 *       values [gamma, beta].
 *   kind "energy" | "vqe": params { hamiltonian: [[coef, pauli], ...] }, check { tol } (default 1.6e-3),
 *       values [theta0..theta3].
 *   Not an array, empty, longer than LIMITS.maxValues, non-finite or longer than needed -> build_error;
 *   fewer values than needed -> wrong_value.
 * Hamiltonian: pauli is a string over I/X/Y/Z with the leftmost letter on the highest wire (wire 0 rightmost).
 * Amplitudes: an array of real numbers or [re, im] pairs.
 */
const { LIMITS } = require("../lib/types");

const MAX_QUBITS = 10;
const VQE_TOL = 1.6e-3;
const VQE_PARAMS = 4;
const QAOA_PARAMS = 2;
const GAMMA_MAX = Math.PI;
const BETA_MAX = Math.PI / 2;
const GRID_STEP = 0.01;

const fail = (reason, message) => ({ passed: false, reason, message });
const OK = { passed: true, reason: "ok", message: "Correct." };

// ---------- QAOA ----------

function checkGraph(n, edges) {
  if (!Number.isInteger(n) || n < 1 || n > MAX_QUBITS) throw new Error("invalid graph size");
  if (!Array.isArray(edges)) throw new Error("invalid edges");
  for (const e of edges) {
    if (!Array.isArray(e) || e.length !== 2 || !e.every((v) => Number.isInteger(v) && v >= 0 && v < n) || e[0] === e[1]) {
      throw new Error("invalid edge");
    }
  }
}

/** cut(x) for every basis state x of an n-wire register. */
function cutTable(n, edges) {
  const out = new Array(1 << n).fill(0);
  for (let x = 0; x < out.length; x++) {
    let c = 0;
    for (const [u, v] of edges) if (((x >> u) & 1) !== ((x >> v) & 1)) c++;
    out[x] = c;
  }
  return out;
}

/** Maximum cut by brute force. */
function maxCut(n, edges) {
  checkGraph(n, edges);
  return Math.max(...cutTable(n, edges));
}

/** E[cut] of the p=1 QAOA state: |+>^n, phase e^{-i gamma C(x)}, Rx(2 beta) on every wire. */
function expectedCutFrom(table, n, gamma, beta) {
  const size = 1 << n;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const a = 1 / Math.sqrt(size);
  for (let x = 0; x < size; x++) {
    const ph = -gamma * table[x];
    re[x] = a * Math.cos(ph);
    im[x] = a * Math.sin(ph);
  }
  const c = Math.cos(beta);
  const s = Math.sin(beta);
  for (let w = 0; w < n; w++) {
    const bit = 1 << w;
    for (let x = 0; x < size; x++) {
      if (x & bit) continue;
      const y = x | bit;
      const r0 = re[x], i0 = im[x], r1 = re[y], i1 = im[y];
      // [[c, -i s], [-i s, c]]
      re[x] = c * r0 + s * i1;
      im[x] = c * i0 - s * r1;
      re[y] = c * r1 + s * i0;
      im[y] = c * i1 - s * r0;
    }
  }
  let e = 0;
  for (let x = 0; x < size; x++) e += (re[x] * re[x] + im[x] * im[x]) * table[x];
  return e;
}

function expectedCut(n, edges, gamma, beta) {
  checkGraph(n, edges);
  return expectedCutFrom(cutTable(n, edges), n, gamma, beta);
}

/** Best E[cut] on the grid gamma in [0, pi], beta in [0, pi/2], step 0.01. */
function qaoaReference(n, edges) {
  checkGraph(n, edges);
  const table = cutTable(n, edges);
  const gSteps = Math.floor(GAMMA_MAX / GRID_STEP + 1e-9);
  const bSteps = Math.floor(BETA_MAX / GRID_STEP + 1e-9);
  let best = { best: -Infinity, gamma: 0, beta: 0 };
  for (let i = 0; i <= gSteps; i++) {
    const gamma = Math.round(i * GRID_STEP * 100) / 100;
    for (let j = 0; j <= bSteps; j++) {
      const beta = Math.round(j * GRID_STEP * 100) / 100;
      const e = expectedCutFrom(table, n, gamma, beta);
      if (e > best.best + 1e-12) best = { best: e, gamma, beta };
    }
  }
  return best;
}

// ---------- VQE ----------

function parseHamiltonian(hamiltonian) {
  if (!Array.isArray(hamiltonian) || hamiltonian.length === 0) throw new Error("invalid hamiltonian");
  let n = null;
  return hamiltonian.map((term) => {
    if (!Array.isArray(term) || term.length !== 2) throw new Error("invalid term");
    const [coef, pauli] = term;
    if (typeof coef !== "number" || !Number.isFinite(coef)) throw new Error("invalid coefficient");
    if (typeof pauli !== "string" || !/^[IXYZ]+$/.test(pauli) || pauli.length > MAX_QUBITS) throw new Error("invalid pauli");
    if (n === null) n = pauli.length;
    else if (pauli.length !== n) throw new Error("pauli length mismatch");
    let xmask = 0, zmask = 0, ymask = 0;
    for (let k = 0; k < pauli.length; k++) {
      const bit = 1 << (pauli.length - 1 - k);
      const ch = pauli[k];
      if (ch === "X") xmask |= bit;
      else if (ch === "Z") zmask |= bit;
      else if (ch === "Y") { xmask |= bit; ymask |= bit; }
    }
    return { coef, xmask, zmask, ymask, n: pauli.length };
  });
}

/** Phase of P|x> = phase * |x ^ xmask> as [re, im]. */
function pauliPhase(t, x) {
  let sign = 1;
  for (let w = 0; (1 << w) <= t.zmask; w++) if ((t.zmask >> w) & 1 && (x >> w) & 1) sign = -sign;
  // each Y: |0> -> i|1>, |1> -> -i|0>
  let pow = 0; // power of i
  for (let w = 0; (1 << w) <= t.ymask; w++) {
    if (!((t.ymask >> w) & 1)) continue;
    pow += (x >> w) & 1 ? 3 : 1;
  }
  const k = pow % 4;
  const re = [1, 0, -1, 0][k] * sign;
  const im = [0, 1, 0, -1][k] * sign;
  return [re, im];
}

function toComplex(amplitudes, size) {
  if (!Array.isArray(amplitudes) || amplitudes.length !== size) throw new Error("amplitude length");
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  amplitudes.forEach((a, i) => {
    if (Array.isArray(a)) { re[i] = a[0]; im[i] = a[1] || 0; } else re[i] = a;
    if (!Number.isFinite(re[i]) || !Number.isFinite(im[i])) throw new Error("non-finite amplitude");
  });
  return { re, im };
}

/** <psi| H |psi>, the real part. */
function pauliEnergy(hamiltonian, amplitudes) {
  const terms = parseHamiltonian(hamiltonian);
  const n = terms[0].n;
  const size = 1 << n;
  const { re, im } = toComplex(amplitudes, size);
  let total = 0;
  for (const t of terms) {
    let e = 0;
    for (let x = 0; x < size; x++) {
      const y = x ^ t.xmask;
      const [pr, pi] = pauliPhase(t, x);
      // conj(psi[y]) * phase * psi[x]
      const mr = pr * re[x] - pi * im[x];
      const mi = pr * im[x] + pi * re[x];
      e += re[y] * mr + im[y] * mi;
    }
    total += t.coef * e;
  }
  return total;
}

/** Fixed ansatz: Ry(t0) w0, Ry(t1) w1, CNOT 0 -> 1, Ry(t2) w0, Ry(t3) w1, from |00>. Real amplitudes. */
function ansatzState(theta) {
  if (!Array.isArray(theta) || theta.length !== VQE_PARAMS || !theta.every(Number.isFinite)) throw new Error("invalid theta");
  const s = [1, 0, 0, 0]; // index = b0 + 2 b1
  const ry = (wire, t) => {
    const c = Math.cos(t / 2), sn = Math.sin(t / 2), bit = 1 << wire;
    for (let x = 0; x < 4; x++) {
      if (x & bit) continue;
      const a = s[x], b = s[x | bit];
      s[x] = c * a - sn * b;
      s[x | bit] = sn * a + c * b;
    }
  };
  ry(0, theta[0]);
  ry(1, theta[1]);
  [s[1], s[3]] = [s[3], s[1]]; // CNOT: control wire 0 (bit 1), target wire 1 (bit 2)
  ry(0, theta[2]);
  ry(1, theta[3]);
  return s;
}

/** Eigenvalues of a real symmetric matrix by cyclic Jacobi rotations, ascending. */
function jacobiEigenvalues(matrix) {
  const n = matrix.length;
  const a = matrix.map((row) => Float64Array.from(row));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
    if (off < 1e-26) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
      }
    }
  }
  return Array.from({ length: n }, (_, i) => a[i][i]).sort((x, y) => x - y);
}

/** Lowest eigenvalue of H. Throws when H is not real symmetric. */
function groundEnergy(hamiltonian) {
  const terms = parseHamiltonian(hamiltonian);
  const size = 1 << terms[0].n;
  const m = Array.from({ length: size }, () => new Array(size).fill(0));
  for (const t of terms) {
    for (let x = 0; x < size; x++) {
      const [pr, pi] = pauliPhase(t, x);
      if (Math.abs(pi) > 1e-12) throw new Error("hamiltonian is not real");
      m[x ^ t.xmask][x] += t.coef * pr;
    }
  }
  for (let i = 0; i < size; i++) for (let j = 0; j < i; j++) {
    if (Math.abs(m[i][j] - m[j][i]) > 1e-12) throw new Error("hamiltonian is not symmetric");
  }
  return jacobiEigenvalues(m)[0];
}

const STARTS = [
  [0, 0, 0, 0], [1, 1, 1, 1], [-1, -1, -1, -1], [1, -1, 1, -1], [-1, 1, -1, 1],
  [2, 0.5, -2, 0.5], [0.5, 2, 0.5, -2], [3, 3, 0.3, 0.3], [-3, 0.3, 3, -0.3], [1.5, 2.5, -1.5, -2.5],
  [2.5, -2.5, 1, 1], [-0.7, 0.7, 2.2, -2.2],
];

/**
 * Deterministic multi-start coordinate descent. Each parameter enters E as A + B cos t + C sin t, so every
 * coordinate step is an exact 1-D minimum from three evaluations.
 */
function minimizeAnsatz(hamiltonian) {
  const energy = (th) => pauliEnergy(hamiltonian, ansatzState(th));
  let best = { energy: Infinity, theta: [0, 0, 0, 0] };
  for (const start of STARTS) {
    const th = start.slice();
    let e = energy(th);
    for (let sweep = 0; sweep < 200; sweep++) {
      const before = e;
      for (let k = 0; k < VQE_PARAMS; k++) {
        const t0 = th[k];
        const f = (t) => { th[k] = t; return energy(th); };
        const e0 = f(t0), e1 = f(t0 + Math.PI / 2), e2 = f(t0 + Math.PI);
        const A = (e0 + e2) / 2;
        const B = (e0 - e2) / 2;
        const C = e1 - A;
        const cand = t0 + Math.atan2(-C, -B);
        const ec = f(cand);
        if (ec < e0) e = ec; else { th[k] = t0; e = e0; }
      }
      if (before - e < 1e-14) break;
    }
    if (e < best.energy - 1e-12) best = { energy: e, theta: th.slice() };
  }
  return best;
}

// ---------- grading ----------

function gradeValues(kind, params, check, values) {
  const isCut = kind === "expected_cut" || kind === "qaoa";
  const isEnergy = kind === "energy" || kind === "vqe";
  if (!isCut && !isEnergy) return fail("build_error", "This check is not set up correctly.");
  if (!Array.isArray(values) || values.length === 0 || values.length > LIMITS.maxValues
    || !values.every((v) => typeof v === "number" && Number.isFinite(v))) {
    return fail("build_error", "Return between 1 and 16 finite numbers.");
  }
  const need = isCut ? QAOA_PARAMS : VQE_PARAMS;
  if (values.length < need) return fail("wrong_value", "Too few values returned.");
  if (values.length > need) return fail("build_error", "Too many values returned.");
  try {
    if (isCut) {
      const { n, edges } = params || {};
      const threshold = check && check.threshold;
      if (typeof threshold !== "number" || !Number.isFinite(threshold)) throw new Error("no threshold");
      const ratio = expectedCut(n, edges, values[0], values[1]) / maxCut(n, edges);
      return ratio + 1e-9 >= threshold ? OK : fail("wrong_value", "The expected cut is below the target.");
    }
    const hamiltonian = params && params.hamiltonian;
    const tol = check && typeof check.tol === "number" && check.tol > 0 ? check.tol : VQE_TOL;
    const e = pauliEnergy(hamiltonian, ansatzState(values));
    return e - groundEnergy(hamiltonian) <= tol ? OK : fail("wrong_value", "The energy is not close enough to the ground energy.");
  } catch {
    return fail("build_error", "This check is not set up correctly.");
  }
}

module.exports = {
  maxCut, expectedCut, qaoaReference, pauliEnergy, ansatzState, jacobiEigenvalues, groundEnergy,
  minimizeAnsatz, gradeValues,
};
