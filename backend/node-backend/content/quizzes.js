/**
 * Quiz content: one quiz per module, five questions q1..q5 each.
 *
 * SERVER ONLY. `answer`, `tolerance` and `explanation` must never appear in a public response;
 * grading/quiz.js (publicQuiz, gradeQuiz) is the only reader.
 *
 * Question shape:
 *   { id, type: "single" | "multi" | "numeric", concepts (1..3 taxonomy ids), prompt (Markdown + KaTeX), choices, answer, explanation, tolerance? }
 *   single:  choices [{id, text}], answer = one choice id
 *   multi:   choices [{id, text}], answer = non-empty array of choice ids (proper subset)
 *   numeric: choices = null, answer = number, tolerance > 0 (absolute)
 *
 * Conventions: no raw Unicode kets, use $|0\rangle$. Wire 0 is the least significant bit.
 * Answers and explanations need human review before publishing (see .ccgu/plan/backend.md, human checkpoint 5).
 */
const { MODULES } = require("../lib/types");

const titleOf = (id) => MODULES.find((m) => m.id === id).title;
const choices = (...texts) => texts.map((text, i) => ({ id: "abcde"[i], text }));

const single = (id, concepts, prompt, texts, answer, explanation) => ({
  id, type: "single", concepts, prompt, choices: choices(...texts), answer, explanation,
});
const multi = (id, concepts, prompt, texts, answer, explanation) => ({
  id, type: "multi", concepts, prompt, choices: choices(...texts), answer, explanation,
});
const numeric = (id, concepts, prompt, answer, tolerance, explanation) => ({
  id, type: "numeric", concepts, prompt, choices: null, answer, tolerance, explanation,
});

const quiz = (moduleId, questions) => ({ id: moduleId, moduleId, title: titleOf(moduleId), questions });

