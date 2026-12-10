const { EPS } = require("./types");

const S = Math.SQRT1_2;
// Single-qubit init vectors as [re0, im0, re1, im1].
const INIT_VECTORS = new Map([
  [0, [1, 0, 0, 0]],
  [1, [0, 0, 1, 0]],
  ["+", [S, 0, S, 0]],
  ["-", [S, 0, -S, 0]],
  ["i", [S, 0, 0, S]],
  ["-i", [S, 0, 0, -S]],
]);

function createState(n, init) {
  const size = 1 << n;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  re[0] = 1;
  let len = 1; // product built wire by wire; wire w occupies bit w
  for (let w = 0; w < n; w++) {
    const v = INIT_VECTORS.get(init && init[w] !== undefined ? init[w] : 0) || INIT_VECTORS.get(0);
    for (let i = len - 1; i >= 0; i--) {
      const r = re[i], m = im[i];
      re[i] = r * v[0] - m * v[1];
      im[i] = r * v[1] + m * v[0];
      re[i + len] = r * v[2] - m * v[3];
      im[i + len] = r * v[3] + m * v[2];
    }
    len <<= 1;
  }
  return { n, re, im };
}

function applyMatrix(state, wire, m, ctrlMask, ctrlVal) {
  const { re, im } = state;
  const bit = 1 << wire;
  const [[a, b], [c, d], [e, f], [g, h]] = m;
  for (let i = 0; i < re.length; i++) {
    if (i & bit) continue;
    if ((i & ctrlMask) !== ctrlVal) continue;
    const j = i | bit;
    const xr = re[i], xi = im[i], yr = re[j], yi = im[j];
    re[i] = a * xr - b * xi + c * yr - d * yi;
    im[i] = a * xi + b * xr + c * yi + d * yr;
    re[j] = e * xr - f * xi + g * yr - h * yi;
    im[j] = e * xi + f * xr + g * yi + h * yr;
  }
}

