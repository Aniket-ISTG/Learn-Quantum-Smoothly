import type { Lesson } from "../types";

export const LESSONS: Lesson[] = [
  {
    id: "entanglement/two-qubit-states",
    moduleId: "entanglement",
    title: "Two-qubit states",
    summary: "Fix the basis order, build product states and read labels with wire 0 on the right.",
    minutes: 10,
    objectives: [
      String.raw`Write a two-qubit state as four amplitudes in the order 00, 01, 10, 11.`,
      String.raw`Build a product state with the tensor product and read its label with wire 0 on the right.`,
      String.raw`Apply the test $c_{00}c_{11} = c_{01}c_{10}$ to decide whether a state can be a product.`,
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`One qubit has two basis states, $|0\rangle$ and $|1\rangle$. Two qubits have four: $|00\rangle$, $|01\rangle$, $|10\rangle$ and $|11\rangle$. Each label is a string of bits. This app always writes the bit of wire 1 on the left and the bit of wire 0 on the right, so $|10\rangle$ means wire 1 holds 1 and wire 0 holds 0. Read as a binary number the label is the index of the amplitude, so $|10\rangle$ is index 2. The lab's results panel and the backend use the same rule.

A general two-qubit state lists one complex amplitude $c_{xy}$ for each label $xy$, in the order 00, 01, 10, 11:

$$|\psi\rangle = c_{00}|00\rangle + c_{01}|01\rangle + c_{10}|10\rangle + c_{11}|11\rangle, \qquad \sum_{x,y} |c_{xy}|^2 = 1.$$

Measuring both wires returns the label $xy$ with probability $|c_{xy}|^2$.`,
      },
      {
        kind: "callout",
        tone: "note",
        title: "Label order is a convention",
        md: String.raw`Some textbooks put qubit 0 on the left. Here, and in Qiskit, wire 0 is the rightmost bit, so a gate on the top wire changes the last bit of the label. When you compare with another tool, check which end it calls qubit 0 before you compare any counts.`,
      },
      {
        kind: "math",
        tex: String.raw`\begin{pmatrix} a_0 \\ a_1 \end{pmatrix} \otimes \begin{pmatrix} b_0 \\ b_1 \end{pmatrix} = \begin{pmatrix} a_0 b_0 \\ a_0 b_1 \\ a_1 b_0 \\ a_1 b_1 \end{pmatrix}`,
        caption: "The tensor product multiplies every amplitude of the left factor (wire 1) by every amplitude of the right factor (wire 0).",
      },
      {
        kind: "text",
        md: String.raw`Suppose wire 1 is prepared in $a_0|0\rangle + a_1|1\rangle$ and wire 0 is prepared separately in $b_0|0\rangle + b_1|1\rangle$. The joint state is their tensor product, written with the symbol $\otimes$. The amplitude of the label $xy$ is $a_x b_y$, as the column above shows. A state that can be written this way is called a product state. For basis states the rule gives $|1\rangle \otimes |0\rangle = |10\rangle$: the left factor is wire 1, the right factor is wire 0.

Product states have a simple fingerprint. Their amplitudes satisfy $c_{00}c_{11} = a_0b_0a_1b_1 = c_{01}c_{10}$. If a state breaks this equality it cannot be a product. For example $H \otimes H$ applied to $|00\rangle$ has all four amplitudes equal to $1/2$, and $\tfrac14 = \tfrac14$, so the test passes. The next lesson meets a state where it fails.

Now the circuit. Both wires start in $|0\rangle$, so the state is $|00\rangle$, the amplitude vector $(1, 0, 0, 0)$. The single gate is $X$ on wire 1. It flips the left bit of the label and leaves wire 0 alone, so the state becomes $|10\rangle$, the vector $(0, 0, 1, 0)$. Measuring gives label 10 with probability 1.`,
      },
      {
        kind: "circuit",
        id: "x-on-wire-1",
        title: "X on wire 1",
        qubits: 2,
        circuit: { cols: [[1, "X"]] },
        expect: { "10": 1 },
        md: String.raw`By hand: wire 1 goes $|0\rangle \to X|0\rangle = |1\rangle$ and wire 0 stays $|0\rangle$, so the state is $|1\rangle \otimes |0\rangle = |10\rangle$. The only nonzero amplitude is $c_{10} = 1$, so $P(10) = 1$. Move the $X$ to wire 0 in the lab and the label becomes 01, which shows which end of the label wire 0 controls.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`Wire 1 is in $|+\rangle = (|0\rangle + |1\rangle)/\sqrt{2}$ and wire 0 is in $|0\rangle$. Which labels can a measurement return?`,
        choices: [
          { id: "a", text: String.raw`$|00\rangle$ and $|10\rangle$, each with probability 1/2` },
          { id: "b", text: String.raw`$|00\rangle$ and $|01\rangle$, each with probability 1/2` },
          { id: "c", text: String.raw`$|00\rangle$ and $|11\rangle$, each with probability 1/2` },
        ],
        answer: "a",
        explanation: String.raw`The amplitude of the label $xy$ is $a_x b_y$ with $x$ from wire 1 and $y$ from wire 0. Wire 0 is always 0, so the right bit stays 0 and only the left bit varies.`,
      },
      {
        id: "q2",
        prompt: String.raw`A state has $c_{00} = c_{11} = 0$ and $c_{01} = c_{10} = 1/\sqrt{2}$. Can it be a product state?`,
        choices: [
          { id: "a", text: "Yes, because the probabilities sum to 1" },
          { id: "b", text: "No, because $c_{00}c_{11} = 0$ but $c_{01}c_{10} = 1/2$" },
          { id: "c", text: "Yes, because $c_{01} = c_{10}$" },
        ],
        answer: "b",
        explanation: String.raw`Every product state has $c_{00}c_{11} = c_{01}c_{10}$. Here the left side is 0 and the right side is $1/2$, so no pair of single-qubit states produces it.`,
      },
      {
        id: "q3",
        prompt: String.raw`In this app, which basis state has wire 0 equal to 1 and wire 1 equal to 0?`,
        choices: [
          { id: "a", text: String.raw`$|10\rangle$` },
          { id: "b", text: String.raw`$|01\rangle$` },
          { id: "c", text: String.raw`$|11\rangle$` },
        ],
        answer: "b",
        explanation: String.raw`Wire 0 is the rightmost bit, so wire 0 holding 1 and wire 1 holding 0 is written $|01\rangle$.`,
      },
    ],
    recap: [
      String.raw`Two-qubit labels put wire 1 on the left and wire 0 on the right; amplitudes are listed in the order 00, 01, 10, 11.`,
      String.raw`A product state has amplitudes $c_{xy} = a_x b_y$, so it must satisfy $c_{00}c_{11} = c_{01}c_{10}$.`,
      String.raw`A gate on one wire of a product state changes only that wire's factor, for example $X$ on wire 1 turns $|00\rangle$ into $|10\rangle$.`,
    ],
  },
  {
    id: "entanglement/cnot-and-bell",
    moduleId: "entanglement",
    title: "CNOT and Bell states",
    summary: "Use the CNOT truth table to build a Bell state and prove it is not a product state.",
    minutes: 13,
    objectives: [
      String.raw`Write the CNOT truth table with a control on wire 0 and a target on wire 1.`,
      String.raw`Build $(|00\rangle + |11\rangle)/\sqrt{2}$ from $H$ followed by CNOT.`,
      String.raw`Prove that this state is not a product state.`,
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The controlled-NOT gate, CNOT, acts on two qubits called the control and the target. If the control is 1 it applies $X$ to the target. If the control is 0 it does nothing. On basis states with control $c$ and target $t$ it maps $|c\rangle|t\rangle$ to $|c\rangle|t \oplus c\rangle$, where $\oplus$ is addition modulo 2. In the builder the control is the dot in one wire and the target is the $X$ in the same column.

In the circuit below the control is on wire 0 and the target is on wire 1. Remember that wire 0 is the rightmost bit of a label, so the truth table reads as follows.`,
      },
      {
        kind: "math",
        tex: String.raw`\begin{aligned} |00\rangle &\mapsto |00\rangle, & |01\rangle &\mapsto |11\rangle, \\ |10\rangle &\mapsto |10\rangle, & |11\rangle &\mapsto |01\rangle. \end{aligned}`,
        caption: "CNOT with control on wire 0 and target on wire 1. The rightmost bit is the control.",
      },
      {
        kind: "text",
        md: String.raw`Start from $|00\rangle$. The gate $H$ on wire 0 gives $(|00\rangle + |01\rangle)/\sqrt{2}$, since only the rightmost bit changes. CNOT leaves $|00\rangle$ alone and sends $|01\rangle$ to $|11\rangle$. The result is the Bell state

$$|\Phi^+\rangle = \frac{|00\rangle + |11\rangle}{\sqrt{2}}.$$

Measuring it gives 00 or 11, each with probability $1/2$, and never 01 or 10.

This state is not a product state. Suppose it equalled $(a_0|0\rangle + a_1|1\rangle) \otimes (b_0|0\rangle + b_1|1\rangle)$. Matching amplitudes gives $a_0b_0 = 1/\sqrt{2}$, $a_1b_1 = 1/\sqrt{2}$, $a_0b_1 = 0$ and $a_1b_0 = 0$. The first two equations force all four numbers to be nonzero, which contradicts $a_0b_1 = 0$. The test from the last lesson says the same: $c_{00}c_{11} = 1/2$ but $c_{01}c_{10} = 0$.

A second argument uses probabilities. For any product state, the probability of a pair of bits is the product of the single-wire probabilities. Here each wire alone gives 0 with probability $1/2$, so a product state would give $P(00) = 1/4$. The Bell state gives $P(00) = 1/2$.`,
      },
      {
        kind: "callout",
        tone: "insight",
        title: "Entangled means no independent parts",
        md: String.raw`A state that is not a product is called entangled. Each wire of $|\Phi^+\rangle$ alone looks like a fair coin, yet the two wires always agree. No assignment of separate states to wire 0 and wire 1 reproduces that. The circuit has only one $H$ and one CNOT, so entanglement does not need exotic hardware.`,
      },
      {
        kind: "circuit",
        id: "bell-pair",
        title: "H then CNOT",
        qubits: 2,
        circuit: { cols: [["H"], ["•", "X"]] },
        expect: { "00": 0.5, "11": 0.5 },
        md: String.raw`By hand: after $H$ on wire 0 the amplitudes are $c_{00} = c_{01} = 1/\sqrt{2}$. CNOT moves the amplitude of $|01\rangle$ to $|11\rangle$, so $c_{00} = c_{11} = 1/\sqrt{2}$. Squaring gives $P(00) = P(11) = 1/2$ and zero for 01 and 10. Open the circuit in the lab and read the two bars.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`CNOT has its control on wire 0 and its target on wire 1. What does it do to $|01\rangle$?`,
        choices: [
          { id: "a", text: String.raw`$|01\rangle$ stays unchanged` },
          { id: "b", text: String.raw`$|11\rangle$` },
          { id: "c", text: String.raw`$|00\rangle$` },
        ],
        answer: "b",
        explanation: String.raw`In $|01\rangle$ wire 0 holds 1, so the control is on and $X$ flips wire 1. The label becomes $|11\rangle$.`,
      },
      {
        id: "q2",
        prompt: String.raw`Why is $(|00\rangle + |11\rangle)/\sqrt{2}$ not a product state?`,
        choices: [
          { id: "a", text: String.raw`Because $c_{00}c_{11} = 1/2$ differs from $c_{01}c_{10} = 0$` },
          { id: "b", text: "Because its probabilities are not equal" },
          { id: "c", text: "Because it needs two gates to build" },
        ],
        answer: "a",
        explanation: String.raw`Product states always satisfy $c_{00}c_{11} = c_{01}c_{10}$. The Bell state breaks that equality. The probabilities are in fact equal, and the gate count says nothing about the state.`,
      },
      {
        id: "q3",
        prompt: "After H and CNOT, what is the probability that the two wires show different bits?",
        choices: [
          { id: "a", text: "1/2" },
          { id: "b", text: "1/4" },
          { id: "c", text: "0" },
        ],
        answer: "c",
        explanation: String.raw`Only 00 and 11 have nonzero amplitude. Labels 01 and 10, where the bits differ, have amplitude 0.`,
      },
    ],
    recap: [
      String.raw`CNOT flips the target when the control is 1; with control on wire 0 it swaps $|01\rangle$ and $|11\rangle$.`,
      String.raw`$H$ on wire 0 followed by CNOT turns $|00\rangle$ into $(|00\rangle + |11\rangle)/\sqrt{2}$ with $P(00) = P(11) = 1/2$.`,
      String.raw`A product state needs $c_{00}c_{11} = c_{01}c_{10}$; the Bell state has $1/2$ against $0$, so it is entangled.`,
    ],
  },
  {
    id: "entanglement/bell-and-ghz",
    moduleId: "entanglement",
    title: "Bell basis and GHZ",
    summary: "List the four Bell states and extend the construction to a three-qubit GHZ state.",
    minutes: 12,
    objectives: [
      String.raw`List the four Bell states and say which input to the $H$ and CNOT circuit makes each.`,
      String.raw`Build the three-qubit GHZ state with one $H$ and two CNOT gates.`,
      String.raw`State why GHZ is not a product state.`,
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The state from the last lesson has three siblings. Together the four Bell states are

$$|\Phi^\pm\rangle = \frac{|00\rangle \pm |11\rangle}{\sqrt{2}}, \qquad |\Psi^\pm\rangle = \frac{|01\rangle \pm |10\rangle}{\sqrt{2}}.$$

They are orthogonal: for example $\langle\Phi^+|\Phi^-\rangle = (1 - 1)/2 = 0$. Four orthonormal vectors in a four-dimensional space form a basis, called the Bell basis. Any two-qubit state is a combination of them, and all four are entangled.

To build them, prepare the inputs first, then apply $H$ on wire 0 and CNOT from wire 0 to wire 1. Write the input as $|yx\rangle$ with $y$ on wire 1 and $x$ on wire 0, as always with wire 0 rightmost. After $H$ the state is $(|y0\rangle + (-1)^x|y1\rangle)/\sqrt{2}$. CNOT turns $|y1\rangle$ into $|\bar{y}1\rangle$, where $\bar{y}$ is the flipped bit. That gives the table below. The last entry equals $|\Psi^-\rangle$ up to a global sign, which no measurement can see.`,
      },
      {
        kind: "math",
        tex: String.raw`\begin{array}{c|c} |yx\rangle & \text{output} \\ \hline |00\rangle & |\Phi^+\rangle \\ |01\rangle & |\Phi^-\rangle \\ |10\rangle & |\Psi^+\rangle \\ |11\rangle & |\Psi^-\rangle \end{array}`,
        caption: "Input label (wire 1 left, wire 0 right) and the Bell state that H then CNOT produces.",
      },
      {
        kind: "callout",
        tone: "note",
        title: "Measuring in the Bell basis",
        md: String.raw`Every gate is reversible. Running the circuit backwards, CNOT first and then $H$, turns each Bell state back into one basis state, and a normal measurement then tells you which Bell state it was.`,
      },
      {
        kind: "text",
        md: String.raw`The same idea reaches three qubits. Start from $|000\rangle$ and apply $H$ to wire 0, which gives $(|000\rangle + |001\rangle)/\sqrt{2}$. Add CNOT from wire 0 to wire 1: $|001\rangle$ becomes $|011\rangle$. Add CNOT from wire 1 to wire 2: $|011\rangle$ becomes $|111\rangle$. The result is the GHZ state, named after Greenberger, Horne and Zeilinger:

$$|\mathrm{GHZ}_3\rangle = \frac{|000\rangle + |111\rangle}{\sqrt{2}}.$$

Here the label has three bits, with wire 2 on the left and wire 0 on the right. Measuring gives 000 or 111, each with probability $1/2$. Extending the chain by one more CNOT per wire gives $n$ qubits, using one $H$ and $n-1$ CNOT gates.

GHZ is not a product state. For a product of three single-wire states, the probability of 000 is the product of three single-wire probabilities. Each wire alone gives 0 with probability $1/2$, so a product state would give $P(000) = (1/2)^3 = 1/8$. The circuit gives $1/2$.`,
      },
      {
        kind: "circuit",
        id: "ghz-3",
        title: "Three-qubit GHZ",
        qubits: 3,
        circuit: { cols: [["H"], ["•", "X"], [1, "•", "X"]] },
        expect: { "000": 0.5, "111": 0.5 },
        md: String.raw`By hand, as above: $|000\rangle \to (|000\rangle + |001\rangle)/\sqrt{2} \to (|000\rangle + |011\rangle)/\sqrt{2} \to (|000\rangle + |111\rangle)/\sqrt{2}$. Two amplitudes equal $1/\sqrt{2}$, so $P(000) = P(111) = 1/2$ and every other label has probability 0.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`Which input $|yx\rangle$ (wire 1 left, wire 0 right) does $H$ on wire 0 followed by CNOT turn into $|\Psi^+\rangle$?`,
        choices: [
          { id: "a", text: String.raw`$|00\rangle$` },
          { id: "b", text: String.raw`$|01\rangle$` },
          { id: "c", text: String.raw`$|10\rangle$` },
        ],
        answer: "c",
        explanation: String.raw`With $y = 1$ the first term is $|10\rangle$ and CNOT sends the other term to $|01\rangle$. With $x = 0$ the sign is plus, which is $|\Psi^+\rangle$.`,
      },
      {
        id: "q2",
        prompt: String.raw`What is the probability of measuring $|010\rangle$ on $|\mathrm{GHZ}_3\rangle$?`,
        choices: [
          { id: "a", text: "0" },
          { id: "b", text: "1/8" },
          { id: "c", text: "1/2" },
        ],
        answer: "a",
        explanation: String.raw`Only $|000\rangle$ and $|111\rangle$ carry amplitude, so every other label has probability 0.`,
      },
      {
        id: "q3",
        prompt: String.raw`How many CNOT gates does the chain construction use for $n$ qubits?`,
        choices: [
          { id: "a", text: String.raw`$n - 1$` },
          { id: "b", text: String.raw`$n$` },
          { id: "c", text: String.raw`$2^n$` },
        ],
        answer: "a",
        explanation: String.raw`One CNOT links each new wire to the previous one, and the first wire needs none, so there are $n - 1$ of them.`,
      },
    ],
    recap: [
      String.raw`The four Bell states $|\Phi^\pm\rangle$ and $|\Psi^\pm\rangle$ form an orthonormal basis, and $H$ plus CNOT makes each from a basis input.`,
      String.raw`$H$ on wire 0 followed by CNOT from wire 0 to wire 1 and from wire 1 to wire 2 builds $(|000\rangle + |111\rangle)/\sqrt{2}$.`,
      String.raw`GHZ is entangled: a product state would give $P(000) = 1/8$, the circuit gives $1/2$.`,
    ],
  },
  {
    id: "measurement/born-rule",
    moduleId: "measurement",
    title: "The Born rule",
    summary: "State projective measurement and collapse precisely and use the Measure gate.",
    minutes: 12,
    objectives: [
      String.raw`State the Born rule $P(x) = |\langle x|\psi\rangle|^2$ for a measurement in the computational basis.`,
      String.raw`Compute the state after a measurement using a projector and renormalisation.`,
      String.raw`Explain what the Measure gate does in a circuit.`,
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`Measurement is where amplitudes become probabilities. Take a state $|\psi\rangle$ and measure it in the computational basis, whose states $|x\rangle$ are the basis labels. The bra $\langle x|$ is the conjugate transpose of $|x\rangle$, so $\langle x|\psi\rangle$ is the amplitude of $|x\rangle$ in $|\psi\rangle$. The Born rule says the outcome $x$ appears with probability

$$P(x) = |\langle x|\psi\rangle|^2.$$

Collapse is the second half of the rule. After the outcome $x$, the state is $|x\rangle$: the measurement has replaced $|\psi\rangle$ by the basis state that was reported. Measuring again straight away returns the same $x$ with probability 1.

The general form uses a projector. For the outcome $x$ the projector is $\Pi_x = |x\rangle\langle x|$, which keeps the part of a state along $|x\rangle$ and removes the rest. Then $P(x) = \langle\psi|\Pi_x|\psi\rangle$ and the state after the outcome is $\Pi_x|\psi\rangle / \sqrt{P(x)}$. Dividing by $\sqrt{P(x)}$ restores length 1.`,
      },
      {
        kind: "math",
        tex: String.raw`P(x) = \langle\psi|\Pi_x|\psi\rangle, \qquad |\psi'\rangle = \frac{\Pi_x|\psi\rangle}{\sqrt{P(x)}}`,
        caption: "Born rule and collapse, with the projector Pi_x onto the outcome x.",
      },
      {
        kind: "text",
        md: String.raw`The same rule works when you measure only one wire of several. For a Bell state, measure wire 0 and project with $\Pi = I \otimes |1\rangle\langle 1|$, where $I$ is the identity on wire 1. Applied to $(|00\rangle + |11\rangle)/\sqrt{2}$, this keeps only $|11\rangle/\sqrt{2}$. So $P(1) = 1/2$, and after dividing by $\sqrt{1/2}$ the state is $|11\rangle$. Wire 1 now reads 1 as well, because the measurement of wire 0 collapsed both.

The circuit below uses a single qubit. The gate $R_y(\pi/3)$ turns $|0\rangle$ into $\cos(\pi/6)|0\rangle + \sin(\pi/6)|1\rangle = \tfrac{\sqrt{3}}{2}|0\rangle + \tfrac12|1\rangle$. The Born rule gives $P(0) = 3/4$ and $P(1) = 1/4$. If a run reports 1, the state is now $|1\rangle$, and the amplitude $\sqrt{3}/2$ is gone.`,
      },
      {
        kind: "callout",
        tone: "warning",
        title: "What the Measure gate shows",
        md: String.raw`A Measure gate marks a wire as read out. After it, that wire carries a classical bit and no further quantum gates may act on it. The lab does not draw one random sample. It reports the full distribution of outcomes, which is what the Born rule predicts. To see sampled counts that vary from run to run, use the Run tab, covered in the shots lesson.`,
      },
      {
        kind: "circuit",
        id: "ry-then-measure",
        title: "Ry(pi/3) then Measure",
        qubits: 1,
        circuit: { cols: [[{ id: "Ryft", arg: "pi/3" }], ["Measure"]] },
        expect: { "0": 0.75, "1": 0.25 },
        md: String.raw`By hand: $R_y(\pi/3)|0\rangle = \cos(\pi/6)|0\rangle + \sin(\pi/6)|1\rangle$. With $\cos(\pi/6) = \sqrt{3}/2$, $P(0) = 3/4 = 0.75$. With $\sin(\pi/6) = 1/2$, $P(1) = 1/4 = 0.25$. The Measure gate does not change these numbers; it only fixes the wire as classical.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`A qubit is in $\tfrac{\sqrt{3}}{2}|0\rangle + \tfrac12|1\rangle$. What is $P(1)$?`,
        choices: [
          { id: "a", text: "1/2" },
          { id: "b", text: "1/4" },
          { id: "c", text: String.raw`$\sqrt{3}/2$` },
        ],
        answer: "b",
        explanation: String.raw`The Born rule squares the magnitude of the amplitude: $(1/2)^2 = 1/4$. The amplitude $1/2$ is not the probability.`,
      },
      {
        id: "q2",
        prompt: "A measurement returns 1. You measure the same qubit again at once. What do you get?",
        choices: [
          { id: "a", text: "1 with probability 1" },
          { id: "b", text: "The original probabilities again" },
          { id: "c", text: "0 with probability 1" },
        ],
        answer: "a",
        explanation: String.raw`Collapse replaced the state by $|1\rangle$, and $P(1) = |\langle 1|1\rangle|^2 = 1$.`,
      },
      {
        id: "q3",
        prompt: String.raw`You measure wire 0 of $(|00\rangle + |11\rangle)/\sqrt{2}$ and read 1. What is the state afterwards?`,
        choices: [
          { id: "a", text: String.raw`$|01\rangle$` },
          { id: "b", text: String.raw`$|11\rangle$` },
          { id: "c", text: String.raw`$(|00\rangle + |11\rangle)/\sqrt{2}$ unchanged` },
        ],
        answer: "b",
        explanation: String.raw`Only the term with wire 0 equal to 1 survives the projection, which is $|11\rangle/\sqrt{2}$. Renormalising gives $|11\rangle$.`,
      },
    ],
    recap: [
      String.raw`Born rule: measuring in the computational basis gives $x$ with probability $|\langle x|\psi\rangle|^2$.`,
      String.raw`Collapse: the state becomes $\Pi_x|\psi\rangle/\sqrt{P(x)}$, so an immediate repeat returns the same outcome.`,
      String.raw`The Measure gate fixes a wire as classical; the lab reports the exact distribution, here 0.75 and 0.25.`,
    ],
  },
  {
    id: "measurement/shots-and-histograms",
    moduleId: "measurement",
    title: "Shots and histograms",
    summary: "Estimate probabilities from shots, compute the standard error and compare backends.",
    minutes: 14,
    objectives: [
      String.raw`Explain the difference between exact probabilities and counts from shots.`,
      String.raw`Compute the standard error $\sqrt{p(1-p)/N}$ and use it to judge a histogram.`,
      String.raw`Say what a seed fixes and compare backends in the lab's Run tab.`,
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`A simulator can print the exact probability of every outcome. Real hardware cannot: each run produces one bit string. To estimate probabilities you repeat the circuit $N$ times and count how often each string appears. Each repetition is called a shot, and the table of counts, often drawn as a bar chart, is a histogram.

If the true probability of an outcome is $p$, the observed fraction $\hat{p}$ is a random number whose typical spread is the standard error

$$\mathrm{SE} = \sqrt{\frac{p(1-p)}{N}}.$$

Take $p = 0.5$ and $N = 1024$. Then $\mathrm{SE} = \sqrt{0.25/1024} = 0.5/32 = 0.015625$, about 1.6 percentage points. In counts, that is $1024 \times 0.015625 = 16$, so you should expect about $512 \pm 16$ shots on that outcome. Roughly 95 percent of runs land within two standard errors, which is 480 to 544.

Quadrupling the shots only halves the error, because $N$ sits under a square root. Going from 1024 to 8192 shots lowers the standard error from 0.0156 to about 0.0055. When two backends differ by less than a couple of standard errors, you have no evidence they disagree.`,
      },
      {
        kind: "math",
        tex: String.raw`\mathrm{SE} = \sqrt{\frac{0.5 \times 0.5}{1024}} = \frac{0.5}{32} = 0.015625`,
        caption: "Worked number: p = 0.5 and N = 1024 give a standard error of about 0.0156, or 16 counts out of 1024.",
      },
      {
        kind: "text",
        md: String.raw`The circuit below puts $H$ on both wires and measures both. Each wire is a fair coin, independent of the other, so the four labels 00, 01, 10 and 11 each have probability $1/4$. The exact answer is those four numbers. A run of 1024 shots gives counts near 256 each, with a standard error of $\sqrt{0.25 \times 0.75 / 1024} \approx 0.0135$, which is about 14 counts. Wire 0 is the rightmost bit of every label in the histogram.

A seed is the starting value of the random number generator. With the same circuit, backend, shots and seed you get identical counts; a different seed gives a different but equally valid sample. The exact probabilities never depend on the seed.`,
      },
      {
        kind: "callout",
        tone: "insight",
        title: "Compare backends in the Run tab",
        md: String.raw`Open the circuit in the lab and switch to the Run tab under the canvas. Set the shots (default 1024), pick a seed, then choose two or more backends and compare. Each result says where its counts came from. Aer runs a sampling simulation; Cirq and PennyLane draw counts from the exact probabilities using your seed. The exact distributions agree, and the counts should differ by no more than a few standard errors.`,
      },
      {
        kind: "circuit",
        id: "two-coins",
        title: "H on both wires, measure both",
        qubits: 2,
        circuit: { cols: [["H", "H"], ["Measure", "Measure"]] },
        expect: { "00": 0.25, "01": 0.25, "10": 0.25, "11": 0.25 },
        md: String.raw`By hand: $H \otimes H|00\rangle = \tfrac12(|00\rangle + |01\rangle + |10\rangle + |11\rangle)$. Each amplitude is $1/2$, so each probability is $1/4$. The two Measure gates only read the wires out.`,
      },
      {
        kind: "code",
        framework: "qiskit",
        title: "Sample the same circuit with a seed",
        code: String.raw`from qiskit import QuantumCircuit
from qiskit_aer import AerSimulator

qc = QuantumCircuit(2, 2)
qc.h([0, 1])
qc.measure([0, 1], [0, 1])

counts = AerSimulator().run(qc, shots=1024, seed_simulator=7).result().get_counts()
print(counts)`,
        md: String.raw`Run it twice and the counts repeat. Change the seed and they move by about 14 counts per label.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`What is the standard error of the observed fraction when $p = 0.5$ and $N = 1024$?`,
        choices: [
          { id: "a", text: "About 0.0156" },
          { id: "b", text: "About 0.25" },
          { id: "c", text: "About 0.5" },
        ],
        answer: "a",
        explanation: String.raw`$\sqrt{0.5 \times 0.5 / 1024} = 0.5/32 = 0.015625$.`,
      },
      {
        id: "q2",
        prompt: "You want to cut the standard error in half. How should the number of shots change?",
        choices: [
          { id: "a", text: "Double it" },
          { id: "b", text: "Multiply it by 4" },
          { id: "c", text: "Multiply it by 16" },
        ],
        answer: "b",
        explanation: String.raw`$N$ appears under a square root, so halving the error needs $N$ four times larger.`,
      },
      {
        id: "q3",
        prompt: "Two runs of the same circuit with different seeds give different counts. What does that tell you?",
        choices: [
          { id: "a", text: "One of the runs is wrong" },
          { id: "b", text: "The simulator is faulty" },
          { id: "c", text: "Counts are random samples, so some spread is expected" },
        ],
        answer: "c",
        explanation: String.raw`Each shot is a random draw. Differences of about one or two standard errors are normal, and the exact probabilities are unchanged.`,
      },
    ],
    recap: [
      String.raw`Counts from $N$ shots estimate the exact probabilities; the standard error is $\sqrt{p(1-p)/N}$.`,
      String.raw`For $p = 0.5$ and $N = 1024$ the standard error is 0.0156, about 16 counts around 512.`,
      String.raw`A seed makes a sample repeatable; compare backends in the lab's Run tab and judge differences against the standard error.`,
    ],
  },
  {
    id: "measurement/other-bases",
    moduleId: "measurement",
    title: "Measuring in other bases",
    summary: "Measure in the X or Y basis by rotating first with H or S-dagger then H.",
    minutes: 11,
    objectives: [
      String.raw`Explain why a measurement in another basis is a basis change followed by a standard measurement.`,
      String.raw`Measure in the X basis with $H$ and in the Y basis with $S^\dagger$ then $H$.`,
      String.raw`Predict the outcome of each of these measurements for $|+\rangle$ and $|i\rangle$.`,
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The builder only measures in the computational basis, $\{|0\rangle, |1\rangle\}$. Other bases come from rotating the state first. Suppose you want to measure in a basis $\{|b_0\rangle, |b_1\rangle\}$ and $U$ is a gate with $U|0\rangle = |b_0\rangle$ and $U|1\rangle = |b_1\rangle$. Apply the inverse gate $U^\dagger$ and then measure normally. The outcome 0 then means the state was found in $|b_0\rangle$, with probability $|\langle b_0|\psi\rangle|^2$, because $U^\dagger$ maps $|b_0\rangle$ back to $|0\rangle$.

The X basis is $|+\rangle = (|0\rangle + |1\rangle)/\sqrt{2}$ and $|-\rangle = (|0\rangle - |1\rangle)/\sqrt{2}$. Here $U = H$, and $H$ is its own inverse, so the recipe is: apply $H$, then measure. The state $|+\rangle$ becomes $|0\rangle$ and $|-\rangle$ becomes $|1\rangle$.

The Y basis is $|i\rangle = (|0\rangle + i|1\rangle)/\sqrt{2}$ and $|-i\rangle = (|0\rangle - i|1\rangle)/\sqrt{2}$. The gate $S$ multiplies the $|1\rangle$ amplitude by $i$, so $U = SH$, since $H|0\rangle = |+\rangle$ and $S|+\rangle = |i\rangle$. Its inverse is $U^\dagger = H S^\dagger$, which means: apply $S^\dagger$ first, then $H$, then measure. Check $|i\rangle$: $S^\dagger$ multiplies the $|1\rangle$ amplitude by $-i$, giving $(|0\rangle + |1\rangle)/\sqrt{2} = |+\rangle$, and $H|+\rangle = |0\rangle$.`,
      },
      {
        kind: "math",
        tex: String.raw`P(\pm) = |\langle \pm|\psi\rangle|^2, \qquad \text{X basis: } H \text{ then measure}, \qquad \text{Y basis: } S^\dagger \text{ then } H \text{ then measure}`,
        caption: "Basis change recipes. Outcome 0 means plus (or i); outcome 1 means minus (or -i).",
      },
      {
        kind: "callout",
        tone: "warning",
        title: "Order of gates in a circuit",
        md: String.raw`Circuits are read left to right, matrices multiply right to left. The operator $HS^\dagger$ is drawn as $S^\dagger$ first, then $H$. Mixing these up measures in a different basis and gives wrong probabilities without any error message.`,
      },
      {
        kind: "text",
        md: String.raw`A state that looks random in one basis can be certain in another. The state $|0\rangle$ measured in the X basis gives $|\langle +|0\rangle|^2 = 1/2$ for each outcome. The state $|+\rangle$ measured in the Z basis gives $1/2$ each, but measured in the X basis it gives outcome $+$ with probability 1. This is why the sign in $|+\rangle$ versus $|-\rangle$ matters even though a Z-basis measurement cannot see it.

The circuit below prepares $|+\rangle$ with the first $H$, applies the X-basis change with the second $H$, and measures. The state $|+\rangle$ is mapped to $|0\rangle$, so the only outcome is 0, with probability 1. The second circuit does the same in the Y basis: it starts wire 0 in $|i\rangle$, applies $S^\dagger$ and $H$, and again reads 0 with certainty.`,
      },
      {
        kind: "circuit",
        id: "x-basis",
        title: "Prepare |+>, rotate with H, measure",
        qubits: 1,
        circuit: { cols: [["H"], ["H"], ["Measure"]] },
        expect: { "0": 1 },
        md: String.raw`By hand: $|0\rangle \to H|0\rangle = |+\rangle \to H|+\rangle = |0\rangle$, since $H^2 = I$. In X-basis terms the state was $|+\rangle$, so outcome $+$ (read as 0) has probability $|\langle +|+\rangle|^2 = 1$. Replace the first $H$ with an $X$ then $H$ to prepare $|-\rangle$ and the readout becomes 1.`,
      },
      {
        kind: "circuit",
        id: "y-basis",
        title: "Start in |i>, apply S-dagger and H, measure",
        qubits: 1,
        circuit: { init: ["i"], cols: [["Z^-½"], ["H"], ["Measure"]] },
        expect: { "0": 1 },
        md: String.raw`By hand: $S^\dagger|i\rangle = (|0\rangle + (-i)(i)|1\rangle)/\sqrt{2} = (|0\rangle + |1\rangle)/\sqrt{2} = |+\rangle$, then $H|+\rangle = |0\rangle$. The outcome is 0 with probability 1, which reads as "the state is $|i\rangle$ in the Y basis".`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`Which gate sequence measures in the X basis?`,
        choices: [
          { id: "a", text: String.raw`$H$, then Measure` },
          { id: "b", text: String.raw`$S^\dagger$, then Measure` },
          { id: "c", text: "Measure, then $H$" },
        ],
        answer: "a",
        explanation: String.raw`$H$ maps $|+\rangle$ to $|0\rangle$ and $|-\rangle$ to $|1\rangle$, so a normal measurement afterwards reads the X basis.`,
      },
      {
        id: "q2",
        prompt: String.raw`You measure $|0\rangle$ in the X basis. What are the outcome probabilities?`,
        choices: [
          { id: "a", text: String.raw`0 with probability 1` },
          { id: "b", text: String.raw`1/2 for each outcome` },
          { id: "c", text: String.raw`1 with probability 1` },
        ],
        answer: "b",
        explanation: String.raw`$H|0\rangle = |+\rangle$ has amplitudes $1/\sqrt{2}$ on both labels, so each outcome has probability $1/2$.`,
      },
      {
        id: "q3",
        prompt: String.raw`To measure in the Y basis, in what order are the gates drawn left to right?`,
        choices: [
          { id: "a", text: String.raw`$H$ then $S^\dagger$` },
          { id: "b", text: String.raw`$S^\dagger$ then $H$` },
          { id: "c", text: String.raw`$S$ then $H$` },
        ],
        answer: "b",
        explanation: String.raw`The operator is $U^\dagger = HS^\dagger$, and the rightmost matrix acts first, so $S^\dagger$ is drawn first.`,
      },
    ],
    recap: [
      String.raw`To measure in a basis $U|0\rangle, U|1\rangle$, apply $U^\dagger$ and then measure normally.`,
      String.raw`X basis: $H$ then measure. Y basis: $S^\dagger$ then $H$ then measure.`,
      String.raw`A state certain in one basis can be 50/50 in another: $|+\rangle$ is certain in X and random in Z.`,
    ],
  },
];