const QUIZZES = [
  quiz("qubits", [
    single(
      "q1",
      ["qubit-state"],
      "A qubit is in the state $\\alpha|0\\rangle + \\beta|1\\rangle$. Which condition must the amplitudes satisfy?",
      ["$\\alpha + \\beta = 1$", "$\\alpha = \\beta$", "$|\\alpha|^2 + |\\beta|^2 = 1$", "$\\alpha$ and $\\beta$ are real and positive"],
      "c",
      "Measurement probabilities are $|\\alpha|^2$ and $|\\beta|^2$ and must sum to 1. The amplitudes may be complex and negative.",
    ),
    numeric(
      "q2",
      ["qubit-state","born-rule"],
      "A qubit is in the state $\\frac{\\sqrt{3}}{2}|0\\rangle + \\frac{1}{2}|1\\rangle$. What is the probability of measuring 1? Answer as a decimal.",
      0.25, 0.001,
      "$P(1) = |1/2|^2 = 0.25$.",
    ),
    multi(
      "q3",
      ["qubit-state"],
      "Which of these are valid, normalised single-qubit states?",
      [
        "$\\frac{1}{\\sqrt{2}}(|0\\rangle + |1\\rangle)$",
        "$0.6|0\\rangle + 0.6|1\\rangle$",
        "$0.6|0\\rangle + 0.8i|1\\rangle$",
        "$\\frac{1}{\\sqrt{2}}(|0\\rangle - |1\\rangle)$",
      ],
      ["a", "c", "d"],
      "Check $|\\alpha|^2 + |\\beta|^2$. Option b gives $0.36 + 0.36 = 0.72$, so it is not normalised. Option c gives $0.36 + 0.64 = 1$ (the factor $i$ does not change the magnitude).",
    ),
    single(
      "q4",
      ["bloch-sphere"],
      "Where do $|0\\rangle$ and $|1\\rangle$ sit on the Bloch sphere?",
      ["Opposite points on the equator", "The same point", "The north and south poles", "On the x axis"],
      "c",
      "$|0\\rangle$ is the north pole (+z) and $|1\\rangle$ the south pole (-z). Equator states such as $|+\\rangle$ are equal superpositions.",
    ),
    numeric(
      "q5",
      ["qubit-state","multi-qubit-states"],
      "How many complex amplitudes describe a general state of 3 qubits?",
      8, 0.001,
      "$2^3 = 8$ amplitudes, one per basis state from $|000\\rangle$ to $|111\\rangle$.",
    ),
  ]),

  quiz("gates", [
    single(
      "q1",
      ["pauli-gates"],
      "Which gate maps $|0\\rangle$ to $|1\\rangle$ and $|1\\rangle$ to $|0\\rangle$?",
      ["Z", "X", "H", "S"],
      "b",
      "X is the quantum NOT gate. Z only flips the sign of $|1\\rangle$, H makes superpositions, S adds a phase of $i$ to $|1\\rangle$.",
    ),
    multi(
      "q2",
      ["pauli-gates","phase-gates","hadamard"],
      "Which of these gates are their own inverse?",
      ["H", "X", "S", "Z", "T"],
      ["a", "b", "d"],
      "$H^2 = X^2 = Z^2 = I$. S squares to Z and T squares to S, so neither is self-inverse.",
    ),
    numeric(
      "q3",
      ["phase-gates"],
      "The T gate puts a phase of $e^{i\\pi/4}$ on $|1\\rangle$. How many T gates in a row equal one Z gate?",
      4, 0.001,
      "$T^4$ puts $e^{i\\pi} = -1$ on $|1\\rangle$, which is exactly Z.",
    ),
    single(
      "q4",
      ["qubit-state","pauli-gates"],
      "Which statement about quantum gates (excluding measurement) is true?",
      [
        "They are unitary: they preserve normalisation and are reversible",
        "They collapse the state to a basis state",
        "They can copy an unknown state",
        "They always produce real amplitudes",
      ],
      "a",
      "Gates are unitary matrices. Collapse comes from measurement, and the no-cloning theorem forbids copying an unknown state.",
    ),
    single(
      "q5",
      ["hadamard","phase-gates"],
      "What does the Hadamard gate do to $|1\\rangle$?",
      ["$|+\\rangle = (|0\\rangle + |1\\rangle)/\\sqrt{2}$", "$|0\\rangle$", "$|1\\rangle$", "$|-\\rangle = (|0\\rangle - |1\\rangle)/\\sqrt{2}$"],
      "d",
      "$H|1\\rangle = (|0\\rangle - |1\\rangle)/\\sqrt{2}$. The minus sign is the relative phase that distinguishes it from $|+\\rangle$.",
    ),
  ]),

  quiz("superposition", [
    single(
      "q1",
      ["hadamard"],
      "What state results from applying H to $|0\\rangle$?",
      ["An equal superposition of $|0\\rangle$ and $|1\\rangle$ with the same sign", "$|1\\rangle$", "An equal superposition with opposite signs", "$|0\\rangle$"],
      "a",
      "$H|0\\rangle = (|0\\rangle + |1\\rangle)/\\sqrt{2} = |+\\rangle$.",
    ),
    numeric(
      "q2",
      ["multi-qubit-states","born-rule"],
      "H is applied to each of 3 qubits starting from $|000\\rangle$. What is the probability of measuring $|101\\rangle$? Answer as a decimal.",
      0.125, 0.001,
      "The state is uniform over 8 outcomes, so each has probability $1/8 = 0.125$.",
    ),
    multi(
      "q3",
      ["hadamard","born-rule"],
      "Which single-qubit states give 0 and 1 with equal probability (50% each)?",
      [
        "$|+\\rangle = (|0\\rangle + |1\\rangle)/\\sqrt{2}$",
        "$|-\\rangle = (|0\\rangle - |1\\rangle)/\\sqrt{2}$",
        "$(|0\\rangle + i|1\\rangle)/\\sqrt{2}$",
        "$|1\\rangle$",
        "$\\cos(\\pi/8)|0\\rangle + \\sin(\\pi/8)|1\\rangle$",
      ],
      ["a", "b", "c"],
      "The first three all have amplitude magnitude $1/\\sqrt{2}$. The last gives $P(0) = \\cos^2(\\pi/8) \\approx 0.85$.",
    ),
    single(
      "q4",
      ["interference","measurement-bases"],
      "If you measure $|+\\rangle$ and $|-\\rangle$ in the computational basis, how do the results differ?",
      [
        "$|+\\rangle$ always gives 0 and $|-\\rangle$ always gives 1",
        "They give identical statistics; the difference is a relative phase that only shows after another H",
        "$|-\\rangle$ gives 0 with higher probability",
        "$|+\\rangle$ gives 1 with higher probability",
      ],
      "b",
      "Both give 50/50. Applying H first turns $|+\\rangle$ into $|0\\rangle$ and $|-\\rangle$ into $|1\\rangle$, which exposes the phase.",
    ),
    single(
      "q5",
      ["hadamard","interference"],
      "What does applying H twice to $|0\\rangle$ give?",
      ["$|1\\rangle$", "$|+\\rangle$", "$|-\\rangle$", "$|0\\rangle$"],
      "d",
      "$H^2 = I$, so the state returns to $|0\\rangle$. Interference cancels the $|1\\rangle$ amplitude.",
    ),
  ]),

  quiz("entanglement", [
    single(
      "q1",
      ["tensor-products","bell-states"],
      "Which two-qubit state is entangled?",
      ["$|00\\rangle$", "$|+\\rangle|+\\rangle$", "$|01\\rangle$", "$\\frac{1}{\\sqrt{2}}(|00\\rangle + |11\\rangle)$"],
      "d",
      "The Bell state cannot be written as a product of two single-qubit states. The other three are product states.",
    ),
    numeric(
      "q2",
      ["bell-states","born-rule"],
      "Two qubits are in $(|00\\rangle + |11\\rangle)/\\sqrt{2}$ and both are measured. What is the probability that the two bits differ? Answer as a decimal.",
      0, 0.001,
      "Only $00$ and $11$ occur, each with probability 0.5. Mixed outcomes $01$ and $10$ have probability 0.",
    ),
    multi(
      "q3",
      ["cnot","bell-states"],
      "Starting from $|00\\rangle$, which circuits produce an entangled state?",
      [
        "H on wire 0, then CNOT with control wire 0 and target wire 1",
        "H on both wires",
        "X on wire 0, then CNOT with control wire 0 and target wire 1",
        "$R_y(\\pi/2)$ on wire 0, then CNOT with control wire 0 and target wire 1",
      ],
      ["a", "d"],
      "A CNOT entangles when its control is in a superposition. Option b is a product state. Option c gives $|11\\rangle$, which is also a product state.",
    ),
    single(
      "q4",
      ["bell-states"],
      "You measure one qubit of a Bell pair $(|00\\rangle + |11\\rangle)/\\sqrt{2}$ and get 1. What does a measurement of the other qubit give?",
      ["0 with certainty", "1 with certainty", "0 or 1 with equal probability", "It depends on the distance between them"],
      "b",
      "The measurement collapses the pair to $|11\\rangle$, so the partner is 1.",
    ),
    single(
      "q5",
      ["bell-states"],
      "Can entanglement alone send a message faster than light?",
      [
        "Yes, by choosing which outcome to get",
        "Yes, if the qubits are close together",
        "No: each side's results look random until compared over a classical channel",
        "Only with three or more qubits",
      ],
      "c",
      "Local outcomes are random, so no information is transmitted. Correlations only show up when the two records are compared.",
    ),
  ]),

  quiz("measurement", [
    single(
      "q1",
      ["born-rule"],
      "A qubit is in $0.6|0\\rangle + 0.8|1\\rangle$. What is the probability of measuring 1?",
      ["0.8", "0.36", "0.6", "0.64"],
      "d",
      "$P(1) = |0.8|^2 = 0.64$.",
    ),
    numeric(
      "q2",
      ["born-rule","shots-statistics"],
      "A qubit is in $\\sqrt{0.3}|0\\rangle + \\sqrt{0.7}|1\\rangle$. Over 1000 shots, how many 1 outcomes do you expect on average?",
      700, 0.5,
      "Expected count is shots times probability: $1000 \\times 0.7 = 700$.",
    ),
    multi(
      "q3",
      ["born-rule"],
      "Which statements about measurement in the computational basis are true?",
      [
        "It collapses the state to the observed basis state",
        "Measuring the same qubit again straight away gives the same result",
        "It can be undone by applying the inverse gate",
        "Outcome probabilities are the squared magnitudes of the amplitudes",
      ],
      ["a", "b", "d"],
      "Measurement is not unitary, so it cannot be reversed by a gate. The other three statements describe the Born rule and collapse.",
    ),
    single(
      "q4",
      ["shots-statistics"],
      "Why does running the same circuit for many shots give different counts each time?",
      [
        "The simulator has a bug",
        "Measurement outcomes are random, drawn with the probabilities set by the state",
        "Gates are applied in a random order",
        "The state changes between shots",
      ],
      "b",
      "Each shot prepares the same state and measures it, giving a random sample. Counts fluctuate around the expected values by roughly $\\sqrt{N p (1-p)}$.",
    ),
    single(
      "q5",
      ["born-rule","hadamard"],
      "You apply H to $|+\\rangle$ and then measure in the computational basis. What do you get?",
      ["Always 1", "Always 0", "0 or 1 with equal probability", "0 with probability 0.85"],
      "b",
      "$H|+\\rangle = |0\\rangle$, so the result is always 0. Measuring in the X basis means applying H first.",
    ),
  ]),

  quiz("deutsch-jozsa", [
    single(
      "q1",
      ["deutsch-jozsa"],
      "What does the Deutsch-Jozsa algorithm decide?",
      [
        "Whether a function is constant or balanced, with one oracle query",
        "The hidden bit string of a linear function",
        "The period of a function",
        "The marked item in an unsorted list",
      ],
      "a",
      "It distinguishes constant from balanced functions with a single query, where a deterministic classical algorithm needs up to $2^{n-1}+1$.",
    ),
    numeric(
      "q2",
      ["deutsch-jozsa"],
      "For a function on $n = 4$ input bits, how many queries does a deterministic classical algorithm need in the worst case to be certain whether it is constant or balanced?",
      9, 0.001,
      "$2^{n-1} + 1 = 2^3 + 1 = 9$. After 8 equal outputs the function could still be balanced.",
    ),
    multi(
      "q3",
      ["oracles"],
      "Which functions $f:\\{0,1\\}^2 \\to \\{0,1\\}$ are balanced?",
      [
        "$f(x) = 0$",
        "$f(x) = x_0$",
        "$f(x) = x_0 \\oplus x_1$",
        "$f(x) = x_0 \\wedge x_1$",
      ],
      ["b", "c"],
      "Balanced means exactly half of the 4 inputs give 1. The AND function gives 1 for only one input, so it is neither constant nor balanced.",
    ),
    single(
      "q4",
      ["deutsch-jozsa","interference"],
      "After the final Hadamards, the input register measures all zeros. What does this mean?",
      ["The function is balanced", "The function is constant", "The oracle failed", "The ancilla was wrong"],
      "b",
      "For a constant function the amplitudes interfere to put all probability on $|0\\ldots0\\rangle$. For a balanced function that amplitude is zero.",
    ),
    single(
      "q5",
      ["phase-kickback"],
      "Why is the ancilla prepared in $|-\\rangle$?",
      [
        "To make the circuit shorter",
        "So that the oracle turns into a phase $(-1)^{f(x)}$ on the input register (phase kickback)",
        "To entangle it with the output",
        "To measure it at the end",
      ],
      "b",
      "With the ancilla in $|-\\rangle$, the bit flip from the oracle becomes a phase $(-1)^{f(x)}$ on the inputs.",
    ),
  ]),

  quiz("bernstein-vazirani", [
    single(
      "q1",
      ["bernstein-vazirani"],
      "What does the Bernstein-Vazirani algorithm find?",
      [
        "Whether a function is balanced",
        "The period of a function",
        "The hidden string $s$ in $f(x) = s \\cdot x \\bmod 2$, with one oracle query",
        "The ground state energy of a Hamiltonian",
      ],
      "c",
      "One query is enough to read out all $n$ bits of $s$. Classically you need $n$ queries.",
    ),
    numeric(
      "q2",
      ["bernstein-vazirani"],
      "How many oracle queries does a classical algorithm need to find a 6-bit secret?",
      6, 0.001,
      "Query each unit vector $e_i$, which returns bit $s_i$. That takes $n = 6$ queries.",
    ),
    multi(
      "q3",
      ["bernstein-vazirani","cnot"],
      "Which statements about the Bernstein-Vazirani circuit are true?",
      [
        "It applies H to all input wires before the oracle",
        "The oracle is a CNOT from each input wire where the secret bit is 1 to the ancilla",
        "It must be repeated many times to be confident of the answer",
        "Measuring the input register after the final H reads out the secret directly",
      ],
      ["a", "b", "d"],
      "The result is deterministic in a noiseless run, so a single shot gives the secret.",
    ),
    single(
      "q4",
      ["bernstein-vazirani","cnot"],
      "The secret is $s = 101$ (wire 0 is the least significant bit). Which input wires get a CNOT to the ancilla?",
      ["Wire 1 only", "Wires 0 and 2", "Wires 0 and 1", "Wires 1 and 2"],
      "b",
      "Reading $101$ with wire 0 on the right, bits 0 and 2 are 1, so wires 0 and 2 control the ancilla.",
    ),
    single(
      "q5",
      ["bernstein-vazirani","deutsch-jozsa"],
      "How does the output of Bernstein-Vazirani differ from Deutsch-Jozsa?",
      [
        "Deutsch-Jozsa returns an $n$-bit string and Bernstein-Vazirani returns one bit",
        "They return the same thing",
        "Bernstein-Vazirani returns an $n$-bit string and Deutsch-Jozsa returns a constant/balanced verdict",
        "Neither uses a measurement",
      ],
      "c",
      "The two circuits look alike, but Bernstein-Vazirani reads out the whole secret while Deutsch-Jozsa only tests whether the result is all zeros.",
    ),
  ]),

  quiz("grover", [
    single(
      "q1",
      ["amplitude-amplification"],
      "How does Grover search scale for $N$ unstructured items with one marked?",
      ["$O(\\log N)$ queries", "$O(N)$ queries", "$O(N^2)$ queries", "$O(\\sqrt{N})$ queries"],
      "d",
      "Grover gives a quadratic speedup over the $O(N)$ classical search.",
    ),
    numeric(
      "q2",
      ["grover-iterations"],
      "For $N = 1024$ items with one marked, how many Grover iterations are about optimal? Use $\\frac{\\pi}{4}\\sqrt{N}$ rounded to the nearest integer.",
      25, 0.5,
      "$\\frac{\\pi}{4}\\sqrt{1024} = \\frac{\\pi}{4} \\times 32 \\approx 25.1$, so 25.",
    ),
    multi(
      "q3",
      ["amplitude-amplification","oracles"],
      "Which steps are in one Grover iteration?",
      [
        "The oracle flips the phase of the marked state",
        "The diffuser inverts all amplitudes about their mean",
        "Measure every qubit",
        "Re-prepare the uniform superposition from scratch",
      ],
      ["a", "b"],
      "Each iteration is oracle then diffusion. You measure only at the end.",
    ),
    single(
      "q4",
      ["grover-iterations"],
      "With $N = 4$ items and one marked, how many iterations give success probability 1?",
      ["0", "1", "2", "3"],
      "b",
      "$\\sin(3\\theta) = 1$ with $\\sin\\theta = 1/2$, i.e. $\\theta = \\pi/6$. One iteration gives exactly 1.",
    ),
    single(
      "q5",
      ["grover-iterations"],
      "What happens if you run too many Grover iterations?",
      [
        "The success probability keeps rising towards 1",
        "The success probability oscillates and can fall again",
        "The marked item changes",
        "Nothing, the state is stable",
      ],
      "b",
      "Each iteration rotates the state by a fixed angle. Going past the target rotates it away from the marked state.",
    ),
  ]),

  quiz("qft", [
    single(
      "q1",
      ["qft-circuit"],
      "What is the QFT on a single qubit?",
      ["The identity", "The X gate", "The Hadamard gate", "The Z gate"],
      "c",
      "With $N = 2$ the DFT matrix is $\\frac{1}{\\sqrt{2}}\\begin{pmatrix}1 & 1\\\\1 & -1\\end{pmatrix}$, which is H.",
    ),
    numeric(
      "q2",
      ["fourier-transform"],
      "The QFT on 3 qubits is applied to $|000\\rangle$. What is the magnitude of the amplitude of each basis state? Answer as a decimal.",
      0.35355, 0.001,
      "The result is the uniform superposition over $N = 8$ states, so each amplitude is $1/\\sqrt{8} \\approx 0.3536$.",
    ),
    multi(
      "q3",
      ["qft-circuit"],
      "Which gates appear in the standard QFT circuit?",
      ["Hadamard", "Controlled phase rotations", "Swaps to reverse the qubit order", "Toffoli"],
      ["a", "b", "c"],
      "The circuit is H plus controlled phases of decreasing angle on each qubit, then swaps. No Toffoli is needed.",
    ),
    single(
      "q4",
      ["qft-circuit"],
      "How does the number of gates in the QFT circuit grow with the number of qubits $n$?",
      ["$O(n^2)$", "$O(2^n)$", "$O(n)$ with no controlled gates", "$O(\\log n)$"],
      "a",
      "Qubit $j$ needs about $n - j$ controlled phases, which sums to $O(n^2)$ gates.",
    ),
    single(
      "q5",
      ["fourier-transform"],
      "What does the QFT do to a computational basis state $|x\\rangle$?",
      [
        "It leaves it unchanged",
        "It maps it to a superposition of all basis states with equal magnitude and phases $\\omega^{xy}$",
        "It maps it to $|N - x\\rangle$",
        "It measures it",
      ],
      "b",
      "$\\mathrm{QFT}|x\\rangle = \\frac{1}{\\sqrt{N}}\\sum_y \\omega^{xy}|y\\rangle$ with $\\omega = e^{2\\pi i/N}$. The input frequency is encoded in the phase pattern.",
    ),
  ]),

  quiz("qpe", [
    single(
      "q1",
      ["phase-estimation"],
      "What does quantum phase estimation estimate?",
      [
        "The eigenphase $\\varphi$ of a unitary $U$ for a given eigenvector, where $U|u\\rangle = e^{2\\pi i \\varphi}|u\\rangle$",
        "The number of qubits in a circuit",
        "The success probability of Grover search",
        "The depth of a circuit",
      ],
      "a",
      "QPE writes an approximation of $\\varphi$ into a counting register.",
    ),
    numeric(
      "q2",
      ["qpe-precision"],
      "A unitary has eigenphase $\\varphi = 0.375$. With 3 counting qubits, which integer $y$ is read out (with $\\varphi \\approx y/8$)?",
      3, 0.001,
      "$0.375 \\times 8 = 3$, so the register reads 3, which is $011$ in binary.",
    ),
    multi(
      "q3",
      ["phase-estimation","phase-kickback"],
      "Which statements about QPE are true?",
      [
        "The counting register starts in a uniform superposition made with H gates",
        "It applies controlled-$U^{2^k}$ with counting qubit $k$ as control",
        "A single sharp outcome needs the target register to be in an eigenstate of $U$",
        "It finishes with a forward QFT on the counting register",
      ],
      ["a", "b", "c"],
      "The last step is the inverse QFT, not the forward one.",
    ),
    single(
      "q4",
      ["qpe-precision"],
      "What does adding one more counting qubit do?",
      [
        "It doubles the phase resolution",
        "It halves the phase resolution",
        "It has no effect on precision",
        "It changes the eigenvector",
      ],
      "a",
      "With $t$ counting qubits the phase is resolved in steps of $1/2^t$, so each extra qubit halves the step.",
    ),
    single(
      "q5",
      ["phase-estimation","phase-gates"],
      "The T gate has eigenstate $|1\\rangle$ with eigenvalue $e^{i\\pi/4}$. What is $\\varphi$ in $e^{2\\pi i \\varphi}$?",
      ["$1/4$", "$1/8$", "$1/16$", "$1/2$"],
      "b",
      "$e^{i\\pi/4} = e^{2\\pi i/8}$, so $\\varphi = 1/8$.",
    ),
  ]),

  quiz("qaoa", [
    single(
      "q1",
      ["qaoa-layers"],
      "What is QAOA?",
      [
        "A hybrid quantum-classical variational algorithm for combinatorial optimisation",
        "A quantum error-correcting code",
        "A way to factor integers",
        "A fault-tolerant compiler",
      ],
      "a",
      "A parameterised circuit is run on the quantum side while a classical optimiser tunes its parameters.",
    ),
    numeric(
      "q2",
      ["maxcut-cost"],
      "What is the largest cut for MaxCut on a triangle (3 vertices, 3 edges)?",
      2, 0.001,
      "Any split puts two vertices on one side and one on the other, which cuts exactly 2 of the 3 edges.",
    ),
    multi(
      "q3",
      ["qaoa-layers","maxcut-cost"],
      "Which statements about QAOA are true?",
      [
        "It applies a cost unitary $e^{-i\\gamma H_C}$",
        "It applies a mixer unitary built from X rotations",
        "A classical optimiser tunes $\\gamma$ and $\\beta$ between runs",
        "At depth $p = 1$ it is guaranteed to find the optimum",
      ],
      ["a", "b", "c"],
      "Depth 1 gives only a modest approximation guarantee in general. More layers can help.",
    ),
    single(
      "q4",
      ["qaoa-layers"],
      "What is the usual initial state of QAOA?",
      ["$|0\\rangle^{\\otimes n}$", "$|+\\rangle^{\\otimes n}$", "$|1\\rangle^{\\otimes n}$", "A random Bell pair"],
      "b",
      "H on every qubit gives the uniform superposition over all candidate solutions.",
    ),
    single(
      "q5",
      ["qaoa-layers"],
      "What does increasing the depth $p$ typically do?",
      [
        "It can improve solution quality but needs more gates and parameters",
        "It always reduces circuit depth",
        "It removes the need for a classical optimiser",
        "It makes the cost function simpler",
      ],
      "a",
      "More layers give a richer ansatz, with the price of deeper circuits and a harder classical optimisation.",
    ),
  ]),

  quiz("vqe", [
    single(
      "q1",
      ["ansatz-optimizer"],
      "What does VQE estimate?",
      [
        "The factors of an integer",
        "The ground-state energy of a Hamiltonian, using the variational principle",
        "The period of a function",
        "The number of marked items",
      ],
      "b",
      "VQE minimises the measured energy $\\langle\\psi(\\theta)|H|\\psi(\\theta)\\rangle$ over the parameters $\\theta$.",
    ),
    numeric(
      "q2",
      ["variational-principle","rotation-gates"],
      "A single-qubit ansatz is $R_y(\\theta)|0\\rangle$, for which $\\langle Z\\rangle = \\cos\\theta$. What is $\\langle Z\\rangle$ at $\\theta = \\pi/3$?",
      0.5, 0.001,
      "$\\cos(\\pi/3) = 0.5$.",
    ),
    multi(
      "q3",
      ["variational-principle","ansatz-optimizer"],
      "Which statements about VQE are true?",
      [
        "Any trial state has energy at or above the ground-state energy",
        "A lower measured energy means the trial state is closer to the ground state, in general",
        "The energy is estimated from expectation values of Pauli terms",
        "The ansatz must contain the exact ground state",
      ],
      ["a", "b", "c"],
      "The ansatz only has to be expressive enough to approximate the ground state. It need not contain it exactly.",
    ),
    single(
      "q4",
      ["ansatz-optimizer"],
      "Why does VQE use a classical optimiser?",
      [
        "To apply the gates",
        "To update the circuit parameters so the measured energy decreases",
        "To correct measurement errors",
        "To choose the number of shots",
      ],
      "b",
      "The loop is: run the circuit, estimate the energy, update $\\theta$, repeat.",
    ),
    single(
      "q5",
      ["variational-principle","born-rule"],
      "For $H = 2Z$, what is the ground-state energy?",
      ["2", "0", "1", "-2"],
      "d",
      "$Z|1\\rangle = -|1\\rangle$, so $H|1\\rangle = -2|1\\rangle$. The ground state is $|1\\rangle$ with energy $-2$.",
    ),
  ]),
];

module.exports = { QUIZZES };
