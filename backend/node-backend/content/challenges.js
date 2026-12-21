/**
 * Challenge content: the twelve coding challenges from .ccgu/plan/backend.md "Grading".
 *
 * SERVER ONLY. `solution`, `expected`, `check`, `oracle`, `circuitVariants` and every case's `params`
 * except the visible case must never appear in a public response; grading/challenge.js (publicChallenge,
 * gradeSubmission) is the only reader.
 *
 * Challenge shape
 *   id, moduleId, title, difficulty ("intro" | "core" | "stretch"), prompt (Markdown + KaTeX),
 *   concepts: ConceptId[]                       1..3 ids from content/concepts.js, one from the challenge's module
 *   frameworks: Framework[]                     frameworks a code submission may use (all three)
 *   entry: "build" | "values"                   build: the learner function returns a circuit; values: it returns numbers
 *   function: string                            name of the learner function ("build", "angles", "parameters")
 *   kinds: ("circuit" | "code")[],
 *   qubits(params) -> number                    declared qubit count for that case
 *   checkType: "state" | "unitary" | "distribution" | "outcome" | "expected_cut" | "energy"
 *   check(params) -> {                          check configuration for that case
 *       wires?: number[]                        distribution/outcome: wires to compare (outcome: required;
 *                                               wires[0] is the rightmost character of the expected bits)
 *       tol?: number                            distribution: TVD tolerance (default 1e-6); energy: max E - E0
 *       minProbability?: number                 outcome: default 0.99
 *       threshold?: number                      expected_cut: minimum E[cut] / Cmax
 *       reference?: (params) -> QuirkCircuit    state/unitary/distribution: reference circuit; absent means `solution`
 *   }
 *   forbiddenGates: string[]                    exact gate ids, or a prefix when the entry ends with "*"
 *   maxGates: number | null
 *   starter: { circuit: QuirkCircuit | null, code: string | null, codeByFramework: {[framework]: string} }
 *                                               `code` is the Qiskit text. Oracle challenges start the circuit with the
 *                                               visible oracle block; `build` takes the public params plus `oracle`.
 *   cases: { id, visible: boolean, params }[]   exactly one visible; hidden cases on parameterised challenges
 *   solution(params) -> QuirkCircuit            build entry: hidden reference, measurement free, simulates with qubits(params)
 *                    -> number[]                values entry: reference numbers (QAOA [gamma, beta], VQE [theta0..theta3])
 *   expected(params) -> Bits                    outcome checks only; highest listed wire leftmost
 *   oracle?: {                                  grader-owned oracle (dj-mask, bv-secret, grover-2q, qpe-t)
 *       publicParams: string[]                  the case params the learner may see (passed to build()); the rest are the secret
 *       ops(params) -> OpSpec[]                 executor form. OpSpec params are TURNS (fractions of a full turn), so
 *                                               p(0.125) is the T gate. Gates: the executor CORE_BASIS only.
 *       columns(params) -> Column[]             Quirk form of the same unitary (what the starter circuit holds)
 *   }
 *   circuitVariants?: { id, params }[]          circuit submissions: the grader swaps the oracle block for
 *                                               oracle.columns(v.params) and grades each variant as a hidden case; same qubit count
 *
 * Conventions: wire 0 is the least significant bit; outcome bit strings put the highest wire leftmost;
 * prompts have no raw Unicode kets. Tolerances, thresholds, hidden cases, graphs, Hamiltonians and references
 * need human review before publishing (.ccgu/plan/backend.md, risk R2, human checkpoint 5). The QAOA thresholds
 * and the Hamiltonians are re-derived by test/content.test.js, never trusted from this file.
 */
const { qaoaReference, minimizeAnsatz } = require("../grading/variational");

const E = 1; // empty wire in a Quirk column

/** Build one column from {wire: entry}; empty wires are filled with 1. */
function column(entries) {
  const wires = Object.keys(entries).map(Number);
  const col = Array(Math.max(...wires) + 1).fill(E);
  for (const w of wires) col[w] = entries[w];
  return col;
}

const range = (n) => Array.from({ length: n }, (_, i) => i);
const zeros = (n) => Array(n).fill(0);
const bitsOf = (value, width) => value.toString(2).padStart(width, "0");
const allWires = (gate, wires) => column(Object.fromEntries(wires.map((w) => [w, gate])));
const text = (...lines) => lines.join("\n") + "\n";

/** Controlled-Z between wires a (control) and b (target). */
const cz = (a, b) => column({ [a]: "•", [b]: "Z" });

const visible = (params) => ({ id: "visible", visible: true, params });
const hidden = (id, params) => ({ id, visible: false, params });

const ALL_FRAMEWORKS = ["qiskit", "cirq", "pennylane"];
const NON_PRIMITIVE = ["Swap", "QFT*", "QFT†*", "inc*", "dec*", "+=A*", "-=A*", "inputA*"];

/** Starter object: the Qiskit text doubles as `code`. */
const starter = (circuit, codeByFramework) => ({ circuit, code: codeByFramework.qiskit, codeByFramework });

// ---------- oracles (secrets never reach build()) ----------

