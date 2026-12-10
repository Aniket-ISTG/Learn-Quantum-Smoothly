/**
 * Challenge content: the ten coding challenges from .ccgu/plan/backend.md "Grading".
 *
 * SERVER ONLY. `solution`, `expected`, `check` and every case's `params` except the visible case
 * must never appear in a public response; grading/challenge.js (publicChallenge, gradeSubmission)
 * is the only reader.
 *
 * Challenge shape
 *   id, moduleId, title, difficulty ("intro" | "core" | "stretch"), prompt (Markdown + KaTeX),
 *   kinds: ("circuit" | "code")[],
 *   qubits(params) -> number                    declared qubit count for that case
 *   checkType: "state" | "unitary" | "distribution" | "outcome"
 *   check(params) -> {                          check configuration for that case
 *       wires?: number[]                        distribution/outcome: wires to compare (outcome: required;
 *                                               wires[0] is the rightmost character of the expected bits)
 *       tol?: number                            distribution: TVD tolerance (default 1e-6)
 *       minProbability?: number                 outcome: default 0.99
 *       reference?: (params) -> QuirkCircuit    state/unitary/distribution: reference circuit; absent means `solution`
 *   }
 *   forbiddenGates: string[]                    exact gate ids, or a prefix when the entry ends with "*"
 *   maxGates: number | null
 *   starter: { circuit: QuirkCircuit | null, code: string | null }   code: Qiskit, defines build(**params)
 *   cases: { id, visible: boolean, params }[]   exactly one visible; hidden cases only on parameterised challenges
 *   solution(params) -> QuirkCircuit            hidden reference, measurement free, simulates with qubits(params)
 *   expected(params) -> Bits                    outcome checks only; highest listed wire leftmost
 *
 * Conventions: wire 0 is the least significant bit; outcome bit strings put the highest wire leftmost;
 * prompts have no raw Unicode kets. Tolerances, hidden cases and references need human review
 * before publishing (.ccgu/plan/backend.md, human checkpoint 5).
 */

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

/** Controlled-Z between wires a (control) and b (target). */
const cz = (a, b) => column({ [a]: "•", [b]: "Z" });

const visible = (params) => ({ id: "visible", visible: true, params });
const hidden = (id, params) => ({ id, visible: false, params });

const NON_PRIMITIVE = ["Swap", "QFT*", "QFT†*", "inc*", "dec*", "+=A*", "-=A*", "inputA*"];