function applySwap(state, a, b, ctrlMask, ctrlVal) {
  if (a === b) return;
  const { re, im } = state;
  const ba = 1 << a, bb = 1 << b;
  for (let i = 0; i < re.length; i++) {
    if ((i & ba) && !(i & bb) && (i & ctrlMask) === ctrlVal) {
      const j = (i ^ ba) | bb;
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
}

function applyPermutation(state, top, height, fn, ctrlMask, ctrlVal) {
  const { re, im } = state;
  const span = (1 << height) - 1;
  const clear = ~(span << top);
  const outRe = Float64Array.from(re);
  const outIm = Float64Array.from(im);
  for (let i = 0; i < re.length; i++) {
    if ((i & ctrlMask) !== ctrlVal) continue;
    const j = (i & clear) | (fn((i >> top) & span, i) << top);
    outRe[j] = re[i];
    outIm[j] = im[i];
  }
  re.set(outRe);
  im.set(outIm);
}

function applyQft(state, top, height, inverse, ctrlMask, ctrlVal) {
  const { re, im } = state;
  const N = 1 << height;
  const span = N - 1;
  const clear = ~(span << top);
  const norm = 1 / Math.sqrt(N);
  const sign = inverse ? -1 : 1;
  const cos = new Float64Array(N), sin = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    cos[k] = Math.cos((2 * Math.PI * k) / N);
    sin[k] = sign * Math.sin((2 * Math.PI * k) / N);
  }
  const inR = new Float64Array(N), inI = new Float64Array(N);
  for (let base = 0; base < re.length; base++) {
    if (base & (span << top)) continue; // only indices with local bits zero
    if ((base & ctrlMask) !== ctrlVal) continue;
    for (let x = 0; x < N; x++) {
      const i = base | (x << top);
      inR[x] = re[i]; inI[x] = im[i];
    }
    for (let y = 0; y < N; y++) {
      let sr = 0, si = 0;
      for (let x = 0; x < N; x++) {
        const k = (x * y) % N;
        sr += inR[x] * cos[k] - inI[x] * sin[k];
        si += inR[x] * sin[k] + inI[x] * cos[k];
      }
      const i = (base & clear) | (y << top);
      re[i] = sr * norm;
      im[i] = si * norm;
    }
  }
}

function project(state, ctrlMask, ctrlVal) {
  const { re, im } = state;
  let norm2 = 0;
  for (let i = 0; i < re.length; i++) {
    if ((i & ctrlMask) === ctrlVal) norm2 += re[i] * re[i] + im[i] * im[i];
  }
  if (norm2 < EPS) return { state: null, norm2 };
  const k = 1 / Math.sqrt(norm2);
  const out = { n: state.n, re: new Float64Array(re.length), im: new Float64Array(re.length) };
  for (let i = 0; i < re.length; i++) {
    if ((i & ctrlMask) === ctrlVal) {
      out.re[i] = re[i] * k;
      out.im[i] = im[i] * k;
    }
  }
  return { state: out, norm2 };
}

function probabilities(state) {
  const p = new Float64Array(state.re.length);
  for (let i = 0; i < p.length; i++) p[i] = state.re[i] * state.re[i] + state.im[i] * state.im[i];
  return p;
}

function reducedDensity(state, wires, measuredMask) {
  const { re, im } = state;
  const D = 1 << wires.length;
  let wireMask = 0;
  for (const w of wires) wireMask |= 1 << w;
  const place = new Array(D); // local value -> full-index bits
  let localMeasured = 0;
  for (let l = 0; l < D; l++) {
    let v = 0;
    for (let j = 0; j < wires.length; j++) if (l & (1 << j)) v |= 1 << wires[j];
    place[l] = v;
  }
  for (let j = 0; j < wires.length; j++) if (measuredMask & (1 << wires[j])) localMeasured |= 1 << j;
  const rr = Array.from({ length: D }, () => new Float64Array(D));
  const ri = Array.from({ length: D }, () => new Float64Array(D));
  for (let rest = 0; rest < re.length; rest++) {
    if (rest & wireMask) continue;
    for (let a = 0; a < D; a++) {
      const ia = rest | place[a];
      for (let b = 0; b < D; b++) {
        if ((a ^ b) & localMeasured) continue;
        const ib = rest | place[b];
        // psi_a * conj(psi_b)
        rr[a][b] += re[ia] * re[ib] + im[ia] * im[ib];
        ri[a][b] += im[ia] * re[ib] - re[ia] * im[ib];
      }
    }
  }
  return Array.from({ length: D }, (_, a) => Array.from({ length: D }, (_, b) => [rr[a][b], ri[a][b]]));
}

/**
 * Cheap path for Amps and Chance displays. Never builds the D x D matrix.
 * Returns { diag, purity, k, column } where diag[a] = rho_aa, purity = Tr(rho^2),
 * k = argmax diag, column[a] = [re, im] of rho[a][k]. Cost O(2^n + R^2 D), R = 2^(n-h),
 * which is at most 2^(20-h) for n <= 10. Pass wantPurity=false for diag only.
 */
function reducedAmps(state, wires, measuredMask, wantPurity = true) {
  const { re, im } = state;
  const h = wires.length;
  const D = 1 << h;
  let wireMask = 0;
  for (const w of wires) wireMask |= 1 << w;
  const place = new Array(D);
  let localMeasured = 0;
  for (let l = 0; l < D; l++) {
    let v = 0;
    for (let j = 0; j < h; j++) if (l & (1 << j)) v |= 1 << wires[j];
    place[l] = v;
  }
  for (let j = 0; j < h; j++) if (measuredMask & (1 << wires[j])) localMeasured |= 1 << j;
  const diag = new Float64Array(D);
  const rests = [];
  for (let rest = 0; rest < re.length; rest++) {
    if (rest & wireMask) continue;
    rests.push(rest);
    for (let a = 0; a < D; a++) {
      const i = rest | place[a];
      diag[a] += re[i] * re[i] + im[i] * im[i];
    }
  }
  let k = 0;
  for (let a = 1; a < D; a++) if (diag[a] > diag[k]) k = a;
  if (!wantPurity) return { diag, purity: null, k, column: null };
  const R = rests.length;
  const column = new Array(D);
  for (let a = 0; a < D; a++) {
    let cr = 0, ci = 0;
    if (!((a ^ k) & localMeasured)) {
      for (let r = 0; r < R; r++) {
        const ia = rests[r] | place[a], ik = rests[r] | place[k];
        cr += re[ia] * re[ik] + im[ia] * im[ik];
        ci += im[ia] * re[ik] - re[ia] * im[ik];
      }
    }
    column[a] = [cr, ci];
  }
  // Tr(rho^2) = sum over measured-pattern blocks of ||M_mu^dagger M_mu||_F^2 (R x R Gram).
  let purity = 0;
  const byPattern = new Map();
  for (let a = 0; a < D; a++) {
    const m = a & localMeasured;
    if (!byPattern.has(m)) byPattern.set(m, []);
    byPattern.get(m).push(a);
  }
  for (const rows of byPattern.values()) {
    for (let r = 0; r < R; r++) {
      for (let s = r; s < R; s++) {
        let gr = 0, gi = 0;
        for (const a of rows) {
          const ir = rests[r] | place[a], is = rests[s] | place[a];
          gr += re[ir] * re[is] + im[ir] * im[is];
          gi += re[ir] * im[is] - im[ir] * re[is];
        }
        purity += (r === s ? 1 : 2) * (gr * gr + gi * gi);
      }
    }
  }
  return { diag, purity, k, column };
}

function blochFromDensity(rho) {
  return {
    x: 2 * rho[0][1][0],
    y: -2 * rho[0][1][1],
    z: rho[0][0][0] - rho[1][1][0],
  };
}

module.exports = {
  createState,
  applyMatrix,
  applySwap,
  applyPermutation,
  applyQft,
  project,
  probabilities,
  reducedDensity,
  reducedAmps,
  blochFromDensity,
};
