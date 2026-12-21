/**
 * Concept taxonomy and lesson catalog (frozen contract, run 04).
 *
 * 30 concepts, each tied to 1..2 lessons and 0..3 prerequisite concepts, plus the 31-entry lesson
 * catalog. Lesson ids and titles mirror frontend/content/lessons/*.ts (test/concepts.test.js reads
 * those files and fails on drift). Ids, lesson links and prerequisite edges come from
 * .ccgu/plan/backend.md "Concept taxonomy"; titles and summaries are the builder's.
 *
 * Shapes and constants only, no I/O. A human reviews the taxonomy before it is published.
 */

const deepFreeze = (o) => {
  for (const v of Object.values(o)) if (v && typeof v === "object") deepFreeze(v);
  return Object.freeze(o);
};

// [id, title, summary, lessonIds, prereqs]
const CONCEPT_DEFS = [
  ["qubit-state", "Qubit state", "A qubit is a unit vector of two complex amplitudes, unlike a bit that is 0 or 1.", ["qubits/bits-and-qubits"], []],
  ["dirac-notation", "Dirac notation", "Kets, bras and inner products are the shorthand used to write states and overlaps.", ["qubits/dirac-notation"], ["qubit-state"]],
  ["bloch-sphere", "Bloch sphere", "Every single-qubit state is a point on a sphere; global phase does not move it.", ["qubits/bloch-sphere"], ["qubit-state"]],
  ["pauli-gates", "Pauli gates", "X, Y and Z flip bits, phases or both, and are half-turns about the Bloch axes.", ["gates/pauli-gates"], ["qubit-state"]],
  ["phase-gates", "Phase gates", "S, T and P(phi) change relative phase without changing measurement probabilities.", ["gates/phase-gates"], ["pauli-gates", "bloch-sphere"]],
  ["rotation-gates", "Rotation gates", "Rx, Ry and Rz turn the Bloch vector by any angle about one axis.", ["gates/rotations"], ["bloch-sphere", "pauli-gates"]],
  ["hadamard", "Hadamard gate", "H turns a basis state into an equal superposition and swaps the Z and X bases.", ["superposition/hadamard"], ["pauli-gates"]],
  ["multi-qubit-states", "Multi-qubit states", "Applying H to n wires gives a uniform superposition over 2^n basis states.", ["superposition/many-qubits"], ["hadamard", "dirac-notation"]],
  ["interference", "Interference", "Amplitudes add with their signs, so phases decide which outcomes survive.", ["superposition/interference"], ["hadamard", "phase-gates"]],
  ["born-rule", "Born rule", "The probability of an outcome is the squared magnitude of its amplitude.", ["measurement/born-rule"], ["qubit-state"]],
  ["shots-statistics", "Shots and statistics", "Repeated runs give counts that approach the probabilities, with sampling noise.", ["measurement/shots-and-histograms"], ["born-rule"]],
  ["measurement-bases", "Measurement bases", "Measuring in another basis means rotating first, then reading the usual 0 or 1.", ["measurement/other-bases"], ["born-rule", "hadamard"]],
  ["tensor-products", "Tensor products", "Joint states are built from single-qubit states; most joint states cannot be split back.", ["entanglement/two-qubit-states"], ["multi-qubit-states"]],
  ["cnot", "CNOT gate", "A controlled-X flips the target only when the control is 1, which links two qubits.", ["entanglement/cnot-and-bell"], ["tensor-products", "pauli-gates"]],
  ["bell-states", "Bell states", "H then CNOT makes maximally entangled pairs whose outcomes always agree or differ.", ["entanglement/cnot-and-bell", "entanglement/bell-and-ghz"], ["cnot", "hadamard"]],
  ["ghz-states", "GHZ states", "Extending a Bell pair across n wires gives all zeros or all ones with equal chance.", ["entanglement/bell-and-ghz"], ["bell-states"]],
  ["oracles", "Oracles", "An oracle is a reversible circuit that hides a function behind a black-box gate.", ["deutsch-jozsa/oracles"], ["cnot"]],
  ["phase-kickback", "Phase kickback", "A target in the minus state turns an oracle's output into a phase on the control.", ["deutsch-jozsa/phase-kickback"], ["oracles", "interference"]],
  ["deutsch-jozsa", "Deutsch-Jozsa algorithm", "One oracle call tells a constant function from a balanced one.", ["deutsch-jozsa/algorithm"], ["phase-kickback"]],
  ["bernstein-vazirani", "Bernstein-Vazirani algorithm", "One oracle call reads out a hidden bit string that classically takes n queries.", ["bernstein-vazirani/hidden-string", "bernstein-vazirani/algorithm"], ["phase-kickback"]],
  ["amplitude-amplification", "Amplitude amplification", "An oracle sign flip followed by inversion about the mean raises the marked amplitude.", ["grover/amplitude-amplification", "grover/two-qubit-search"], ["interference", "oracles"]],
  ["grover-iterations", "Grover iterations", "Each iteration rotates the state by a fixed angle, so too many iterations overshoot.", ["grover/iterations"], ["amplitude-amplification"]],
  ["fourier-transform", "Fourier transform", "The discrete Fourier transform maps amplitudes to frequencies using roots of unity.", ["qft/discrete-fourier"], ["phase-gates", "multi-qubit-states"]],
  ["qft-circuit", "QFT circuit", "Hadamards, controlled phases and swaps build the quantum Fourier transform.", ["qft/circuit"], ["fourier-transform", "cnot"]],
  ["phase-estimation", "Phase estimation", "Controlled powers of a unitary plus an inverse QFT read an eigenphase as bits.", ["qpe/phase-estimation"], ["qft-circuit", "phase-kickback"]],
  ["qpe-precision", "Phase estimation precision", "More counting qubits give finer phase resolution; inexact phases spread over outcomes.", ["qpe/precision"], ["phase-estimation", "shots-statistics"]],
  ["maxcut-cost", "MaxCut cost function", "A graph cut becomes a diagonal cost operator built from Z-Z interactions.", ["qaoa/maxcut"], ["rotation-gates", "cnot", "born-rule"]],
  ["qaoa-layers", "QAOA layers", "Alternating cost and mixer rotations, tuned by two angles, bias the state towards good cuts.", ["qaoa/layers"], ["maxcut-cost"]],
  ["variational-principle", "Variational principle", "Any trial state has energy at or above the ground energy, so lowering it is progress.", ["vqe/variational-principle"], ["born-rule", "rotation-gates"]],
  ["ansatz-optimizer", "Ansatz and optimizer", "A parameterised circuit proposes states and a classical optimizer tunes its angles.", ["vqe/ansatz-and-optimizer"], ["variational-principle", "cnot"]],
];

