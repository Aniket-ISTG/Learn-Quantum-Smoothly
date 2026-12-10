/**
 * Gate registry: resolveGate maps a Quirk gate entry to a GateSpec.
 * Table: .ccgu/plan/backend.md, "Gate set". Matrices are row-major
 * [m00, m01, m10, m11] of [re, im], out x in.
 */
const { CircuitError, CODES } = require("./errors");
const { evaluateFormula } = require("./formula");

const S = Math.SQRT1_2;
const C0 = [0, 0];
const C1 = [1, 0];
const I = [0, 1];
const NI = [0, -1];

const expi = (a) => [Math.cos(a), Math.sin(a)];
const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const scale = (m, c) => m.map((x) => mul(x, c));
const diag = (a, d) => [a, C0, C0, d];
const rx = (th) => {
  const c = Math.cos(th / 2), s = Math.sin(th / 2);
  return [[c, 0], [0, -s], [0, -s], [c, 0]];
};
const ry = (th) => {
  const c = Math.cos(th / 2), s = Math.sin(th / 2);
  return [[c, 0], [-s, 0], [s, 0], [c, 0]];
};
const rz = (th) => diag(expi(-th / 2), expi(th / 2));

const FIXED = {
  H: { effect: "superpose", matrix: [[S, 0], [S, 0], [S, 0], [-S, 0]] },
  X: { effect: "permute", matrix: [C0, C1, C1, C0] },
  Y: { effect: "permute", matrix: [C0, NI, I, C0] },
  Z: { effect: "phase", matrix: diag(C1, [-1, 0]) },
  "Z^½": { effect: "phase", matrix: diag(C1, I) },
  "Z^-½": { effect: "phase", matrix: diag(C1, NI) },
  "Z^¼": { effect: "phase", matrix: diag(C1, [S, S]) },
  "Z^-¼": { effect: "phase", matrix: diag(C1, [S, -S]) },
  "X^½": { effect: "superpose", matrix: [[.5, .5], [.5, -.5], [.5, -.5], [.5, .5]] },
  "X^-½": { effect: "superpose", matrix: [[.5, -.5], [.5, .5], [.5, .5], [.5, -.5]] },
  "Y^½": { effect: "superpose", matrix: [[.5, .5], [-.5, -.5], [.5, .5], [.5, .5]] },
  "Y^-½": { effect: "superpose", matrix: [[.5, -.5], [.5, -.5], [-.5, .5], [.5, -.5]] },
};

// formula gates: arg -> { effect, matrix(arg value) }
const FORMULA = {
  Rxft: { effect: "superpose", matrix: rx },
  Ryft: { effect: "superpose", matrix: ry },
  Rzft: { effect: "phase", matrix: rz },
  "X^ft": { effect: "superpose", matrix: (f) => scale(rx(Math.PI * f), expi((Math.PI * f) / 2)) },
  "Y^ft": { effect: "superpose", matrix: (f) => scale(ry(Math.PI * f), expi((Math.PI * f) / 2)) },
  "Z^ft": { effect: "phase", matrix: (f) => diag(C1, expi(Math.PI * f)) },
};

const SIMPLE = {
  Swap: { kind: "swap", effect: "permute" },
  Measure: { kind: "measure", effect: "none" },
  "•": { kind: "control", effect: "none" },
  "◦": { kind: "anti_control", effect: "none" },
  Bloch: { kind: "bloch", effect: "none" },
  Chance: { kind: "chance", effect: "none" },
  Density: { kind: "density", effect: "none" },
  "…": { kind: "spacer", effect: "none" },
};

// prefix pattern -> kind, effect, allowed height range
const SUFFIXED = [
  [/^QFT†([1-9]\d?)$/, "qft_inv", "superpose", 1, 16],
  [/^QFT([1-9]\d?)$/, "qft", "superpose", 1, 16],
  [/^inc([1-9]\d?)$/, "inc", "permute", 1, 16],
  [/^dec([1-9]\d?)$/, "dec", "permute", 1, 16],
  [/^\+=A([1-9]\d?)$/, "add_a", "permute", 1, 16],
  [/^-=A([1-9]\d?)$/, "sub_a", "permute", 1, 16],
  [/^inputA([1-9]\d?)$/, "input_a", "none", 1, 16],
  [/^Chance([1-9]\d?)$/, "chance", "none", 2, 16],
  [/^Amps([1-9]\d?)$/, "amps", "none", 1, 16],
  [/^Density([1-9]\d?)$/, "density", "none", 2, 8],
];

const SUPPORTED_IDS_HELP =
  "Supported: H X Y Z Z^½ Z^-½ Z^¼ Z^-¼ X^½ X^-½ Y^½ Y^-½ Rxft Ryft Rzft X^ft Y^ft Z^ft " +
  "Swap QFT<n> QFT†<n> inc<n> dec<n> +=A<n> -=A<n> inputA<n> Measure • ◦ Bloch Chance Chance<n> Amps<n> Density Density<n> …";

function unknown(id) {
  return new CircuitError(CODES.UNKNOWN_GATE, `Unknown gate "${String(id)}". ${SUPPORTED_IDS_HELP}`);
}

/**
 * @param {string | {id: string, arg?: string | number}} entry
 * @returns {import("./types").GateSpec}
 */
function resolveGate(entry) {
  let id;
  let arg;
  if (typeof entry === "string") {
    id = entry;
  } else if (entry !== null && typeof entry === "object" && !Array.isArray(entry) && typeof entry.id === "string") {
    id = entry.id;
    arg = entry.arg;
  } else {
    throw unknown(entry && typeof entry === "object" ? JSON.stringify(entry).slice(0, 40) : entry);
  }

  if (Object.hasOwn(FIXED, id)) {
    const f = FIXED[id];
    return { id, kind: "matrix", height: 1, effect: f.effect, matrix: f.matrix.map((c) => [c[0], c[1]]) };
  }
  if (Object.hasOwn(FORMULA, id)) {
    const f = FORMULA[id];
    const value = arg === undefined || arg === null ? 0 : evaluateFormula(arg);
    return { id, kind: "matrix", height: 1, effect: f.effect, matrix: f.matrix(value) };
  }
  if (Object.hasOwn(SIMPLE, id)) {
    const s = SIMPLE[id];
    return { id, kind: s.kind, height: 1, effect: s.effect };
  }
  for (const [re, kind, effect, lo, hi] of SUFFIXED) {
    const m = re.exec(id);
    if (m) {
      const n = Number(m[1]);
      if (n < lo || n > hi) throw unknown(id);
      return { id, kind, height: n, effect };
    }
  }
  throw unknown(id);
}

module.exports = { resolveGate, SUPPORTED_IDS_HELP };
