import type { Lesson } from "../types";
import type { GateEntry } from "../../lib/circuit-builder/types";

// Wire 0 is the rightmost bit of every basis label. Marked item of lesson 3: 101 (wire 0 = 1, wire 1 = 0, wire 2 = 1).
const GROVER_3Q_ITERATION: GateEntry[][] = [
  [1, "X"],
  ["•", "•", "Z"],
  [1, "X"],
  ["H", "H", "H"],
  ["X", "X", "X"],
  ["•", "•", "Z"],
  ["X", "X", "X"],
  ["H", "H", "H"],
];

export const LESSONS: Lesson[] = [
  {
    id: "grover/amplitude-amplification",
    moduleId: "grover",
    title: "Amplitude amplification",
    summary: "See a search as two reflections that rotate the state by 2 theta per step.",
    minutes: 13,
    objectives: [
      "State the search problem and the query model Grover's algorithm works in.",
      "Write the start state in the basis of the marked state and the unmarked rest, and find the angle $\\theta$.",
      "Show that the oracle and the diffuser are reflections and that together they rotate by $2\\theta$.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`Unstructured search asks for one item $w$ among $N$ items, where the only way to learn anything is to ask an oracle "is this item $w$?". A classical program needs about $N/2$ oracle calls on average and up to $N$ in the worst case. Grover's algorithm uses about $\sqrt{N}$ calls. That is a quadratic saving, not an exponential one, and it only applies to this query model: if you can exploit structure in the data, a classical method may do better.

Take $N = 2^n$ items labelled by $n$-bit strings (wire 0 is the rightmost bit). Start in the uniform superposition $|s\rangle = N^{-1/2}\sum_x |x\rangle$, which $H^{\otimes n}$ builds from $|0\ldots0\rangle$. Let $|r\rangle$ be the uniform superposition over the $N-1$ unmarked items. Then $|s\rangle$ lives in the plane spanned by $|w\rangle$ and $|r\rangle$:`,
      },
      {
        kind: "math",
        tex: String.raw`|s\rangle = \sin\theta\,|w\rangle + \cos\theta\,|r\rangle, \qquad \sin\theta = \langle w|s\rangle = \frac{1}{\sqrt{N}}`,
        caption: "The marked state has amplitude 1/sqrt(N) in the start state, so theta is small for large N.",
      },
      {
        kind: "text",
        md: String.raw`Each Grover iteration applies two reflections. The oracle $O$ flips the sign of the marked amplitude and leaves everything else alone, $O = I - 2|w\rangle\langle w|$. In the plane this is a reflection about the axis $|r\rangle$. The diffuser $D = 2|s\rangle\langle s| - I$ is a reflection about $|s\rangle$.

Two reflections compose to a rotation by twice the angle between their axes. The axes $|r\rangle$ and $|s\rangle$ are an angle $\theta$ apart, so one iteration $DO$ rotates the state by $2\theta$ towards $|w\rangle$. After $k$ iterations the angle from $|r\rangle$ is $(2k+1)\theta$, so
$$P(\text{marked}) = \sin^2\big((2k+1)\theta\big).$$

The circuit below builds $|s\rangle$ on two qubits and then applies the oracle for marked item $|11\rangle$ as a controlled-Z, which flips the sign of $|11\rangle$ only.

One caution on honesty about cost: the saving counts oracle calls, not total gates. Each diffuser also costs gates that grow with $n$, so the $\sqrt{N}$ figure is a statement about queries.`,
      },
      {
        kind: "callout",
        tone: "note",
        title: "Oracle as a phase flip",
        md: String.raw`A bit-flip oracle $|x\rangle|y\rangle \to |x\rangle|y \oplus f(x)\rangle$ with its ancilla prepared in $|-\rangle$ acts as $|x\rangle \to (-1)^{f(x)}|x\rangle$ by phase kickback. Here we skip the ancilla and write that phase flip directly. For marked $|11\rangle$ it is exactly a controlled-Z.`,
      },
      {
        kind: "circuit",
        id: "uniform-then-oracle",
        title: "Uniform state, then the oracle",
        qubits: 2,
        circuit: { cols: [["H", "H"], ["•", "Z"]] },
        expect: { "00": 0.25, "01": 0.25, "10": 0.25, "11": 0.25 },
        md: String.raw`By hand: after $H\otimes H$ every amplitude is $1/2$. The controlled-Z changes the amplitude of $|11\rangle$ to $-1/2$ and nothing else. Probabilities are squared magnitudes, so all four stay at $0.25$. The oracle changed only a phase, which a measurement cannot see. The diffuser in the next lesson turns that sign into a probability.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`For $N = 16$ items, what is $\sin\theta$?`,
        choices: [
          { id: "a", text: "1/16" },
          { id: "b", text: "1/4" },
          { id: "c", text: "1/2" },
        ],
        answer: "b",
        explanation: String.raw`$\sin\theta = 1/\sqrt{N} = 1/\sqrt{16} = 1/4$.`,
      },
      {
        id: "q2",
        prompt: "Why does measuring right after the oracle show no change in the probabilities?",
        choices: [
          { id: "a", text: "The oracle only changes the sign of one amplitude, and probabilities depend on magnitudes." },
          { id: "b", text: "The oracle is the identity on the uniform state." },
          { id: "c", text: "Measurement always gives a uniform result." },
        ],
        answer: "a",
        explanation: String.raw`A sign flip changes $1/2$ to $-1/2$, and $|-1/2|^2 = |1/2|^2 = 0.25$. The state did change, but only in a phase.`,
      },
    ],
    recap: [
      String.raw`The start state is $\sin\theta|w\rangle + \cos\theta|r\rangle$ with $\sin\theta = 1/\sqrt{N}$.`,
      String.raw`The oracle reflects about $|r\rangle$, the diffuser reflects about $|s\rangle$, and together they rotate by $2\theta$.`,
      String.raw`After $k$ iterations the success probability is $\sin^2((2k+1)\theta)$; the oracle alone changes only a phase.`,
    ],
  },
  {
    id: "grover/two-qubit-search",
    moduleId: "grover",
    title: "Grover on two qubits",
    summary: "Build the oracle and diffuser for N = 4 and find the marked item in one step.",
    minutes: 12,
    objectives: [
      "Build the oracle and the diffuser as circuits for two qubits.",
      "Trace the amplitudes through one iteration by hand.",
      "Explain why one iteration is exact when $N = 4$.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`With $N = 4$ we have $\sin\theta = 1/2$, so $\theta = 30^\circ$. One iteration rotates by $2\theta = 60^\circ$ and the angle from $|r\rangle$ becomes $3\theta = 90^\circ$. That is exactly the marked state, so $P = \sin^2(90^\circ) = 1$. Two qubits are the one case where a single Grover step finds the answer with certainty.

The oracle for marked item $|11\rangle$ is a controlled-Z: it multiplies $|11\rangle$ by $-1$. For another marked item you would sandwich the controlled-Z between $X$ gates on the wires where that item has a 0.

The diffuser $2|s\rangle\langle s| - I$ is built by conjugating a reflection about $|0\ldots0\rangle$ with Hadamards. Apply $H$ on every wire, then $X$ on every wire, then a controlled-Z, then $X$ and $H$ again. The $X$ gates move $|00\rangle$ to $|11\rangle$ so the controlled-Z flips the sign of $|00\rangle$, giving $I - 2|0\rangle\langle 0|$ in the Hadamard basis. That equals $-(2|s\rangle\langle s| - I)$, which differs from the diffuser by a global sign and so gives the same probabilities.`,
      },
      {
        kind: "math",
        tex: String.raw`\tfrac12(1,1,1,-1) \;\xrightarrow{\;a \,\mapsto\, 2\bar a - a\;}\; (0,0,0,1), \qquad \bar a = \tfrac14`,
        caption: "Amplitudes of |00>, |01>, |10>, |11> after the oracle, then after inversion about their mean.",
      },
      {
        kind: "text",
        md: String.raw`Follow the amplitudes. After $H\otimes H$ they are $(\tfrac12,\tfrac12,\tfrac12,\tfrac12)$ in the order $|00\rangle,|01\rangle,|10\rangle,|11\rangle$. The oracle gives $(\tfrac12,\tfrac12,\tfrac12,-\tfrac12)$, whose mean is $\bar a = \tfrac14$. The diffuser replaces each amplitude $a$ by $2\bar a - a$ (inversion about the mean): $2\cdot\tfrac14 - \tfrac12 = 0$ for the three unmarked items and $2\cdot\tfrac14 + \tfrac12 = 1$ for $|11\rangle$. The whole search used one oracle call. A classical program that checks items one at a time needs up to three calls to be sure among four items, so even here the comparison is small. The point of the example is the mechanism, which the next lesson scales up.`,
      },
      {
        kind: "callout",
        tone: "warning",
        title: "Do not generalise this step count",
        md: String.raw`Exactness after one iteration is special to $N = 4$. For larger $N$ the angle $\theta$ does not divide $90^\circ$ evenly, so the success probability is high but not 1. The next lesson counts iterations.`,
      },
      {
        kind: "circuit",
        id: "grover-2q",
        title: "One Grover iteration, marked item 11",
        qubits: 2,
        circuit: {
          cols: [
            ["H", "H"],
            ["•", "Z"],
            ["H", "H"],
            ["X", "X"],
            ["•", "Z"],
            ["X", "X"],
            ["H", "H"],
          ],
        },
        expect: { "11": 1 },
        md: String.raw`Columns 1 to 2 are state preparation and the oracle, columns 3 to 7 are the diffuser. By the inversion-about-the-mean step above, the final amplitudes are $(0,0,0,\pm 1)$, so the only outcome is $|11\rangle$ with probability 1. Change the marked item by adding $X$ gates around the oracle and watch the answer move.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: "After the oracle and before the diffuser, the amplitudes of |00>, |01>, |10>, |11> are:",
        choices: [
          { id: "a", text: "1/2, 1/2, 1/2, -1/2" },
          { id: "b", text: "0, 0, 0, 1" },
          { id: "c", text: "1/2, 1/2, 1/2, 1/2" },
        ],
        answer: "a",
        explanation: String.raw`The oracle only flips the sign of the marked amplitude. The inversion about the mean comes afterwards and produces $(0,0,0,1)$.`,
      },
      {
        id: "q2",
        prompt: "What does the diffuser do to an amplitude a, given the mean amplitude m?",
        choices: [
          { id: "a", text: "Replaces a with a + m." },
          { id: "b", text: "Replaces a with 2m - a." },
          { id: "c", text: "Replaces a with -a." },
        ],
        answer: "b",
        explanation: String.raw`The diffuser $2|s\rangle\langle s| - I$ is inversion about the mean: $a \mapsto 2m - a$.`,
      },
      {
        id: "q3",
        prompt: "Why is one iteration exact for N = 4?",
        choices: [
          { id: "a", text: String.raw`$3\theta = 90^\circ$ when $\sin\theta = 1/2$.` },
          { id: "b", text: "Two qubits cannot be entangled." },
          { id: "c", text: "The diffuser removes all unmarked states by definition." },
        ],
        answer: "a",
        explanation: String.raw`$\theta = 30^\circ$ and one iteration reaches $(2\cdot 1 + 1)\theta = 90^\circ$, the marked state.`,
      },
    ],
    recap: [
      String.raw`The oracle is a controlled-Z for the marked item; the diffuser is $H$, $X$, controlled-Z, $X$, $H$ on every wire.`,
      String.raw`The diffuser inverts amplitudes about their mean, so a lone negative amplitude becomes large.`,
      String.raw`For $N = 4$ one iteration gives the marked item with probability 1, using one oracle call.`,
    ],
  },
  {
    id: "grover/iterations",
    moduleId: "grover",
    title: "How many iterations",
    summary: "Choose k near (pi/4) sqrt(N) and see how over-rotation lowers success.",
    minutes: 14,
    objectives: [
      "Derive the iteration count $k \\approx (\\pi/4)\\sqrt{N}$.",
      "Compute the success probability $\\sin^2((2k+1)\\theta)$ for $N = 8$.",
      "Explain what a third iteration does for $N = 8$.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The success probability after $k$ iterations is $\sin^2((2k+1)\theta)$, which is largest when $(2k+1)\theta$ is close to $\pi/2$. Solving gives $k \approx \pi/(4\theta) - 1/2$. For large $N$ we have $\theta \approx 1/\sqrt{N}$, so $k \approx (\pi/4)\sqrt{N}$. The number of oracle calls grows as $\sqrt{N}$, against about $N/2$ for classical guessing.`,
      },
      {
        kind: "math",
        tex: String.raw`k \approx \frac{\pi}{4\theta} - \frac12 \approx \frac{\pi}{4}\sqrt{N}, \qquad P_k = \sin^2\big((2k+1)\theta\big)`,
        caption: "Iteration count and success probability.",
      },
      {
        kind: "text",
        md: String.raw`Take $n = 3$, so $N = 8$ and $\sin^2\theta = 1/8$. Then $(\pi/4)\sqrt{8} \approx 2.22$, so use $k = 2$. Write $s = \sin\theta$. The triple-angle and quintuple-angle formulas give $\sin 3\theta = s(3 - 4s^2) = 2.5\,s$ and $\sin 5\theta = s(5 - 20s^2 + 16s^4) = s(5 - 2.5 + 0.25) = 2.75\,s$. Squaring and using $s^2 = 1/8$:
$$P_1 = \frac{6.25}{8} = 0.78125, \qquad P_2 = \frac{7.5625}{8} = 0.9453125.$$

The remaining probability $1 - 0.9453125$ is shared equally by the seven unmarked items, about $0.0078$ each. The circuit below marks $|101\rangle$ (wire 0 is the rightmost bit, so wires 0 and 2 hold 1). The oracle is a doubly-controlled Z, written with two controls and a $Z$, wrapped in $X$ gates on wire 1 because that bit of the marked item is 0. The diffuser is the same $H$, $X$, doubly-controlled Z, $X$, $H$ pattern as before, now on three wires. The circuit repeats the oracle and diffuser pair twice after the initial Hadamards. Read the result as a measured probability, not a guarantee: even a noise-free sampler returns a wrong item in about 5.5 percent of shots.`,
      },
      {
        kind: "callout",
        tone: "warning",
        title: "More iterations can make it worse",
        md: String.raw`The state keeps rotating past the marked state. A third iteration reaches $7\theta \approx 145^\circ$, beyond $90^\circ$, and $\sin 7\theta = 1.625\,s$ gives $P_3 = 2.640625/8 \approx 0.330$. Success falls from $0.945$ to $0.330$. Grover's algorithm needs the right $k$, which depends on knowing how many items are marked. If $M$ items are marked, $\sin\theta = \sqrt{M/N}$ and the best $k$ shrinks accordingly.`,
      },
      {
        kind: "circuit",
        id: "grover-3q",
        title: "Two Grover iterations, marked item 101",
        qubits: 3,
        circuit: { cols: [["H", "H", "H"], ...GROVER_3Q_ITERATION, ...GROVER_3Q_ITERATION] },
        expect: {
          "000": 0.008,
          "001": 0.008,
          "010": 0.008,
          "011": 0.008,
          "100": 0.008,
          "101": 0.945,
          "110": 0.008,
          "111": 0.008,
        },
        md: String.raw`By hand, $P(101) = \sin^2(5\theta) = 0.9453125$, which rounds to $0.945$. Each of the other seven outcomes has $(1 - 0.9453125)/7 = 0.0078125$, which rounds to $0.008$. Add a third copy of the iteration in the lab and the marked probability drops to about $0.330$.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: "For N = 8, how many Grover iterations are best?",
        choices: [
          { id: "a", text: "1" },
          { id: "b", text: "2" },
          { id: "c", text: "3" },
        ],
        answer: "b",
        explanation: String.raw`$(\pi/4)\sqrt{8} \approx 2.22$, and $P_2 = 0.945$ beats $P_1 = 0.781$ and $P_3 = 0.330$.`,
      },
      {
        id: "q2",
        prompt: "What happens to the success probability if you iterate far past the best k?",
        choices: [
          { id: "a", text: "It keeps increasing towards 1." },
          { id: "b", text: "It oscillates, because the state rotates past the marked state." },
          { id: "c", text: "It stays at its best value." },
        ],
        answer: "b",
        explanation: String.raw`$P_k = \sin^2((2k+1)\theta)$ is periodic in $k$, so extra iterations rotate past $90^\circ$ and the probability falls again.`,
      },
    ],
    recap: [
      String.raw`The best iteration count is $k \approx (\pi/4)\sqrt{N}$, so oracle calls grow as $\sqrt{N}$.`,
      String.raw`For $N = 8$, two iterations give $\sin^2 5\theta = 0.9453125$ and the other seven items share the remaining $0.0546875$.`,
      String.raw`A third iteration over-rotates and lowers the success probability to about $0.330$.`,
    ],
  },
];
