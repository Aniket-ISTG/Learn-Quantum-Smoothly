/**
 * Runs a NormalizedCircuit on the statevector engine and builds a SimulateResponse.
 * Semantics: .ccgu/plan/backend.md, section "API" (order inside a column, controls,
 * deferred measurement, measured-wire rules live in parse.js).
 */
const { EPS } = require("./types");
const sv = require("./statevector");

const PURE_TOLERANCE = 1e-9;

/** Snap tiny numbers (and -0) to 0. */
const snap = (v) => (Math.abs(v) < EPS ? 0 : v);
const snapBloch = (b) => ({ x: snap(b.x), y: snap(b.y), z: snap(b.z) });
const snapComplex = (c) => [snap(c[0]), snap(c[1])];

function controlMasks(controls) {
  let mask = 0;
  let val = 0;
  for (const c of controls) {
    mask |= 1 << c.wire;
    if (c.value === 1) val |= 1 << c.wire;
  }
  return { mask, val };
}

function applyOp(state, column, op, mask, val) {
  const { gate, wire } = op;
  const h = gate.height;
  switch (gate.kind) {
    case "matrix":
      sv.applyMatrix(state, wire, gate.matrix, mask, val);
      break;
    case "swap":
      sv.applySwap(state, wire, op.partner, mask, val);
      break;
    case "qft":
      sv.applyQft(state, wire, h, false, mask, val);
      break;
    case "qft_inv":
      sv.applyQft(state, wire, h, true, mask, val);
      break;
    case "inc":
      sv.applyPermutation(state, wire, h, (x) => (x + 1) & ((1 << h) - 1), mask, val);
      break;
    case "dec":
      sv.applyPermutation(state, wire, h, (x) => (x - 1) & ((1 << h) - 1), mask, val);
      break;
    case "add_a":
    case "sub_a": {
      const input = column.inputA;
      if (!input) break; // parse.js guarantees it; nothing sensible to add otherwise
      const sign = gate.kind === "add_a" ? 1 : -1;
      const targetMask = (1 << h) - 1;
      const inputMask = (1 << input.height) - 1;
      sv.applyPermutation(
        state,
        wire,
        h,
        (x, index) => (x + sign * ((index >> input.wire) & inputMask)) & targetMask,
        mask,
        val,
      );
      break;
    }
    default:
      break; // spacer and other no-ops
  }
}


/** Layout of a display span: wire mask, local->full index bits, measured local bits, env indices. */
function spanLayout(state, wires, measuredMask) {
  const D = 1 << wires.length;
  let wireMask = 0;
  for (const w of wires) wireMask |= 1 << w;
  const place = new Int32Array(D);
  let localMeasured = 0;
  for (let l = 0; l < D; l++) {
    let v = 0;
    for (let j = 0; j < wires.length; j++) if (l & (1 << j)) v |= 1 << wires[j];
    place[l] = v;
  }
  for (let j = 0; j < wires.length; j++) if (measuredMask & (1 << wires[j])) localMeasured |= 1 << j;
  const rest = [];
  for (let r = 0; r < state.re.length; r++) if (!(r & wireMask)) rest.push(r);
  return { D, place, localMeasured, rest: Int32Array.from(rest) };
}

/** Diagonal of the reduced density matrix in O(2^n); measured dephasing does not touch it. */
function marginal(state, layout) {
  const { D, place, rest } = layout;
  const out = new Array(D);
  for (let l = 0; l < D; l++) {
    let p = 0;
    const off = place[l];
    for (let r = 0; r < rest.length; r++) {
      const i = rest[r] | off;
      p += state.re[i] * state.re[i] + state.im[i] * state.im[i];
    }
    out[l] = p;
  }
  return out;
}

/**
 * Tr(rho^2) of the (measurement-dephased) reduced density matrix, using the Gram
 * matrix on the smaller of the system and environment sides, in typed arrays.
 */
function purityOf(state, layout) {
  const { D, place, localMeasured, rest } = layout;
  const { re, im } = state;
  const E = rest.length;
  let total = 0;
  for (let m = 0; m < D; m++) {
    if (m & ~localMeasured) continue;
    const free = [];
    for (let l = 0; l < D; l++) if ((l & localMeasured) === m) free.push(l);
    const F = free.length;
    const bySystem = F <= E;
    const N = bySystem ? F : E;
    const L = bySystem ? E : F; // summed dimension
    const at = (row, k) => {
      // amplitude of vector `row` at summed position k
      return bySystem ? rest[k] | place[free[row]] : rest[row] | place[free[k]];
    };
    for (let a = 0; a < N; a++) {
      for (let b = 0; b < N; b++) {
        let gr = 0;
        let gi = 0;
        for (let k = 0; k < L; k++) {
          const ia = at(a, k);
          const ib = at(b, k);
          gr += re[ia] * re[ib] + im[ia] * im[ib];
          gi += im[ia] * re[ib] - re[ia] * im[ib];
        }
        total += gr * gr + gi * gi;
      }
    }
  }
  return total;
}

