import type { LessonId, LessonOutline, ModuleId, ModuleMeta, Track } from "./types";

export const TRACKS: Track[] = [
  {
    id: "foundations",
    title: "Foundations",
    summary: "Qubit states, the Bloch sphere and the single-qubit gates every circuit is built from.",
    modules: ["qubits", "gates"],
  },
  {
    id: "superposition",
    title: "Superposition",
    summary: "The Hadamard gate, uniform superpositions over many qubits, and interference.",
    modules: ["superposition"],
  },
  {
    id: "entanglement",
    title: "Entanglement and measurement",
    summary: "Multi-qubit states, Bell and GHZ states, the Born rule and reading results from shots.",
    modules: ["entanglement", "measurement"],
  },
  {
    id: "query",
    title: "Query algorithms",
    summary: "Oracles, phase kickback, Deutsch-Jozsa and Bernstein-Vazirani.",
    modules: ["deutsch-jozsa", "bernstein-vazirani"],
  },
  {
    id: "search",
    title: "Search",
    summary: "Grover's algorithm as amplitude amplification, and how many iterations to run.",
    modules: ["grover"],
  },
  {
    id: "fourier",
    title: "Fourier and phase",
    summary: "The quantum Fourier transform and phase estimation.",
    modules: ["qft", "qpe"],
  },
  {
    id: "variational",
    title: "Variational algorithms",
    summary: "QAOA for MaxCut and VQE with a classical optimiser loop.",
    modules: ["qaoa", "vqe"],
  },
];

export const MODULES: ModuleMeta[] = [
  { id: "qubits", trackId: "foundations", title: "Qubits", summary: "State vectors, Dirac notation and the Bloch sphere." },
  { id: "gates", trackId: "foundations", title: "Gates", summary: "Pauli, phase and rotation gates as unitary matrices." },
  { id: "superposition", trackId: "superposition", title: "Superposition", summary: "Hadamard, uniform states and interference." },
  { id: "entanglement", trackId: "entanglement", title: "Entanglement", summary: "Two- and three-qubit states, CNOT, Bell and GHZ states." },
  { id: "measurement", trackId: "entanglement", title: "Measurement", summary: "The Born rule, shots, histograms and other bases." },
  { id: "deutsch-jozsa", trackId: "query", title: "Deutsch-Jozsa", summary: "Oracles, phase kickback and telling constant from balanced." },
  { id: "bernstein-vazirani", trackId: "query", title: "Bernstein-Vazirani", summary: "Recovering a hidden bit string with a single query." },
  { id: "grover", trackId: "search", title: "Grover search", summary: "Amplitude amplification and the iteration count." },
  { id: "qft", trackId: "fourier", title: "Quantum Fourier transform", summary: "From the DFT to an O(n^2) circuit." },
  { id: "qpe", trackId: "fourier", title: "Phase estimation", summary: "Reading an eigenphase with controlled unitaries and an inverse QFT." },
  { id: "qaoa", trackId: "variational", title: "QAOA", summary: "Cost Hamiltonians, mixers and layered circuits for MaxCut." },
  { id: "vqe", trackId: "variational", title: "VQE", summary: "The variational principle, ansatz circuits and optimisers." },
];

function o(
  moduleId: ModuleId,
  trackId: LessonOutline["trackId"],
  slug: string,
  title: string,
  summary: string,
  minutes: number,
): LessonOutline {
  return { id: moduleId + "/" + slug, moduleId, trackId, title, summary, minutes };
}