// [id, title] in module order, titles as in frontend/content/lessons/*.ts
const LESSON_DEFS = [
  ["qubits/bits-and-qubits", "Bits and qubits"],
  ["qubits/dirac-notation", "Dirac notation"],
  ["qubits/bloch-sphere", "The Bloch sphere"],
  ["gates/pauli-gates", "Pauli gates"],
  ["gates/phase-gates", "Phase gates"],
  ["gates/rotations", "Rotations"],
  ["superposition/hadamard", "The Hadamard gate"],
  ["superposition/many-qubits", "Uniform superposition"],
  ["superposition/interference", "Interference"],
  ["measurement/born-rule", "The Born rule"],
  ["measurement/shots-and-histograms", "Shots and histograms"],
  ["measurement/other-bases", "Measuring in other bases"],
  ["entanglement/two-qubit-states", "Two-qubit states"],
  ["entanglement/cnot-and-bell", "CNOT and Bell states"],
  ["entanglement/bell-and-ghz", "Bell basis and GHZ"],
  ["deutsch-jozsa/oracles", "Oracles"],
  ["deutsch-jozsa/phase-kickback", "Phase kickback"],
  ["deutsch-jozsa/algorithm", "Deutsch-Jozsa"],
  ["bernstein-vazirani/hidden-string", "The hidden-string problem"],
  ["bernstein-vazirani/algorithm", "Bernstein-Vazirani"],
  ["grover/amplitude-amplification", "Amplitude amplification"],
  ["grover/two-qubit-search", "Grover on two qubits"],
  ["grover/iterations", "How many iterations"],
  ["qft/discrete-fourier", "From DFT to QFT"],
  ["qft/circuit", "The QFT circuit"],
  ["qpe/phase-estimation", "Phase estimation"],
  ["qpe/precision", "Precision and failure"],
  ["qaoa/maxcut", "MaxCut as a cost Hamiltonian"],
  ["qaoa/layers", "The QAOA circuit"],
  ["vqe/variational-principle", "The variational principle"],
  ["vqe/ansatz-and-optimizer", "Ansatz and optimiser"],
];

const moduleOf = (lessonId) => lessonId.split("/")[0];

/** @type {ReadonlyArray<{id:string,title:string,summary:string,moduleId:string,lessonIds:readonly string[],prereqs:readonly string[]}>} */
const CONCEPTS = deepFreeze(
  CONCEPT_DEFS.map(([id, title, summary, lessonIds, prereqs]) => ({
    id, title, summary, moduleId: moduleOf(lessonIds[0]), lessonIds, prereqs,
  })),
);

/** @type {ReadonlyArray<{id:string,moduleId:string,title:string}>} */
const LESSONS = deepFreeze(LESSON_DEFS.map(([id, title]) => ({ id, moduleId: moduleOf(id), title })));

const CONCEPT_IDS = Object.freeze(CONCEPTS.map((c) => c.id));

/** Edge from a prerequisite to the concept that needs it. */
const PREREQ_EDGES = deepFreeze(CONCEPTS.flatMap((c) => c.prereqs.map((p) => ({ from: p, to: c.id }))));

const CONCEPT_BY_ID = new Map(CONCEPTS.map((c) => [c.id, c]));
const LESSON_BY_ID = new Map(LESSONS.map((l) => [l.id, l]));

/** @returns the concept or null */
function conceptById(id) {
  return typeof id === "string" ? CONCEPT_BY_ID.get(id) || null : null;
}

/** @returns the lesson or null */
function lessonById(id) {
  return typeof id === "string" ? LESSON_BY_ID.get(id) || null : null;
}

function isConceptId(id) {
  return typeof id === "string" && CONCEPT_BY_ID.has(id);
}

/** All transitive prerequisites of a concept, nearest first, no duplicates; [] for unknown ids. */
function ancestors(id) {
  const start = conceptById(id);
  if (!start) return [];
  const out = [];
  const seen = new Set([id]);
  let frontier = [...start.prereqs];
  while (frontier.length) {
    const next = [];
    for (const p of frontier) {
      if (seen.has(p)) continue;
      seen.add(p);
      out.push(p);
      next.push(...CONCEPT_BY_ID.get(p).prereqs);
    }
    frontier = next;
  }
  return out;
}

/** Ids of the concepts a lesson teaches, taxonomy order; [] for unknown lessons. */
function conceptsForLesson(lessonId) {
  return CONCEPTS.filter((c) => c.lessonIds.includes(lessonId)).map((c) => c.id);
}

module.exports = {
  CONCEPTS, LESSONS, CONCEPT_IDS, PREREQ_EDGES,
  conceptById, lessonById, isConceptId, ancestors, conceptsForLesson,
};
