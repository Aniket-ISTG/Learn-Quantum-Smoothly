import type { GateDef, GateFamily, GateKey, InitValue, PlacedGate } from "./types";

export const MIN_QUBITS = 1;
export const MAX_QUBITS = 10;
export const DEFAULT_QUBITS = 2;
export const MAX_COLUMNS = 256;
export const MAX_FORMULA_LENGTH = 200;

export const INIT_CYCLE: InitValue[] = [0, 1, "+", "-", "i", "-i"];

const INIT_LABELS: Record<string, string> = {
  "0": "|0⟩",
  "1": "|1⟩",
  "+": "|+⟩",
  "-": "|−⟩",
  i: "|i⟩",
  "-i": "|−i⟩",
};

export function initLabel(v: InitValue): string {
  return INIT_LABELS[String(v)];
}

function def(
  key: GateKey,
  label: string,
  title: string,
  family: GateFamily,
  span: [number, number, number] = [1, 1, 1],
  defaultArg?: string,
): GateDef {
  const d: GateDef = {
    key,
    label,
    title,
    family,
    minSpan: span[0],
    maxSpan: span[1],
    defaultSpan: span[2],
    param: defaultArg === undefined ? null : "angle",
  };
  if (defaultArg !== undefined) d.defaultArg = defaultArg;
  return d;
}

export const GATES: Record<GateKey, GateDef> = {
  H: def("H", "H", "Hadamard", "basic"),
  X: def("X", "X", "Pauli X", "basic"),
  Y: def("Y", "Y", "Pauli Y", "basic"),
  Z: def("Z", "Z", "Pauli Z", "basic"),
  S: def("S", "S", "S (quarter turn about Z)", "basic"),
  Sdg: def("Sdg", "S†", "S dagger", "basic"),
  T: def("T", "T", "T (eighth turn about Z)", "basic"),
  Tdg: def("Tdg", "T†", "T dagger", "basic"),
  SqrtX: def("SqrtX", "√X", "Square root of X", "basic"),
  Rx: def("Rx", "Rx", "Rotation about X", "rotation", [1, 1, 1], "pi/2"),
  Ry: def("Ry", "Ry", "Rotation about Y", "rotation", [1, 1, 1], "pi/2"),
  Rz: def("Rz", "Rz", "Rotation about Z", "rotation", [1, 1, 1], "pi/2"),
  Phase: def("Phase", "P", "Phase", "rotation", [1, 1, 1], "pi/4"),
  Swap: def("Swap", "×", "Swap", "link"),
  Control: def("Control", "•", "Control (on 1)", "link"),
  AntiControl: def("AntiControl", "◦", "Anti-control (on 0)", "link"),
  Measure: def("Measure", "M", "Measure", "measure"),
  Bloch: def("Bloch", "Bloch", "Bloch sphere display", "display"),
  Chance: def("Chance", "%", "Chance display", "display", [1, 10, 1]),
  Amps: def("Amps", "Amp", "Amplitudes display", "display", [1, 10, 1]),
  Density: def("Density", "ρ", "Density matrix display", "display", [1, 8, 1]),
  QFT: def("QFT", "QFT", "Quantum Fourier transform", "arithmetic", [1, 10, 2]),
  QFTdg: def("QFTdg", "QFT†", "Inverse quantum Fourier transform", "arithmetic", [1, 10, 2]),
  Inc: def("Inc", "+1", "Increment", "arithmetic", [1, 10, 2]),
  Dec: def("Dec", "−1", "Decrement", "arithmetic", [1, 10, 2]),
  AddA: def("AddA", "+A", "Add input A", "arithmetic", [1, 10, 2]),
  SubA: def("SubA", "−A", "Subtract input A", "arithmetic", [1, 10, 2]),
  InputA: def("InputA", "A", "Input A", "arithmetic", [1, 10, 1]),
};