export const LESSON_OUTLINE: LessonOutline[] = [
  o("qubits", "foundations", "bits-and-qubits", "Bits and qubits", "Write a qubit as a normalised vector and see why X turns |0> into |1>.", 10),
  o("qubits", "foundations", "bloch-sphere", "The Bloch sphere", "Map any qubit state to a point on a sphere and see why global phase does not matter.", 12),
  o("qubits", "foundations", "dirac-notation", "Dirac notation", "Use bras, kets and inner products to compute measurement probabilities.", 10),
  o("gates", "foundations", "pauli-gates", "Pauli gates", "Learn the X, Y and Z matrices, their unitarity, and why a phase flip hides in the Z basis.", 12),
  o("gates", "foundations", "phase-gates", "Phase gates", "Meet S, T and the general phase gate, and check T squared is S and S squared is Z.", 10),
  o("gates", "foundations", "rotations", "Rotations", "Rotate the state about the x, y and z axes and read off P(1) = sin^2(theta/2).", 12),
  o("superposition", "superposition", "hadamard", "The Hadamard gate", "Create |+> and |-> with H and show that applying H twice is the identity.", 9),
  o("superposition", "superposition", "many-qubits", "Uniform superposition", "Write H on n qubits as a tensor product and expand it for n = 2.", 12),
  o("superposition", "superposition", "interference", "Interference", "Follow amplitudes step by step to see HZH = X and tell relative phase from global phase.", 14),
  o("entanglement", "entanglement", "two-qubit-states", "Two-qubit states", "Fix the basis order, build product states and read labels with wire 0 on the right.", 10),
  o("entanglement", "entanglement", "cnot-and-bell", "CNOT and Bell states", "Use the CNOT truth table to build a Bell state and prove it is not a product state.", 13),
  o("entanglement", "entanglement", "bell-and-ghz", "Bell basis and GHZ", "List the four Bell states and extend the construction to a three-qubit GHZ state.", 12),
  o("measurement", "entanglement", "born-rule", "The Born rule", "State projective measurement and collapse precisely and use the Measure gate.", 12),
  o("measurement", "entanglement", "shots-and-histograms", "Shots and histograms", "Estimate probabilities from shots, compute the standard error and compare backends.", 14),
  o("measurement", "entanglement", "other-bases", "Measuring in other bases", "Measure in the X or Y basis by rotating first with H or S-dagger then H.", 11),
  o("deutsch-jozsa", "query", "oracles", "Oracles", "Define the oracle U_f, constant versus balanced functions and the classical query cost.", 11),
  o("deutsch-jozsa", "query", "phase-kickback", "Phase kickback", "Put the ancilla in |-> so the oracle writes (-1)^f(x) onto the input as a phase.", 12),
  o("deutsch-jozsa", "query", "algorithm", "Deutsch-Jozsa", "Run the algorithm for n = 2 and read constant or balanced from one query.", 14),
  o("bernstein-vazirani", "query", "hidden-string", "The hidden-string problem", "Define f(x) = s.x mod 2 and build its oracle from CNOTs.", 11),
  o("bernstein-vazirani", "query", "algorithm", "Bernstein-Vazirani", "Recover a three-bit hidden string with a single oracle query.", 13),
  o("grover", "search", "amplitude-amplification", "Amplitude amplification", "See a search as two reflections that rotate the state by 2 theta per step.", 13),
  o("grover", "search", "two-qubit-search", "Grover on two qubits", "Build the oracle and diffuser for N = 4 and find the marked item in one step.", 12),
  o("grover", "search", "iterations", "How many iterations", "Choose k near (pi/4) sqrt(N) and see how over-rotation lowers success.", 14),
  o("qft", "fourier", "discrete-fourier", "From DFT to QFT", "Write the QFT as a unitary matrix and in product form.", 14),
  o("qft", "fourier", "circuit", "The QFT circuit", "Build the QFT from H, controlled phases and swaps with O(n^2) gates.", 14),
  o("qpe", "fourier", "phase-estimation", "Phase estimation", "Estimate an eigenphase with controlled-U powers, kickback and an inverse QFT.", 15),
  o("qpe", "fourier", "precision", "Precision and failure", "See what happens when the phase is not an exact t-bit fraction.", 13),
  o("qaoa", "variational", "maxcut", "MaxCut as a cost Hamiltonian", "Encode MaxCut as C = sum (1 - Z_i Z_j)/2 and implement a ZZ phase gadget.", 13),
  o("qaoa", "variational", "layers", "The QAOA circuit", "Alternate cost and mixer layers and tune the angles with a classical loop.", 14),
  o("vqe", "variational", "variational-principle", "The variational principle", "Show that the energy of any trial state is at least E0 and compute <Z> from probabilities.", 12),
  o("vqe", "variational", "ansatz-and-optimizer", "Ansatz and optimiser", "Build a hardware-efficient ansatz and optimise it with parameter-shift gradients.", 15),
];

export function moduleById(id: ModuleId): ModuleMeta | undefined {
  return MODULES.find((m) => m.id === id);
}

export function outlineById(id: LessonId): LessonOutline | undefined {
  return LESSON_OUTLINE.find((l) => l.id === id);
}

export function lessonsOfModule(id: ModuleId): LessonOutline[] {
  return LESSON_OUTLINE.filter((l) => l.moduleId === id);
}

export function lessonHref(id: LessonId): string {
  return "/learn/" + id;
}