/** Column k of the reduced density matrix (dephased), for the pure-state amplitudes. */
function densityColumn(state, layout, k) {
  const { D, place, localMeasured, rest } = layout;
  const { re, im } = state;
  const col = new Array(D);
  for (let a = 0; a < D; a++) {
    let cr = 0;
    let ci = 0;
    if (!((a ^ k) & localMeasured)) {
      const pa = place[a];
      const pk = place[k];
      for (let r = 0; r < rest.length; r++) {
        const ia = rest[r] | pa;
        const ik = rest[r] | pk;
        cr += re[ia] * re[ik] + im[ia] * im[ik];
        ci += im[ia] * re[ik] - re[ia] * im[ik];
      }
    }
    col[a] = [cr, ci];
  }
  return col;
}

/**
 * Display for one column entry, read from the state entering the column and
 * conditioned on the column's controls.
 */
function buildDisplay(state, column, entry, mask, val, measuredMask) {
  const span = entry.gate.height;
  const kind = entry.gate.kind; // bloch | chance | amps | density
  const out = { col: column.index, wire: entry.wire, span, kind, conditionProbability: 1 };

  let source = state;
  if (mask !== 0) {
    const { state: projected, norm2 } = sv.project(state, mask, val);
    out.conditionProbability = snap(norm2);
    source = projected;
  }

  if (source === null) {
    if (kind === "bloch") out.bloch = null;
    else if (kind === "chance") out.probabilities = null;
    else if (kind === "amps") {
      out.probabilities = null;
      out.pure = null;
      out.amplitudes = null;
    } else if (kind === "density") out.density = null;
    return out;
  }

  const wires = Array.from({ length: span }, (_, j) => entry.wire + j);
  if (kind === "chance" || kind === "amps") {
    const layout = spanLayout(source, wires, measuredMask);
    const diag = marginal(source, layout);
    out.probabilities = diag.map(snap);
    if (kind === "amps") {
      const pure = purityOf(source, layout) > 1 - PURE_TOLERANCE;
      out.pure = pure;
      if (pure) {
        let k = 0;
        for (let a = 1; a < diag.length; a++) if (diag[a] > diag[k]) k = a;
        const norm = Math.sqrt(diag[k]);
        out.amplitudes = densityColumn(source, layout, k).map((c) => snapComplex([c[0] / norm, c[1] / norm]));
      } else {
        out.amplitudes = null;
      }
    }
    return out;
  }

  const rho = sv.reducedDensity(source, wires, measuredMask);
  if (kind === "bloch") {
    out.bloch = snapBloch(sv.blochFromDensity(rho));
  } else if (kind === "density") {
    out.density = rho.map((row) => row.map(snapComplex));
  }
  return out;
}

/**
 * @param {import("./types").NormalizedCircuit} circuit
 * @returns {import("./types").SimulateResponse}
 */
function simulate(circuit) {
  const n = circuit.qubits;
  const state = sv.createState(n, circuit.init);
  let measuredMask = 0;
  const displays = [];
  const measurements = [];

  for (const column of circuit.columns) {
    const { mask, val } = controlMasks(column.controls);

    // 1. Displays read the state entering the column.
    const entries = [...column.displays].sort((a, b) => a.wire - b.wire);
    for (const entry of entries) {
      displays.push(buildDisplay(state, column, entry, mask, val, measuredMask));
    }

    // 2. Ops, top to bottom, gated by the column's controls.
    const ops = [...column.ops].sort((a, b) => a.wire - b.wire);
    for (const op of ops) applyOp(state, column, op, mask, val);

    // 3. Measures are recorded; the state vector is untouched (deferred measurement).
    for (const wire of column.measures) {
      const bit = 1 << wire;
      if (measuredMask & bit) continue;
      let p1 = 0;
      for (let i = 0; i < state.re.length; i++) {
        if (i & bit) p1 += state.re[i] * state.re[i] + state.im[i] * state.im[i];
      }
      measurements.push({ col: column.index, wire, p1: snap(p1) });
      measuredMask |= bit;
    }
  }

  const probs = sv.probabilities(state);
  const measuredWires = [];
  for (let w = 0; w < n; w++) if (measuredMask & (1 << w)) measuredWires.push(w);

  // Marginal over the measured wires; key = their bits, highest wire leftmost.
  const measurementDistribution = {};
  if (measuredWires.length > 0) {
    const sums = new Float64Array(1 << measuredWires.length);
    for (let i = 0; i < probs.length; i++) {
      let key = 0;
      for (let j = 0; j < measuredWires.length; j++) {
        if (i & (1 << measuredWires[j])) key |= 1 << j;
      }
      sums[key] += probs[i];
    }
    for (let key = 0; key < sums.length; key++) {
      if (sums[key] > EPS) {
        measurementDistribution[key.toString(2).padStart(measuredWires.length, "0")] = sums[key];
      }
    }
  }

  const bloch = [];
  for (let w = 0; w < n; w++) {
    bloch.push(snapBloch(sv.blochFromDensity(sv.reducedDensity(state, [w], measuredMask))));
  }

  return {
    qubits: n,
    probabilities: Array.from(probs, snap),
    amplitudes: Array.from(state.re, (re, i) => snapComplex([re, state.im[i]])),
    bloch,
    displays,
    measurements,
    measuredWires,
    measurementDistribution,
  };
}

module.exports = { simulate };