/** Deutsch-Jozsa: CNOT from each input wire i whose mask bit is 1 onto the ancilla (wire n). */
const DJ_ORACLE = {
  publicParams: ["n"],
  ops: ({ n, mask }) => range(n).filter((i) => (mask >> i) & 1).map((i) => ({ gate: "cx", wires: [i, n] })),
  columns: ({ n, mask }) => range(n).filter((i) => (mask >> i) & 1).map((i) => column({ [i]: "•", [n]: "X" })),
};

/** Bernstein-Vazirani: the last character of the secret belongs to wire 0. */
const BV_ORACLE = {
  publicParams: ["n"],
  ops: ({ n, secret }) => range(n).filter((i) => secret[n - 1 - i] === "1").map((i) => ({ gate: "cx", wires: [i, n] })),
  columns: ({ n, secret }) => range(n).filter((i) => secret[n - 1 - i] === "1").map((i) => column({ [i]: "•", [n]: "X" })),
};

/** Grover on two wires: phase flip on |marked> as X on the zero bits, CZ, X again. */
const zeroBits = (marked) => range(2).filter((w) => !((marked >> w) & 1));
const GROVER_ORACLE = {
  publicParams: [],
  ops: ({ marked }) => {
    const flips = zeroBits(marked).map((w) => ({ gate: "x", wires: [w] }));
    return [...flips, { gate: "cz", wires: [0, 1] }, ...flips.map((o) => ({ ...o, wires: [...o.wires] }))];
  },
  columns: ({ marked }) => {
    const zs = zeroBits(marked);
    const flip = () => (zs.length ? [allWires("X", zs)] : []);
    return [...flip(), cz(0, 1), ...flip()];
  },
};

/** QPE for a phase gate with eigenvalue e^(2 pi i eighths/8) on |1>: controlled-U^(2^k) from counting wire k onto wire 3. */
const qpeTurns = (eighths, k) => ((eighths << k) % 8) / 8;
const QPE_EXPONENT = { 0.25: "Z^¼", 0.5: "Z^½", 1: "Z" };
const QPE_ORACLE = {
  publicParams: [],
  // controlled-phase(a) = p(a/2) on control, cx, p(-a/2) on target, cx, p(a/2) on target; params in turns
  ops: ({ eighths }) => range(3).flatMap((k) => {
    const a = qpeTurns(eighths, k);
    if (a === 0) return [];
    const half = a / 2;
    return [
      { gate: "p", wires: [k], params: [half] },
      { gate: "cx", wires: [k, 3] },
      { gate: "p", wires: [3], params: [(1 - half) % 1] },
      { gate: "cx", wires: [k, 3] },
      { gate: "p", wires: [3], params: [half] },
    ];
  }),
  columns: ({ eighths }) => range(3).flatMap((k) => {
    const f = 2 * qpeTurns(eighths, k); // Z^f, f in half turns of the phase angle
    if (f === 0) return [];
    return [column({ [k]: "•", 3: QPE_EXPONENT[f] || { id: "Z^ft", arg: f } })];
  }),
};

// ---------- QAOA and VQE content (thresholds and Hamiltonians are re-derived in test/content.test.js) ----------

const CYCLE_4 = { n: 4, edges: [[0, 1], [1, 2], [2, 3], [3, 0]] };
const TRIANGLE = { n: 3, edges: [[0, 1], [1, 2], [2, 0]] };
const PATH_4 = { n: 4, edges: [[0, 1], [1, 2], [2, 3]] };
const CYCLE_5 = { n: 5, edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]] };

const graphKey = ({ n, edges }) => `${n}:${edges.map((e) => e.join("-")).join(",")}`;
/** floor3(0.95 x best grid E[cut] / Cmax), grid gamma in [0, pi], beta in [0, pi/2], step 0.01. */
const QAOA_THRESHOLDS = new Map([
  [graphKey(CYCLE_4), 0.712],
  [graphKey(TRIANGLE), 0.949],
  [graphKey(PATH_4), 0.753],
  [graphKey(CYCLE_5), 0.89],
]);

/** Two-qubit "H2-like" model Hamiltonians: [coefficient, pauli], leftmost letter on wire 1. Not molecular data. */
const HAMILTONIAN_A = [[-0.4804, "II"], [0.3435, "ZI"], [-0.4347, "IZ"], [0.5716, "ZZ"], [0.091, "XX"], [0.091, "YY"]];
const HAMILTONIAN_B = [[-0.8105, "II"], [0.1721, "ZI"], [-0.2257, "IZ"], [0.1209, "ZZ"], [0.1661, "XX"], [0.1661, "YY"]];
const HAMILTONIAN_C = [[-1.0523, "II"], [0.3979, "ZI"], [-0.3979, "IZ"], [-0.0113, "ZZ"], [0.1809, "XX"], [0.1809, "YY"]];

