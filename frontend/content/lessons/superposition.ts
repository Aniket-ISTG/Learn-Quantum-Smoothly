import type { Lesson } from "../types";

export const LESSONS: Lesson[] = [
  {
    id: "superposition/hadamard",
    moduleId: "superposition",
    title: "The Hadamard gate",
    summary: "Create |+> and |-> with H and show that applying H twice is the identity.",
    minutes: 9,
    objectives: [
      "Write the Hadamard matrix and apply it to |0> and |1>.",
      "Name the states |+> and |-> and say what each measurement gives.",
      "Show that H applied twice returns the starting state.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`A qubit state is a column of two complex numbers, written $\alpha|0\rangle + \beta|1\rangle$. Here $|0\rangle$ is the column $(1, 0)$ and $|1\rangle$ is the column $(0, 1)$, and the amplitudes $\alpha$ and $\beta$ satisfy $|\alpha|^2 + |\beta|^2 = 1$. Measuring in the computational basis gives 0 with probability $|\alpha|^2$ and 1 with probability $|\beta|^2$.

The Hadamard gate, written $H$, is the most common way to leave the definite states $|0\rangle$ and $|1\rangle$. It is the matrix below, with the factor $1/\sqrt{2}$ chosen so that it keeps states normalised.`,
      },
      {
        kind: "math",
        tex: String.raw`H = \frac{1}{\sqrt{2}}\begin{pmatrix} 1 & 1 \\ 1 & -1 \end{pmatrix}`,
        caption: "The Hadamard matrix. Each column is the image of one basis state.",
      },
      {
        kind: "text",
        md: String.raw`Multiply the matrix by the two basis columns. The first column of $H$ is the image of $|0\rangle$, the second is the image of $|1\rangle$:

$$H|0\rangle = \frac{|0\rangle + |1\rangle}{\sqrt{2}} = |+\rangle, \qquad H|1\rangle = \frac{|0\rangle - |1\rangle}{\sqrt{2}} = |-\rangle.$$

Both states have amplitudes of magnitude $1/\sqrt{2}$, so a computational-basis measurement of either gives 0 or 1 with probability $(1/\sqrt{2})^2 = 1/2$ each. The two states look identical to that measurement. They differ only in the sign of the $|1\rangle$ amplitude, and the next lessons show that this sign has physical consequences.`,
      },
      {
        kind: "callout",
        tone: "insight",
        title: "A superposition is not a coin flip",
        md: String.raw`A fair classical coin that lands heads or tails is in one definite state we do not know. The state $|+\rangle$ is one definite state: it is exactly what $H$ produces from $|0\rangle$, and applying $H$ again gives back $|0\rangle$ with certainty. A hidden classical coin cannot be undone like that.`,
      },
      {
        kind: "text",
        md: String.raw`Now apply $H$ twice. Take the first result $|+\rangle$ and apply $H$ to each term, using linearity:

$$H|+\rangle = \frac{H|0\rangle + H|1\rangle}{\sqrt{2}} = \frac{1}{2}\big(|0\rangle + |1\rangle + |0\rangle - |1\rangle\big) = |0\rangle.$$

The two $|1\rangle$ terms cancel and the two $|0\rangle$ terms add. The same steps on $|-\rangle$ give $|1\rangle$. Since this holds for both basis states, it holds for every state by linearity, so $H^2 = I$, where $I$ is the identity matrix. A gate that is its own inverse is called self-inverse.

The circuit below applies $H$ twice to a single qubit that starts in $|0\rangle$. Read it left to right: the first $H$ builds $|+\rangle$, the second undoes it. The only outcome is 0, with probability 1. Wire 0 is the rightmost bit of any basis label in this app, which does not matter yet with one qubit but will with two or more.`,
      },
      {
        kind: "circuit",
        id: "h-twice",
        title: "H twice",
        qubits: 1,
        circuit: { cols: [["H"], ["H"]] },
        expect: { "0": 1 },
        md: String.raw`By hand: $|0\rangle \to |+\rangle \to |0\rangle$. After the first $H$ the amplitudes are $(1/\sqrt{2}, 1/\sqrt{2})$. After the second, the amplitude of $|1\rangle$ is $\tfrac{1}{\sqrt{2}}\cdot\tfrac{1}{\sqrt{2}} - \tfrac{1}{\sqrt{2}}\cdot\tfrac{1}{\sqrt{2}} = 0$ and the amplitude of $|0\rangle$ is $\tfrac12 + \tfrac12 = 1$. So $P(0) = 1$. Delete one $H$ in the lab to see 0.5 and 0.5.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`What does a computational-basis measurement of $|-\rangle$ give?`,
        choices: [
          { id: "a", text: "Always 1" },
          { id: "b", text: "0 or 1, each with probability 1/2" },
          { id: "c", text: "Always 0" },
        ],
        answer: "b",
        explanation: String.raw`The amplitudes of $|-\rangle$ are $1/\sqrt{2}$ and $-1/\sqrt{2}$. Squaring the magnitudes gives $1/2$ for each outcome. The sign is invisible to this measurement.`,
      },
      {
        id: "q2",
        prompt: String.raw`A qubit starts in $|1\rangle$ and passes through $H$ twice. What is the final state?`,
        choices: [
          { id: "a", text: String.raw`$|0\rangle$` },
          { id: "b", text: String.raw`$|-\rangle$` },
          { id: "c", text: String.raw`$|1\rangle$` },
        ],
        answer: "c",
        explanation: String.raw`$H^2 = I$, so the state is unchanged. Step by step: $|1\rangle \to |-\rangle \to |1\rangle$.`,
      },
    ],
    recap: [
      String.raw`$H$ maps $|0\rangle$ to $|+\rangle$ and $|1\rangle$ to $|-\rangle$; both give 50/50 computational-basis outcomes.`,
      String.raw`The states $|+\rangle$ and $|-\rangle$ differ only by the sign of the $|1\rangle$ amplitude.`,
      String.raw`$H^2 = I$: applying $H$ twice cancels the $|1\rangle$ amplitude and restores the input.`,
    ],
  },
  {
    id: "superposition/many-qubits",
    moduleId: "superposition",
    title: "Uniform superposition",
    summary: "Write H on n qubits as a tensor product and expand it for n = 2.",
    minutes: 12,
    objectives: [
      "Write the state of two qubits as a tensor product of one-qubit states.",
      "Expand $H \\otimes H$ acting on $|00\\rangle$ term by term.",
      "State the uniform superposition over $n$ qubits and its probabilities.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`One qubit has two basis states. Two qubits have four, $|00\rangle, |01\rangle, |10\rangle, |11\rangle$, and $n$ qubits have $2^n$. A basis label is a string of bits. In this app wire 0 is the rightmost bit, so in $|10\rangle$ wire 1 holds 1 and wire 0 holds 0.

When two qubits are prepared independently, the joint state is the tensor product of the two one-qubit states. The tensor product, written $\otimes$, multiplies amplitudes: if the wire 1 qubit is $a_0|0\rangle + a_1|1\rangle$ and the wire 0 qubit is $b_0|0\rangle + b_1|1\rangle$, the pair is

$$(a_0|0\rangle + a_1|1\rangle) \otimes (b_0|0\rangle + b_1|1\rangle) = a_0b_0|00\rangle + a_0b_1|01\rangle + a_1b_0|10\rangle + a_1b_1|11\rangle.$$

Applying a gate to each qubit separately is the tensor product of the gates. Putting $H$ on both wires is the operator $H \otimes H$, also written $H^{\otimes 2}$.`,
      },
      {
        kind: "math",
        tex: String.raw`H^{\otimes 2}|00\rangle = \frac{|0\rangle + |1\rangle}{\sqrt{2}} \otimes \frac{|0\rangle + |1\rangle}{\sqrt{2}} = \frac{1}{2}\big(|00\rangle + |01\rangle + |10\rangle + |11\rangle\big)`,
        caption: "Each of the four terms has amplitude 1/2, so each outcome has probability 1/4.",
      },
      {
        kind: "text",
        md: String.raw`The expansion above uses exactly the multiplication rule: every product of two amplitudes is $\tfrac{1}{\sqrt{2}}\cdot\tfrac{1}{\sqrt{2}} = \tfrac12$. The probability of each outcome is $(1/2)^2 = 1/4$, and the four probabilities sum to 1.

The pattern continues. Starting from $n$ qubits in $|0\ldots0\rangle$ and applying $H$ to every wire gives

$$H^{\otimes n}|0\ldots0\rangle = \frac{1}{\sqrt{2^n}}\sum_{x=0}^{2^n-1}|x\rangle,$$

where $x$ runs over every $n$-bit string. This is the uniform superposition: every basis state has amplitude $1/\sqrt{2^n}$ and probability $1/2^n$. For $n = 3$ that is eight outcomes with probability $1/8 = 0.125$ each.`,
      },
      {
        kind: "callout",
        tone: "warning",
        title: "Many outcomes, one measurement",
        md: String.raw`The uniform state holds $2^n$ amplitudes at once, but one measurement returns a single $n$-bit string chosen at random. You cannot read all the amplitudes from one run. Algorithms in later modules work by arranging interference so that the outcome you want becomes likely.`,
      },
      {
        kind: "text",
        md: String.raw`The circuit below puts $H$ on three wires in a single column. Because the gates act on different wires at the same time, the column is the operator $H \otimes H \otimes H$. The result is the $n = 3$ case of the formula: eight outcomes from 000 to 111, each with probability 0.125. Check the labels in the results panel: the rightmost bit belongs to wire 0.`,
      },
      {
        kind: "circuit",
        id: "h-three-wires",
        title: "H on three wires",
        qubits: 3,
        circuit: { cols: [["H", "H", "H"]] },
        expect: {
          "000": 0.125,
          "001": 0.125,
          "010": 0.125,
          "011": 0.125,
          "100": 0.125,
          "101": 0.125,
          "110": 0.125,
          "111": 0.125,
        },
        md: String.raw`By hand: each wire contributes a factor $(|0\rangle + |1\rangle)/\sqrt{2}$. Multiplying three of them gives eight terms, each with amplitude $(1/\sqrt{2})^3 = 1/(2\sqrt{2})$. Squared, that is $1/8 = 0.125$ per outcome, and $8 \times 0.125 = 1$.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`After $H$ on all four wires of $|0000\rangle$, what is the probability of measuring 0110?`,
        choices: [
          { id: "a", text: "1/4" },
          { id: "b", text: "1/16" },
          { id: "c", text: "1/8" },
        ],
        answer: "b",
        explanation: String.raw`There are $2^4 = 16$ equally likely outcomes, so each has probability $1/16$. The amplitude is $1/4$ and its square is $1/16$.`,
      },
      {
        id: "q2",
        prompt: "How many amplitudes describe the state of 10 qubits?",
        choices: [
          { id: "a", text: "10" },
          { id: "b", text: "100" },
          { id: "c", text: "1024" },
        ],
        answer: "c",
        explanation: String.raw`A basis state exists for every 10-bit string, so there are $2^{10} = 1024$ amplitudes.`,
      },
    ],
    recap: [
      String.raw`Independent qubits combine by the tensor product, which multiplies amplitudes term by term.`,
      String.raw`$H^{\otimes n}|0\ldots0\rangle$ is the uniform superposition with amplitude $1/\sqrt{2^n}$ on every basis state.`,
      String.raw`A single measurement returns one random $n$-bit string, so the other amplitudes are not directly readable.`,
    ],
  },
  {
    id: "superposition/interference",
    moduleId: "superposition",
    title: "Interference",
    summary: "Follow amplitudes step by step to see HZH = X and tell relative phase from global phase.",
    minutes: 14,
    objectives: [
      "Follow amplitudes through $H$, $Z$, $H$ and show $HZH = X$.",
      "Explain constructive and destructive interference with amplitudes.",
      "Distinguish a relative phase from a global phase.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`Amplitudes are signed or complex numbers, and when two paths lead to the same outcome their amplitudes add before squaring. Equal amplitudes add (constructive interference); opposite amplitudes cancel (destructive interference). The Hadamard lesson used this: in $H|+\rangle$ the $|1\rangle$ terms cancelled and the $|0\rangle$ terms reinforced.

The gate $Z$ is the matrix $\mathrm{diag}(1, -1)$. It leaves $|0\rangle$ alone and flips the sign of the $|1\rangle$ amplitude: $Z|0\rangle = |0\rangle$ and $Z|1\rangle = -|1\rangle$. On its own it changes no measurement probability. Between two Hadamards it does.`,
      },
      {
        kind: "math",
        tex: String.raw`|0\rangle \xrightarrow{H} \tfrac{1}{\sqrt{2}}\big(|0\rangle + |1\rangle\big) \xrightarrow{Z} \tfrac{1}{\sqrt{2}}\big(|0\rangle - |1\rangle\big) \xrightarrow{H} |1\rangle`,
        caption: "Amplitudes of H, Z, H on |0>. The last step is worked out in the text.",
      },
      {
        kind: "text",
        md: String.raw`Work the last step slowly. Apply $H$ to $|-\rangle = (|0\rangle - |1\rangle)/\sqrt{2}$ using $H|0\rangle = (|0\rangle + |1\rangle)/\sqrt{2}$ and $H|1\rangle = (|0\rangle - |1\rangle)/\sqrt{2}$:

$$H|-\rangle = \frac{1}{2}\big[(|0\rangle + |1\rangle) - (|0\rangle - |1\rangle)\big] = \frac{1}{2}\cdot 2|1\rangle = |1\rangle.$$

This time the $|0\rangle$ terms cancel and the $|1\rangle$ terms add. The same sequence on $|1\rangle$ gives $|0\rangle$. So $HZH$ swaps $|0\rangle$ and $|1\rangle$, which is the definition of $X$: $HZH = X$. The sign flip, invisible by itself, was converted into a bit flip by changing basis.`,
      },
      {
        kind: "callout",
        tone: "note",
        title: "Relative phase versus global phase",
        md: String.raw`A phase is a factor $e^{i\varphi}$ on an amplitude. A global phase multiplies every amplitude by the same factor, for example $-(|0\rangle + |1\rangle)/\sqrt{2}$ instead of $(|0\rangle + |1\rangle)/\sqrt{2}$. Every probability is unchanged, in any later circuit, so a global phase is not physical. A relative phase multiplies only some amplitudes: the minus sign in $|-\rangle$ is relative, and $H$ turned it into a visible bit.`,
      },
      {
        kind: "text",
        md: String.raw`That is why the amplitude picture matters. A circuit is a bookkeeping of signs and magnitudes, and the algorithms in later modules, Deutsch-Jozsa, Grover and the Fourier transform, are designed so that wrong answers cancel and right answers add.

The circuit below is exactly $HZH$ on one qubit. Measuring at the end gives 1 with probability 1, not 0.5. Try replacing $Z$ with the identity in the lab to see the result flip back to 0, which confirms that the phase gate in the middle is what moves the outcome.`,
      },
      {
        kind: "circuit",
        id: "h-z-h",
        title: "H, Z, H",
        qubits: 1,
        circuit: { cols: [["H"], ["Z"], ["H"]] },
        expect: { "1": 1 },
        md: String.raw`By hand: after $H$ the amplitudes are $(\tfrac{1}{\sqrt{2}}, \tfrac{1}{\sqrt{2}})$. $Z$ makes them $(\tfrac{1}{\sqrt{2}}, -\tfrac{1}{\sqrt{2}})$. The final $H$ gives amplitude $\tfrac12 - \tfrac12 = 0$ on $|0\rangle$ and $\tfrac12 + \tfrac12 = 1$ on $|1\rangle$, so $P(1) = 1$.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`What is the probability of measuring 0 after $H$, then $Z$, then $H$ on $|0\rangle$?`,
        choices: [
          { id: "a", text: "0" },
          { id: "b", text: "1/2" },
          { id: "c", text: "1" },
        ],
        answer: "a",
        explanation: String.raw`The two amplitudes for outcome 0 are $+\tfrac12$ and $-\tfrac12$ and they cancel, so the probability is 0. All the weight sits on outcome 1.`,
      },
      {
        id: "q2",
        prompt: String.raw`Which change is a global phase?`,
        choices: [
          { id: "a", text: String.raw`$\alpha|0\rangle + \beta|1\rangle \to \alpha|0\rangle - \beta|1\rangle$` },
          { id: "b", text: String.raw`$\alpha|0\rangle + \beta|1\rangle \to -\alpha|0\rangle - \beta|1\rangle$` },
          { id: "c", text: String.raw`$\alpha|0\rangle + \beta|1\rangle \to \beta|0\rangle + \alpha|1\rangle$` },
        ],
        answer: "b",
        explanation: String.raw`Only option b multiplies both amplitudes by the same factor, $-1$. Option a changes the relative sign, and option c swaps the amplitudes.`,
      },
      {
        id: "q3",
        prompt: String.raw`Which single gate equals $HZH$?`,
        choices: [
          { id: "a", text: String.raw`$X$` },
          { id: "b", text: String.raw`$Z$` },
          { id: "c", text: String.raw`$H$` },
        ],
        answer: "a",
        explanation: String.raw`$HZH$ sends $|0\rangle$ to $|1\rangle$ and $|1\rangle$ to $|0\rangle$, which is the action of $X$.`,
      },
    ],
    recap: [
      String.raw`Amplitudes add before squaring: equal ones interfere constructively and opposite ones cancel.`,
      String.raw`$HZH = X$: a sign flip between two Hadamards becomes a bit flip.`,
      String.raw`A global phase changes no probability; a relative phase can, once interference turns it into amplitude.`,
    ],
  },
];