export const PALETTE_GROUPS: { title: string; gates: GateKey[] }[] = [
  {
    title: "Basic",
    gates: ["H", "X", "Y", "Z", "S", "Sdg", "T", "Tdg", "SqrtX"],
  },
  { title: "Rotations", gates: ["Rx", "Ry", "Rz", "Phase"] },
  { title: "Links", gates: ["Control", "AntiControl", "Swap"] },
  {
    title: "Measure & look",
    gates: ["Measure", "Bloch", "Chance", "Amps", "Density"],
  },
  {
    title: "Arithmetic & QFT",
    gates: ["QFT", "QFTdg", "Inc", "Dec", "AddA", "SubA", "InputA"],
  },
];

export const FAMILY_CLASSES: Record<GateFamily, string> = {
  basic: "border-cyan-200 bg-cyan-50 text-cyan-700",
  rotation: "border-violet-200 bg-violet-50 text-violet-700",
  link: "border-slate-300 bg-white text-slate-900",
  measure: "border-slate-300 bg-slate-100 text-slate-800",
  display: "border-emerald-200 bg-emerald-50 text-emerald-700",
  arithmetic: "border-orange-200 bg-orange-50 text-orange-700",
};

// Quirk IDs for single-ID gates.
const FIXED_IDS: Partial<Record<GateKey, string>> = {
  H: "H",
  X: "X",
  Y: "Y",
  Z: "Z",
  S: "Z^½",
  Sdg: "Z^-½",
  T: "Z^¼",
  Tdg: "Z^-¼",
  SqrtX: "X^½",
  Rx: "Rxft",
  Ry: "Ryft",
  Rz: "Rzft",
  Phase: "Z^ft",
  Swap: "Swap",
  Control: "•",
  AntiControl: "◦",
  Measure: "Measure",
  Bloch: "Bloch",
};

// Quirk ID prefixes for gates whose ID carries the span.
const SPAN_PREFIX: Partial<Record<GateKey, string>> = {
  Chance: "Chance",
  Amps: "Amps",
  Density: "Density",
  QFT: "QFT",
  QFTdg: "QFT†",
  Inc: "inc",
  Dec: "dec",
  AddA: "+=A",
  SubA: "-=A",
  InputA: "inputA",
};

// Display gates drop the suffix at span 1 (the plain ID is the span-1 form).
const PLAIN_AT_SPAN_1: GateKey[] = ["Chance", "Density"];

export function quirkIdFor(g: PlacedGate): string {
  const fixed = FIXED_IDS[g.gate];
  if (fixed !== undefined) return fixed;
  const prefix = SPAN_PREFIX[g.gate] as string;
  if (g.span === 1 && PLAIN_AT_SPAN_1.includes(g.gate)) return prefix;
  return prefix + String(g.span);
}

const FIXED_LOOKUP = new Map<string, GateKey>(
  (Object.entries(FIXED_IDS) as [GateKey, string][]).map(([k, id]) => [id, k]),
);

const PREFIX_ENTRIES = (Object.entries(SPAN_PREFIX) as [GateKey, string][])
  // Longest prefix first so "QFT†" is tried before "QFT".
  .sort((a, b) => b[1].length - a[1].length);

export function parseQuirkId(id: string): { gate: GateKey; span: number } | null {
  const fixed = FIXED_LOOKUP.get(id);
  if (fixed !== undefined) return { gate: fixed, span: 1 };
  for (const [gate, prefix] of PREFIX_ENTRIES) {
    if (!id.startsWith(prefix)) continue;
    const rest = id.slice(prefix.length);
    if (rest === "") {
      if (PLAIN_AT_SPAN_1.includes(gate)) return { gate, span: 1 };
      continue;
    }
    if (!/^\d+$/.test(rest)) continue;
    const span = Number(rest);
    const d = GATES[gate];
    if (span < d.minSpan || span > d.maxSpan) return null;
    return { gate, span };
  }
  return null;
}