const VALUES_STARTER_QAOA = text(
  "def angles(n, edges):",
  "    # n nodes, edges as [u, v] pairs. Return [gamma, beta] in radians.",
  "    # The grader builds the circuit and computes the expected cut itself.",
  "    return [0.0, 0.0]",
);
const VALUES_STARTER_VQE = text(
  "def parameters(hamiltonian):",
  "    # hamiltonian: list of [coefficient, pauli], e.g. [0.5, \"ZI\"]",
  "    # Return [theta0, theta1, theta2, theta3] in radians for the fixed ansatz.",
  "    return [0.0, 0.0, 0.0, 0.0]",
);
const sameForAll = (code) => ({ qiskit: code, cirq: code, pennylane: code });

const CHALLENGES = [
  {
    id: "prepare-minus",
    moduleId: "qubits",
    title: "Prepare the minus state",
    difficulty: "intro",
    concepts: ["qubit-state", "hadamard"],
    frameworks: ALL_FRAMEWORKS,
    entry: "build",
    function: "build",
    prompt: [
      "Starting from $|0\\rangle$, prepare the single-qubit state",
      "",
      "$$|-\\rangle = \\frac{|0\\rangle - |1\\rangle}{\\sqrt{2}}$$",
      "",
      "Use any gates you like, and do not measure. The check compares your final state with $|-\\rangle$, so a global phase is fine.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: () => 1,
    checkType: "state",
    check: () => ({}),
    forbiddenGates: [],
    maxGates: 6,
    starter: starter({ cols: [], init: zeros(1) }, {
      qiskit: text(
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(1)",
        "    # TODO: prepare (|0> - |1>) / sqrt(2) starting from |0>",
        "    return qc",
      ),
      cirq: text(
        "import cirq",
        "",
        "",
        "def build():",
        "    q = cirq.LineQubit.range(1)",
        "    circuit = cirq.Circuit()",
        "    # TODO: prepare (|0> - |1>) / sqrt(2) starting from |0>",
        "    return circuit",
      ),
      pennylane: text(
        "import pennylane as qml",
        "",
        "",
        "def build():",
        "    ops = []",
        "    # TODO: prepare (|0> - |1>) / sqrt(2) starting from |0>",
        "    return qml.tape.QuantumScript(ops)",
      ),
    }),
    cases: [visible({})],
    solution: () => ({ cols: [["X"], ["H"]] }),
  },

  {
    id: "z-from-hx",
    moduleId: "gates",
    title: "Build Z from H and X",
    difficulty: "core",
    concepts: ["pauli-gates", "hadamard"],
    frameworks: ALL_FRAMEWORKS,
    entry: "build",
    function: "build",
    prompt: [
      "Build the Pauli Z gate on one qubit using only $H$ and $X$ gates.",
      "",
      "The check compares the full $2\\times 2$ unitary with $Z$ up to a global phase, so it tests what your circuit does on every input, not just on $|0\\rangle$.",
      "",
      "Every other gate is forbidden, and you may use at most 6 gates.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: () => 1,
    checkType: "unitary",
    check: () => ({ reference: () => ({ cols: [["Z"]] }) }),
    forbiddenGates: ["Z", "Y", "Z^*", "X^*", "Y^*", "R*", ...NON_PRIMITIVE],
    maxGates: 6,
    starter: starter({ cols: [], init: zeros(1) }, {
      qiskit: text(
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(1)",
        "    # TODO: only qc.h(0) and qc.x(0) are allowed; the result must equal Z",
        "    return qc",
      ),
      cirq: text(
        "import cirq",
        "",
        "",
        "def build():",
        "    q = cirq.LineQubit.range(1)",
        "    circuit = cirq.Circuit()",
        "    # TODO: only cirq.H(q[0]) and cirq.X(q[0]) are allowed; the result must equal Z",
        "    return circuit",
      ),
      pennylane: text(
        "import pennylane as qml",
        "",
        "",
        "def build():",
        "    ops = []",
        "    # TODO: only qml.Hadamard(wires=0) and qml.PauliX(wires=0) are allowed; the result must equal Z",
        "    return qml.tape.QuantumScript(ops)",
      ),
    }),
    cases: [visible({})],
    solution: () => ({ cols: [["H"], ["X"], ["H"]] }),
  },

  {
    id: "uniform-3",
    moduleId: "superposition",
    title: "Uniform superposition on 3 qubits",
    difficulty: "intro",
    concepts: ["multi-qubit-states", "hadamard"],
    frameworks: ALL_FRAMEWORKS,
    entry: "build",
    function: "build",
    prompt: [
      "Prepare an equal superposition of all eight basis states of three qubits:",
      "",
      "$$\\frac{1}{\\sqrt{8}}\\sum_{x=0}^{7}|x\\rangle$$",
      "",
      "Every basis state must have amplitude $1/\\sqrt{8}$ with the same sign. Do not measure.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: () => 3,
    checkType: "state",
    check: () => ({}),
    forbiddenGates: [],
    maxGates: 8,
    starter: starter({ cols: [], init: zeros(3) }, {
      qiskit: text(
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(3)",
        "    # TODO: reach the uniform superposition over all 8 basis states",
        "    return qc",
      ),
      cirq: text(
        "import cirq",
        "",
        "",
        "def build():",
        "    q = cirq.LineQubit.range(3)",
        "    circuit = cirq.Circuit()",
        "    # TODO: reach the uniform superposition over all 8 basis states",
        "    return circuit",
      ),
      pennylane: text(
        "import pennylane as qml",
        "",
        "",
        "def build():",
        "    ops = []",
        "    # TODO: reach the uniform superposition over all 8 basis states",
        "    return qml.tape.QuantumScript(ops)",
      ),
    }),
    cases: [visible({})],
    solution: () => ({ cols: [allWires("H", range(3))] }),
  },

  {
    id: "bell-phi-plus",
    moduleId: "entanglement",
    title: "Create a Bell pair",
    difficulty: "core",
    concepts: ["bell-states", "cnot"],
    frameworks: ALL_FRAMEWORKS,
    entry: "build",
    function: "build",
    prompt: [
      "Starting from $|00\\rangle$, prepare the Bell state",
      "",
      "$$|\\Phi^+\\rangle = \\frac{|00\\rangle + |11\\rangle}{\\sqrt{2}}$$",
      "",
      "Use exactly two qubits and do not measure.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: () => 2,
    checkType: "state",
    check: () => ({}),
    forbiddenGates: [],
    maxGates: 6,
    starter: starter({ cols: [], init: zeros(2) }, {
      qiskit: text(
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(2)",
        "    # TODO: prepare (|00> + |11>) / sqrt(2)",
        "    return qc",
      ),
      cirq: text(
        "import cirq",
        "",
        "",
        "def build():",
        "    q = cirq.LineQubit.range(2)",
        "    circuit = cirq.Circuit()",
        "    # TODO: prepare (|00> + |11>) / sqrt(2)",
        "    return circuit",
      ),
      pennylane: text(
        "import pennylane as qml",
        "",
        "",
        "def build():",
        "    ops = []",
        "    # TODO: prepare (|00> + |11>) / sqrt(2)",
        "    return qml.tape.QuantumScript(ops)",
      ),
    }),
    cases: [visible({})],
    solution: () => ({ cols: [["H"], ["•", "X"]] }),
  },

  {
    id: "quarter-one",
    moduleId: "measurement",
    title: "A quarter chance of 1",
    difficulty: "core",
    concepts: ["born-rule", "rotation-gates"],
    frameworks: ALL_FRAMEWORKS,
    entry: "build",
    function: "build",
    prompt: [
      "Using one qubit that starts in $|0\\rangle$, build a circuit whose measurement gives 1 with probability $0.25$ and 0 with probability $0.75$.",
      "",
      "The check compares the outcome distribution of wire 0 with $(0.75, 0.25)$, within a total variation distance of $0.001$.",
      "",
      "Hint: a rotation $R_y(\\theta)$ gives $P(1) = \\sin^2(\\theta/2)$. Type the angle as a formula such as `pi/3`, not a rounded decimal.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: () => 1,
    checkType: "distribution",
    check: () => ({ wires: [0], tol: 1e-3 }),
    forbiddenGates: [],
    maxGates: 6,
    starter: starter({ cols: [], init: zeros(1) }, {
      qiskit: text(
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(1)",
        "    # TODO: make P(1) = 0.25. Angles are in radians: qc.ry(theta, 0)",
        "    return qc",
      ),
      cirq: text(
        "import cirq",
        "",
        "",
        "def build():",
        "    q = cirq.LineQubit.range(1)",
        "    circuit = cirq.Circuit()",
        "    # TODO: make P(1) = 0.25. Angles are in radians: cirq.ry(theta)(q[0])",
        "    return circuit",
      ),
      pennylane: text(
        "import pennylane as qml",
        "",
        "",
        "def build():",
        "    ops = []",
        "    # TODO: make P(1) = 0.25. Angles are in radians: qml.RY(theta, wires=0)",
        "    return qml.tape.QuantumScript(ops)",
      ),
    }),
    cases: [visible({})],
    solution: () => ({ cols: [[{ id: "Ryft", arg: "pi/3" }]] }),
  },

  {
    id: "dj-mask",
    moduleId: "deutsch-jozsa",
    title: "Deutsch-Jozsa with a given oracle",
    difficulty: "core",
    concepts: ["oracles", "phase-kickback", "deutsch-jozsa"],
    frameworks: ALL_FRAMEWORKS,
    entry: "build",
    function: "build",
    prompt: [
      "Implement the Deutsch-Jozsa algorithm around an oracle you are given. The oracle computes a function $f$ of $n$ input wires (wires $0$ to $n-1$) and flips the ancilla (wire $n$) when $f(x) = 1$.",
      "",
      "In the circuit editor the oracle is already placed in the starter circuit as a locked block of columns. Keep it exactly as it is and build the algorithm around it. In code, `build(n, oracle)` receives the oracle as a circuit to compose (Qiskit) or a list of operations to append (Cirq, PennyLane).",
      "",
      "Your circuit must leave the input register in the state the algorithm predicts for that oracle, with probability at least $0.99$. Do not measure.",
      "",
      "Your work is graded again with other oracles in place of the one you see, on other values of `n` in code. Run the algorithm instead of reading the answer off the gates you can see. The visible case has $n = 2$.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: ({ n }) => n + 1,
    checkType: "outcome",
    check: ({ n }) => ({ wires: range(n), minProbability: 0.99 }),
    forbiddenGates: [],
    maxGates: null,
    oracle: DJ_ORACLE,
    starter: starter({ cols: DJ_ORACLE.columns({ n: 2, mask: 3 }), init: zeros(3) }, {
      qiskit: text(
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build(n, oracle):",
        "    # wires 0..n-1: input register, wire n: ancilla",
        "    # oracle is a QuantumCircuit on n + 1 wires; add it with qc.compose(oracle, inplace=True)",
        "    qc = QuantumCircuit(n + 1)",
        "    # TODO: prepare the ancilla, put the inputs in superposition,",
        "    # add the oracle, then undo the superposition on the inputs",
        "    return qc",
      ),
      cirq: text(
        "import cirq",
        "",
        "",
        "def build(n, oracle):",
        "    # wires 0..n-1: input register, wire n: ancilla",
        "    # oracle is a list of operations on the same qubits; add it with circuit.append(oracle)",
        "    q = cirq.LineQubit.range(n + 1)",
        "    circuit = cirq.Circuit()",
        "    # TODO: prepare the ancilla, put the inputs in superposition,",
        "    # add the oracle, then undo the superposition on the inputs",
        "    return circuit",
      ),
      pennylane: text(
        "import pennylane as qml",
        "",
        "",
        "def build(n, oracle):",
        "    # wires 0..n-1: input register, wire n: ancilla",
        "    # oracle is a list of operations on the same wires; add it with ops.extend(oracle)",
        "    ops = []",
        "    # TODO: prepare the ancilla, put the inputs in superposition,",
        "    # add the oracle, then undo the superposition on the inputs",
        "    return qml.tape.QuantumScript(ops)",
      ),
    }),
    cases: [
      visible({ n: 2, mask: 3 }),
      hidden("h1", { n: 3, mask: 5 }),
      hidden("h2", { n: 3, mask: 0 }),
      hidden("h3", { n: 4, mask: 9 }),
    ],
    circuitVariants: [
      { id: "v1", params: { n: 2, mask: 1 } },
      { id: "v2", params: { n: 2, mask: 2 } },
      { id: "v3", params: { n: 2, mask: 0 } },
    ],
    expected: ({ n, mask }) => bitsOf(mask, n),
    solution: ({ n, mask }) => {
      const cols = [[...Array(n).fill(E), "X"], allWires("H", range(n + 1))];
      cols.push(...DJ_ORACLE.columns({ n, mask }));
      cols.push(allWires("H", range(n)));
      return { cols };
    },
  },

  {
    id: "bv-secret",
    moduleId: "bernstein-vazirani",
    title: "Recover a hidden string",
    difficulty: "core",
    concepts: ["oracles", "bernstein-vazirani"],
    frameworks: ALL_FRAMEWORKS,
    entry: "build",
    function: "build",
    prompt: [
      "Implement the Bernstein-Vazirani algorithm for an oracle you are given. It hides a bit string $s$ and computes",
      "",
      "$$f(x) = s \\cdot x \\bmod 2$$",
      "",
      "on $n$ input wires (wires $0$ to $n-1$), flipping the ancilla (wire $n$) when $f(x) = 1$. You are not told $s$.",
      "",
      "In the circuit editor the oracle is already placed in the starter circuit as a locked block of columns. Keep it exactly as it is and build the algorithm around it. In code, `build(n, oracle)` receives the oracle as a circuit to compose (Qiskit) or a list of operations to append (Cirq, PennyLane).",
      "",
      "After your circuit, reading the input wires must give $s$ with probability at least $0.99$. The last character of $s$ belongs to wire 0. Do not measure.",
      "",
      "Your work is graded again with other oracles in place of the one you see, and in code with other values of `n`. The visible case has $n = 3$.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: ({ n }) => n + 1,
    checkType: "outcome",
    check: ({ n }) => ({ wires: range(n), minProbability: 0.99 }),
    forbiddenGates: [],
    maxGates: null,
    oracle: BV_ORACLE,
    starter: starter({ cols: BV_ORACLE.columns({ n: 3, secret: "101" }), init: zeros(4) }, {
      qiskit: text(
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build(n, oracle):",
        "    # wires 0..n-1: inputs, wire n: ancilla",
        "    # oracle is a QuantumCircuit on n + 1 wires; add it with qc.compose(oracle, inplace=True)",
        "    qc = QuantumCircuit(n + 1)",
        "    # TODO: prepare the ancilla, put the inputs in superposition,",
        "    # add the oracle, then undo the superposition on the inputs",
        "    return qc",
      ),
      cirq: text(
        "import cirq",
        "",
        "",
        "def build(n, oracle):",
        "    # wires 0..n-1: inputs, wire n: ancilla",
        "    # oracle is a list of operations on the same qubits; add it with circuit.append(oracle)",
        "    q = cirq.LineQubit.range(n + 1)",
        "    circuit = cirq.Circuit()",
        "    # TODO: prepare the ancilla, put the inputs in superposition,",
        "    # add the oracle, then undo the superposition on the inputs",
        "    return circuit",
      ),
      pennylane: text(
        "import pennylane as qml",
        "",
        "",
        "def build(n, oracle):",
        "    # wires 0..n-1: inputs, wire n: ancilla",
        "    # oracle is a list of operations on the same wires; add it with ops.extend(oracle)",
        "    ops = []",
        "    # TODO: prepare the ancilla, put the inputs in superposition,",
        "    # add the oracle, then undo the superposition on the inputs",
        "    return qml.tape.QuantumScript(ops)",
      ),
    }),
    cases: [
      visible({ n: 3, secret: "101" }),
      hidden("h1", { n: 4, secret: "0110" }),
      hidden("h2", { n: 5, secret: "11011" }),
    ],
    circuitVariants: [
      { id: "v1", params: { n: 3, secret: "110" } },
      { id: "v2", params: { n: 3, secret: "011" } },
      { id: "v3", params: { n: 3, secret: "010" } },
    ],
    expected: ({ secret }) => secret,
    solution: ({ n, secret }) => {
      const cols = [[...Array(n).fill(E), "X"], allWires("H", range(n + 1))];
      cols.push(...BV_ORACLE.columns({ n, secret }));
      cols.push(allWires("H", range(n)));
      return { cols };
    },
  },

  {
    id: "grover-2q",
    moduleId: "grover",
    title: "Grover search on two qubits",
    difficulty: "stretch",
    concepts: ["amplitude-amplification", "grover-iterations"],
    frameworks: ALL_FRAMEWORKS,
    entry: "build",
    function: "build",
    prompt: [
      "Run Grover search on two qubits to find a marked basis state $|m\\rangle$ among the four states $|00\\rangle, |01\\rangle, |10\\rangle, |11\\rangle$. You are not told which one is marked.",
      "",
      "The oracle that flips the sign of the marked state is given. In the circuit editor it is already placed in the starter circuit as a locked block of columns; keep it exactly as it is. In code, `build(oracle)` receives it as a circuit to compose (Qiskit) or a list of operations to append (Cirq, PennyLane).",
      "",
      "Build the uniform superposition before it and one diffusion step after it. With four items, one iteration finds the marked state with probability 1. Your circuit must end in the marked state with probability at least $0.99$. Do not measure.",
      "",
      "Your work is graded again with other marked states in place of the one you see.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: () => 2,
    checkType: "outcome",
    check: () => ({ wires: [0, 1], minProbability: 0.99 }),
    forbiddenGates: [],
    maxGates: 30,
    oracle: GROVER_ORACLE,
    starter: starter({ cols: GROVER_ORACLE.columns({ marked: 2 }), init: zeros(2) }, {
      qiskit: text(
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build(oracle):",
        "    # oracle is a QuantumCircuit on 2 wires; add it with qc.compose(oracle, inplace=True)",
        "    qc = QuantumCircuit(2)",
        "    # TODO: uniform superposition, the oracle,",
        "    # then the diffusion operator (inversion about the mean)",
        "    return qc",
      ),
      cirq: text(
        "import cirq",
        "",
        "",
        "def build(oracle):",
        "    # oracle is a list of operations on the same qubits; add it with circuit.append(oracle)",
        "    q = cirq.LineQubit.range(2)",
        "    circuit = cirq.Circuit()",
        "    # TODO: uniform superposition, the oracle,",
        "    # then the diffusion operator (inversion about the mean)",
        "    return circuit",
      ),
      pennylane: text(
        "import pennylane as qml",
        "",
        "",
        "def build(oracle):",
        "    # oracle is a list of operations on wires 0 and 1; add it with ops.extend(oracle)",
        "    ops = []",
        "    # TODO: uniform superposition, the oracle,",
        "    # then the diffusion operator (inversion about the mean)",
        "    return qml.tape.QuantumScript(ops)",
      ),
    }),
    cases: [
      visible({ marked: 2 }),
      hidden("h1", { marked: 0 }),
      hidden("h2", { marked: 1 }),
      hidden("h3", { marked: 3 }),
    ],
    circuitVariants: [
      { id: "v1", params: { marked: 0 } },
      { id: "v2", params: { marked: 1 } },
      { id: "v3", params: { marked: 3 } },
    ],
    expected: ({ marked }) => bitsOf(marked, 2),
    solution: ({ marked }) => ({
      cols: [
        allWires("H", range(2)),
        ...GROVER_ORACLE.columns({ marked }),
        // diffusion: H, X, CZ, X, H on both wires
        allWires("H", range(2)), allWires("X", range(2)), cz(0, 1), allWires("X", range(2)), allWires("H", range(2)),
      ],
    }),
  },

  {
    id: "qft-3",
    moduleId: "qft",
    title: "Build the QFT on 3 qubits",
    difficulty: "stretch",
    concepts: ["fourier-transform", "qft-circuit"],
    frameworks: ALL_FRAMEWORKS,
    entry: "build",
    function: "build",
    prompt: [
      "Build the quantum Fourier transform on three qubits from basic gates:",
      "",
      "$$\\mathrm{QFT}|x\\rangle = \\frac{1}{\\sqrt{8}}\\sum_{y=0}^{7} e^{2\\pi i\\, xy/8}|y\\rangle$$",
      "",
      "The built-in QFT gates (`QFT3` and its inverse) are forbidden. Use H, controlled phase rotations and swaps. Wire 0 is the least significant bit.",
      "",
      "The check compares your full $8\\times 8$ unitary with the QFT up to a global phase, so the qubit order at the end matters.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: () => 3,
    checkType: "unitary",
    check: () => ({ reference: () => ({ cols: [["QFT3"]] }) }),
    forbiddenGates: ["QFT*", "QFT†*"],
    maxGates: 24,
    starter: starter({ cols: [], init: zeros(3) }, {
      qiskit: text(
        "import math",
        "",
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(3)",
        "    # TODO: QFT from h, cp(math.pi / 2**k, control, target) and swap.",
        "    # Do not use qiskit.circuit.library.QFT.",
        "    return qc",
      ),
      cirq: text(
        "import math",
        "",
        "import cirq",
        "",
        "",
        "def build():",
        "    q = cirq.LineQubit.range(3)",
        "    circuit = cirq.Circuit()",
        "    # TODO: QFT from cirq.H, controlled phases such as cirq.CZ(a, b) ** (1 / 2**k) and cirq.SWAP.",
        "    # Do not use cirq.qft.",
        "    return circuit",
      ),
      pennylane: text(
        "import math",
        "",
        "import pennylane as qml",
        "",
        "",
        "def build():",
        "    ops = []",
        "    # TODO: QFT from qml.Hadamard, qml.ControlledPhaseShift(math.pi / 2**k, wires=[control, target]) and qml.SWAP.",
        "    # Do not use qml.QFT.",
        "    return qml.tape.QuantumScript(ops)",
      ),
    }),
    cases: [visible({})],
    solution: () => ({
      cols: [
        [E, E, "H"],
        [E, "•", "Z^½"],
        ["•", E, "Z^¼"],
        [E, "H"],
        ["•", "Z^½"],
        ["H"],
        ["Swap", E, "Swap"],
      ],
    }),
  },

  {
    id: "qpe-t",
    moduleId: "qpe",
    title: "Estimate a phase with QPE",
    difficulty: "stretch",
    concepts: ["phase-estimation", "qpe-precision"],
    frameworks: ALL_FRAMEWORKS,
    entry: "build",
    function: "build",
    prompt: [
      "Run quantum phase estimation with three counting qubits (wires 0 to 2) and the target qubit on wire 3.",
      "",
      "The target is an eigenstate of a phase gate $U$ with eigenvalue $e^{2\\pi i \\varphi}$, where $\\varphi$ is a multiple of $1/8$. You are not told $\\varphi$. The controlled powers of $U$ are given: counting wire $k$ controls $U^{2^k}$ on the target. In the circuit editor they are already placed in the starter circuit as a locked block of columns; keep it exactly as it is. In code, `build(oracle)` receives them as a circuit to compose (Qiskit) or a list of operations to append (Cirq, PennyLane).",
      "",
      "Prepare the target in $|1\\rangle$, put the counting wires in superposition, add the given block, then apply the inverse QFT on wires 0 to 2. The counting register must read $8\\varphi$ in binary on wires 0 to 2 (wire 0 is the least significant bit) with probability at least $0.99$. Do not measure.",
      "",
      "Your work is graded again with other values of $\\varphi$ in place of the one you see.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: () => 4,
    checkType: "outcome",
    check: () => ({ wires: [0, 1, 2], minProbability: 0.99 }),
    forbiddenGates: [],
    maxGates: null,
    oracle: QPE_ORACLE,
    starter: starter({ cols: QPE_ORACLE.columns({ eighths: 1 }), init: zeros(4) }, {
      qiskit: text(
        "import math",
        "",
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build(oracle):",
        "    # wires 0..2: counting, wire 3: target",
        "    # oracle is a QuantumCircuit on 4 wires; add it with qc.compose(oracle, inplace=True)",
        "    qc = QuantumCircuit(4)",
        "    # TODO: target to |1>, H on the counting wires, the oracle,",
        "    # then the inverse QFT on wires 0..2",
        "    return qc",
      ),
      cirq: text(
        "import math",
        "",
        "import cirq",
        "",
        "",
        "def build(oracle):",
        "    # wires 0..2: counting, wire 3: target",
        "    # oracle is a list of operations on the same qubits; add it with circuit.append(oracle)",
        "    q = cirq.LineQubit.range(4)",
        "    circuit = cirq.Circuit()",
        "    # TODO: target to |1>, H on the counting wires, the oracle,",
        "    # then the inverse QFT on wires 0..2",
        "    return circuit",
      ),
      pennylane: text(
        "import math",
        "",
        "import pennylane as qml",
        "",
        "",
        "def build(oracle):",
        "    # wires 0..2: counting, wire 3: target",
        "    # oracle is a list of operations on the same wires; add it with ops.extend(oracle)",
        "    ops = []",
        "    # TODO: target to |1>, H on the counting wires, the oracle,",
        "    # then the inverse QFT on wires 0..2",
        "    return qml.tape.QuantumScript(ops)",
      ),
    }),
    cases: [
      visible({ eighths: 1 }),
      hidden("h1", { eighths: 3 }),
      hidden("h2", { eighths: 5 }),
    ],
    circuitVariants: [
      { id: "v1", params: { eighths: 3 } },
      { id: "v2", params: { eighths: 5 } },
    ],
    expected: ({ eighths }) => bitsOf(eighths, 3),
    solution: ({ eighths }) => ({
      cols: [
        [E, E, E, "X"],
        allWires("H", range(3)),
        ...QPE_ORACLE.columns({ eighths }),
        ["QFT†3"],
      ],
    }),
  },

  {
    id: "qaoa-maxcut",
    moduleId: "qaoa",
    title: "Tune QAOA for MaxCut",
    difficulty: "stretch",
    concepts: ["maxcut-cost", "qaoa-layers"],
    frameworks: ALL_FRAMEWORKS,
    entry: "values",
    function: "angles",
    prompt: [
      "Choose the two angles of a one-layer QAOA circuit for MaxCut. Write `angles(n, edges)` returning `[gamma, beta]` in radians, where the graph has `n` nodes and `edges` is a list of `[u, v]` pairs.",
      "",
      "The grader builds the circuit itself, so conventions cannot drift between frameworks. Start from the uniform superposition on $n$ wires, apply the phase $e^{-i\\gamma C(x)}$ to each basis state $x$, where $C(x)$ is the number of edges cut by $x$, then apply $R_x(2\\beta)$ to every wire. It then computes the expected cut $E[\\text{cut}] = \\sum_x p(x)\\, C(x)$ exactly and divides it by the maximum cut of the graph.",
      "",
      "Pass if that ratio reaches the target for the graph. The target is 95% of the best ratio a grid search finds over $\\gamma \\in [0, \\pi]$ and $\\beta \\in [0, \\pi/2]$ in steps of $0.01$, rounded down to three decimals. The grader recomputes everything from your two numbers. It never trusts a cut you report.",
      "",
      "Your function is run on other graphs too. The visible case is the 4-cycle. Searching inside your function is fine within the time limit.",
    ].join("\n"),
    kinds: ["code"],
    qubits: ({ n }) => n,
    checkType: "expected_cut",
    check: (params) => ({ threshold: QAOA_THRESHOLDS.get(graphKey(params)) }),
    forbiddenGates: [],
    maxGates: null,
    starter: starter(null, sameForAll(VALUES_STARTER_QAOA)),
    cases: [
      visible(CYCLE_4),
      hidden("h1", TRIANGLE),
      hidden("h2", PATH_4),
      hidden("h3", CYCLE_5),
    ],
    solution: ({ n, edges }) => {
      const { gamma, beta } = qaoaReference(n, edges);
      return [gamma, beta];
    },
  },

  {
    id: "vqe-two-qubit",
    moduleId: "vqe",
    title: "Minimise a two-qubit energy",
    difficulty: "stretch",
    concepts: ["variational-principle", "ansatz-optimizer"],
    frameworks: ALL_FRAMEWORKS,
    entry: "values",
    function: "parameters",
    prompt: [
      "Find the four angles that bring a fixed two-qubit ansatz close to the ground state of a Hamiltonian. Write `parameters(hamiltonian)` returning `[theta0, theta1, theta2, theta3]` in radians.",
      "",
      "`hamiltonian` is a list of `[coefficient, pauli]` pairs. `pauli` is a two-letter string over `I`, `X` and `Z`, plus `YY`, with the leftmost letter on wire 1 and the rightmost on wire 0. The energy is $E = \\sum_k c_k \\langle P_k \\rangle$.",
      "",
      "The grader owns the ansatz. Starting from $|00\\rangle$: $R_y(\\theta_0)$ on wire 0, $R_y(\\theta_1)$ on wire 1, a CNOT from wire 0 to wire 1, then $R_y(\\theta_2)$ on wire 0 and $R_y(\\theta_3)$ on wire 1.",
      "",
      "Pass if $E(\\theta) - E_0 \\le 0.0016$, where $E_0$ is the lowest eigenvalue of the Hamiltonian matrix. The grader recomputes $E$ from your angles and never trusts an energy you report.",
      "",
      "Your function is run on other Hamiltonians too. They are H2-like model coefficients chosen for this exercise, not data for a particular bond length.",
    ].join("\n"),
    kinds: ["code"],
    qubits: () => 2,
    checkType: "energy",
    check: () => ({ tol: 1.6e-3 }),
    forbiddenGates: [],
    maxGates: null,
    starter: starter(null, sameForAll(VALUES_STARTER_VQE)),
    cases: [
      visible({ hamiltonian: HAMILTONIAN_A }),
      hidden("h1", { hamiltonian: HAMILTONIAN_B }),
      hidden("h2", { hamiltonian: HAMILTONIAN_C }),
    ],
    solution: ({ hamiltonian }) => minimizeAnsatz(hamiltonian).theta,
  },
];

module.exports = { CHALLENGES };