const CHALLENGES = [
  {
    id: "prepare-minus",
    moduleId: "qubits",
    title: "Prepare the minus state",
    difficulty: "intro",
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
    starter: {
      circuit: { cols: [], init: zeros(1) },
      code: [
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(1)",
        "    # TODO: prepare (|0> - |1>) / sqrt(2) starting from |0>",
        "    return qc",
        "",
      ].join("\n"),
    },
    cases: [visible({})],
    solution: () => ({ cols: [["X"], ["H"]] }),
  },

  {
    id: "z-from-hx",
    moduleId: "gates",
    title: "Build Z from H and X",
    difficulty: "core",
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
    starter: {
      circuit: { cols: [], init: zeros(1) },
      code: [
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(1)",
        "    # TODO: only qc.h(0) and qc.x(0) are allowed; the result must equal Z",
        "    return qc",
        "",
      ].join("\n"),
    },
    cases: [visible({})],
    solution: () => ({ cols: [["H"], ["X"], ["H"]] }),
  },

  {
    id: "uniform-3",
    moduleId: "superposition",
    title: "Uniform superposition on 3 qubits",
    difficulty: "intro",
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
    starter: {
      circuit: { cols: [], init: zeros(3) },
      code: [
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(3)",
        "    # TODO: reach the uniform superposition over all 8 basis states",
        "    return qc",
        "",
      ].join("\n"),
    },
    cases: [visible({})],
    solution: () => ({ cols: [allWires("H", range(3))] }),
  },

  {
    id: "bell-phi-plus",
    moduleId: "entanglement",
    title: "Create a Bell pair",
    difficulty: "core",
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
    starter: {
      circuit: { cols: [], init: zeros(2) },
      code: [
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(2)",
        "    # TODO: prepare (|00> + |11>) / sqrt(2)",
        "    return qc",
        "",
      ].join("\n"),
    },
    cases: [visible({})],
    solution: () => ({ cols: [["H"], ["•", "X"]] }),
  },

  {
    id: "quarter-one",
    moduleId: "measurement",
    title: "A quarter chance of 1",
    difficulty: "core",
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
    starter: {
      circuit: { cols: [], init: zeros(1) },
      code: [
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(1)",
        "    # TODO: make P(1) = 0.25. Angles are in radians: qc.ry(theta, 0)",
        "    return qc",
        "",
      ].join("\n"),
    },
    cases: [visible({})],
    solution: () => ({ cols: [[{ id: "Ryft", arg: "pi/3" }]] }),
  },

  {
    id: "dj-mask",
    moduleId: "deutsch-jozsa",
    title: "Deutsch-Jozsa with a parity oracle",
    difficulty: "core",
    prompt: [
      "Implement the Deutsch-Jozsa algorithm for the oracle",
      "",
      "$$f(x) = \\text{mask} \\cdot x \\bmod 2$$",
      "",
      "on $n$ input wires (wires $0$ to $n-1$) plus one ancilla (wire $n$). The oracle flips the ancilla when $f(x) = 1$, so it is a CNOT from each input wire where the mask bit is 1. Bit $i$ of the mask belongs to wire $i$. A mask of 0 is the constant function 0.",
      "",
      "Your circuit must leave the input register in the state the algorithm predicts, with probability at least $0.99$. Do not measure. Your code is run on several other `n` and `mask` values, so build the oracle from the parameters.",
      "",
      "The visible case is $n = 2$, $\\text{mask} = 3$.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: ({ n }) => n + 1,
    checkType: "outcome",
    check: ({ n }) => ({ wires: range(n), minProbability: 0.99 }),
    forbiddenGates: [],
    maxGates: null,
    starter: {
      circuit: { cols: [], init: zeros(3) },
      code: [
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build(n, mask):",
        "    # wires 0..n-1: input register, wire n: ancilla",
        "    qc = QuantumCircuit(n + 1)",
        "    # TODO: prepare the ancilla, put the inputs in superposition,",
        "    # add the oracle (CNOT from wire i to wire n when bit i of mask is 1),",
        "    # then undo the superposition on the inputs",
        "    return qc",
        "",
      ].join("\n"),
    },
    cases: [
      visible({ n: 2, mask: 3 }),
      hidden("h1", { n: 3, mask: 5 }),
      hidden("h2", { n: 3, mask: 0 }),
      hidden("h3", { n: 4, mask: 9 }),
    ],
    expected: ({ n, mask }) => bitsOf(mask, n),
    solution: ({ n, mask }) => {
      const cols = [[...Array(n).fill(E), "X"], allWires("H", range(n + 1))];
      for (let i = 0; i < n; i++) {
        if ((mask >> i) & 1) cols.push(column({ [i]: "•", [n]: "X" }));
      }
      cols.push(allWires("H", range(n)));
      return { cols };
    },
  },

  {
    id: "bv-secret",
    moduleId: "bernstein-vazirani",
    title: "Recover a hidden string",
    difficulty: "core",
    prompt: [
      "Implement the Bernstein-Vazirani algorithm for a hidden string $s$ and the oracle",
      "",
      "$$f(x) = s \\cdot x \\bmod 2$$",
      "",
      "The secret is a bit string whose last character belongs to wire 0, so `101` means wires 0 and 2 are 1. Use one input wire per secret bit (wires $0$ to $n-1$) and one ancilla (wire $n$). The oracle is a CNOT from each input wire whose secret bit is 1 to the ancilla.",
      "",
      "After your circuit, reading the input wires must give the secret with probability at least $0.99$. Do not measure. Your code is run on other secrets too, so build the oracle from the `secret` argument.",
      "",
      "The visible case is `secret = \"101\"`.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: ({ secret }) => secret.length + 1,
    checkType: "outcome",
    check: ({ secret }) => ({ wires: range(secret.length), minProbability: 0.99 }),
    forbiddenGates: [],
    maxGates: null,
    starter: {
      circuit: { cols: [], init: zeros(4) },
      code: [
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build(secret):",
        "    # secret is a string such as \"101\"; its last character is bit 0",
        "    n = len(secret)",
        "    qc = QuantumCircuit(n + 1)  # wires 0..n-1: inputs, wire n: ancilla",
        "    # TODO: prepare the ancilla, put the inputs in superposition,",
        "    # add one CNOT to the ancilla per 1 in the secret,",
        "    # then undo the superposition on the inputs",
        "    return qc",
        "",
      ].join("\n"),
    },
    cases: [
      visible({ secret: "101" }),
      hidden("h1", { secret: "0110" }),
      hidden("h2", { secret: "11011" }),
    ],
    expected: ({ secret }) => secret,
    solution: ({ secret }) => {
      const n = secret.length;
      const cols = [[...Array(n).fill(E), "X"], allWires("H", range(n + 1))];
      for (let i = 0; i < n; i++) {
        if (secret[n - 1 - i] === "1") cols.push(column({ [i]: "•", [n]: "X" }));
      }
      cols.push(allWires("H", range(n)));
      return { cols };
    },
  },

  {
    id: "grover-2q",
    moduleId: "grover",
    title: "Grover search on two qubits",
    difficulty: "stretch",
    prompt: [
      "Run Grover search on two qubits to find a marked basis state $|m\\rangle$ among the four states $|00\\rangle, |01\\rangle, |10\\rangle, |11\\rangle$.",
      "",
      "Build the uniform superposition, one oracle that flips the sign of $|m\\rangle$, and one diffusion step. With four items, one iteration finds the marked state with probability 1.",
      "",
      "The marked state is given as an integer `marked` from 0 to 3, so `marked = 2` means the state with wire 1 equal to 1 and wire 0 equal to 0. Your circuit must end in the marked state with probability at least $0.99$. Do not measure. Your code is run on the other marked states too.",
      "",
      "The visible case is `marked = 2`.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: () => 2,
    checkType: "outcome",
    check: () => ({ wires: [0, 1], minProbability: 0.99 }),
    forbiddenGates: [],
    maxGates: 30,
    starter: {
      circuit: { cols: [], init: zeros(2) },
      code: [
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build(marked):",
        "    qc = QuantumCircuit(2)",
        "    # TODO: uniform superposition, oracle that flips the sign of |marked>,",
        "    # then the diffusion operator (inversion about the mean)",
        "    return qc",
        "",
      ].join("\n"),
    },
    cases: [
      visible({ marked: 2 }),
      hidden("h1", { marked: 0 }),
      hidden("h2", { marked: 1 }),
      hidden("h3", { marked: 3 }),
    ],
    expected: ({ marked }) => bitsOf(marked, 2),
    solution: ({ marked }) => {
      const zeroWires = range(2).filter((w) => !((marked >> w) & 1));
      const flips = zeroWires.length ? [allWires("X", zeroWires)] : [];
      return {
        cols: [
          allWires("H", range(2)),
          // oracle: phase flip on |marked>
          ...flips, cz(0, 1), ...flips.map((c) => [...c]),
          // diffusion: H, X, CZ, X, H on both wires
          allWires("H", range(2)), allWires("X", range(2)), cz(0, 1), allWires("X", range(2)), allWires("H", range(2)),
        ],
      };
    },
  },

  {
    id: "qft-3",
    moduleId: "qft",
    title: "Build the QFT on 3 qubits",
    difficulty: "stretch",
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
    starter: {
      circuit: { cols: [], init: zeros(3) },
      code: [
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
        "",
      ].join("\n"),
    },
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
    title: "Estimate the phase of T",
    difficulty: "stretch",
    prompt: [
      "Run quantum phase estimation for the T gate with three counting qubits (wires 0 to 2) and the target qubit on wire 3.",
      "",
      "The T gate has eigenstate $|1\\rangle$ with eigenvalue $e^{i\\pi/4} = e^{2\\pi i \\varphi}$, so $\\varphi = 1/8$. With three counting qubits the counting register should read $001$ (wire 0 is the least significant bit).",
      "",
      "Prepare the target in $|1\\rangle$, put the counting wires in superposition, apply controlled-$T^{2^k}$ from counting wire $k$, then the inverse QFT on wires 0 to 2. The probability of reading $001$ on wires 0 to 2 must be at least $0.99$. Do not measure.",
    ].join("\n"),
    kinds: ["circuit", "code"],
    qubits: () => 4,
    checkType: "outcome",
    check: () => ({ wires: [0, 1, 2], minProbability: 0.99 }),
    forbiddenGates: [],
    maxGates: null,
    starter: {
      circuit: { cols: [], init: zeros(4) },
      code: [
        "import math",
        "",
        "from qiskit import QuantumCircuit",
        "",
        "",
        "def build():",
        "    qc = QuantumCircuit(4)  # wires 0..2: counting, wire 3: target",
        "    # TODO: target to |1>, H on the counting wires,",
        "    # controlled phases from each counting wire onto wire 3,",
        "    # then the inverse QFT on wires 0..2",
        "    return qc",
        "",
      ].join("\n"),
    },
    cases: [visible({})],
    expected: () => "001",
    solution: () => ({
      cols: [
        [E, E, E, "X"],
        allWires("H", range(3)),
        ["•", E, E, "Z^¼"],
        [E, "•", E, "Z^½"],
        [E, E, "•", "Z"],
        ["QFT†3"],
      ],
    }),
  },
];

module.exports = { CHALLENGES };
