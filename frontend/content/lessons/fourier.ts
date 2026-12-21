import type { Lesson } from "../types";

export const LESSONS: Lesson[] = [
  {
    id: "qft/discrete-fourier",
    moduleId: "qft",
    title: "From DFT to QFT",
    summary: "Write the QFT as a unitary matrix and in product form.",
    minutes: 14,
    objectives: [
      "Write the discrete Fourier transform and read the QFT as the same matrix acting on amplitudes.",
      "Derive the product form of $\\mathrm{QFT}|x\\rangle$ for $n$ qubits.",
      "Predict the phases and probabilities of $\\mathrm{QFT}|5\\rangle$ on three qubits.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The discrete Fourier transform (DFT) takes a list of $N$ numbers $v_0, \ldots, v_{N-1}$ and produces another list $\hat v_0, \ldots, \hat v_{N-1}$. With $\omega = e^{2\pi i/N}$, the unitary version is

$$\hat v_y = \frac{1}{\sqrt{N}} \sum_{x=0}^{N-1} \omega^{xy}\, v_x.$$

Its matrix has entry $\omega^{xy}/\sqrt{N}$ in row $y$ and column $x$. This matrix is unitary: the inner product of two different columns $x \neq x'$ is $\frac{1}{N}\sum_y \omega^{(x-x')y}$, a sum of equally spaced points on the unit circle, which is 0.

The quantum Fourier transform (QFT) is this same matrix acting on the $N = 2^n$ amplitudes of an $n$-qubit state. On a basis state it gives

$$\mathrm{QFT}\,|x\rangle = \frac{1}{\sqrt{N}} \sum_{y=0}^{N-1} e^{2\pi i xy/N}\,|y\rangle.$$

Every outcome $y$ has amplitude of magnitude $1/\sqrt{N}$, so measuring right after the QFT of a basis state gives a uniform distribution whatever $x$ is. The information about $x$ is stored entirely in the phases, which is why the QFT is useful only when something later turns phase differences into probabilities.`,
      },
      {
        kind: "text",
        md: String.raw`The sum over $y$ factorises, and this is what makes an efficient circuit possible. Write $y$ in binary as $y = \sum_{j=0}^{n-1} y_j 2^j$, where $y_j$ is the bit on wire $j$. In this app wire 0 is the least significant bit, the rightmost one in a basis label. Then

$$e^{2\pi i xy/2^n} = \prod_{j=0}^{n-1} e^{2\pi i\, x\, y_j / 2^{\,n-j}}.$$

Each factor depends on one bit $y_j$ only, so the state is a tensor product with one qubit per wire. This is the product form.`,
      },
      {
        kind: "math",
        tex: String.raw`\mathrm{QFT}\,|x\rangle = \bigotimes_{j=0}^{n-1} \frac{|0\rangle + e^{2\pi i\, x/2^{\,n-j}}\,|1\rangle}{\sqrt{2}}`,
        caption: "Wire j holds a single-qubit state whose phase is x divided by 2^(n-j). Wire 0 gets the finest phase x/2^n; wire n-1 gets x/2.",
      },
      {
        kind: "callout",
        tone: "insight",
        title: "Only the low bits matter on each wire",
        md: String.raw`A phase $e^{2\pi i\, x/2^{k}}$ repeats whenever $x$ grows by $2^k$, so wire $j$ only sees the lowest $n-j$ bits of $x$. Wire $n-1$ sees just the lowest bit of $x$, and its phase is $+1$ or $-1$. Wire 0 sees every bit of $x$.`,
      },
      {
        kind: "text",
        md: String.raw`Take $n = 3$ and $x = 5 = 101_2$. Wire 0 gets the phase $e^{2\pi i \cdot 5/8}$. Wire 1 gets $e^{2\pi i \cdot 5/4} = e^{2\pi i/4} = i$. Wire 2 gets $e^{2\pi i \cdot 5/2} = e^{i\pi} = -1$. Each single-qubit factor has two amplitudes of magnitude $1/\sqrt{2}$, so each of the 8 outcomes has probability $(1/\sqrt{2})^6 = 1/8 = 0.125$.

The circuit below prepares $|101\rangle$ with two X gates (wire 2 is the leftmost bit), applies the engine's QFT3 gate, and adds an Amps3 display so you can read the eight phases in the lab. The probabilities are flat; the amplitudes carry $e^{2\pi i \cdot 5y/8}$.

The QFT is also a change of basis: its output states are called the Fourier basis. A cost note, stated honestly: the classical fast Fourier transform needs about $n\,2^n$ operations on a vector of $2^n$ numbers, while the QFT circuit in the next lesson uses $O(n^2)$ gates. But the quantum output is a state you can only sample, not a list you can read, so this is not a speed-up for computing a Fourier transform in general.`,
      },
      {
        kind: "circuit",
        id: "qft3-on-5",
        title: "QFT3 on |5>",
        qubits: 3,
        circuit: { cols: [["X", 1, "X"], ["QFT3"], ["Amps3"]] },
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
        md: String.raw`By hand: the input is $|101\rangle = |5\rangle$. The product form gives wire phases $e^{2\pi i\cdot 5/8}$, $i$ and $-1$. Every factor has magnitude $1/\sqrt{2}$, so every outcome has probability $1/8 = 0.125$. The phase of outcome $y$ is $e^{2\pi i\cdot 5y/8}$, which you can check on the Amps3 display, for example $y = 1$ gives an angle of $225^\circ$.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`After $\mathrm{QFT}$ on the basis state $|x\rangle$ of 3 qubits, what is the probability of each outcome?`,
        choices: [
          { id: "a", text: "1 for outcome x and 0 for the others" },
          { id: "b", text: "1/8 for every outcome, for every x" },
          { id: "c", text: "It depends on x" },
        ],
        answer: "b",
        explanation: String.raw`Each amplitude is $e^{2\pi i xy/8}/\sqrt{8}$ and the phase factor has magnitude 1, so each probability is $1/8$ for every $x$. Only the phases depend on $x$.`,
      },
      {
        id: "q2",
        prompt: String.raw`In the product form for $n$ qubits, which wire holds the phase $e^{2\pi i\, x/2}$?`,
        choices: [
          { id: "a", text: "Wire 0" },
          { id: "b", text: "Wire n-1" },
          { id: "c", text: "Every wire" },
        ],
        answer: "b",
        explanation: String.raw`Wire $j$ holds $e^{2\pi i\, x/2^{n-j}}$. Setting $n - j = 1$ gives $j = n - 1$. Wire 0 holds the finest phase, $x/2^n$.`,
      },
    ],
    recap: [
      String.raw`The QFT applies the unitary DFT matrix $\omega^{xy}/\sqrt{N}$ to amplitudes: $|x\rangle \mapsto N^{-1/2}\sum_y e^{2\pi i xy/N}|y\rangle$.`,
      String.raw`Writing $y$ in binary factorises the sum into one qubit per wire, with phase $x/2^{n-j}$ on wire $j$.`,
      String.raw`The QFT of a basis state has uniform probabilities; the information is in the phases, and the $O(n^2)$ gate count does not make it a general speed-up.`,
    ],
  },
  {
    id: "qft/circuit",
    moduleId: "qft",
    title: "The QFT circuit",
    summary: "Build the QFT from H, controlled phases and swaps with O(n^2) gates.",
    minutes: 14,
    objectives: [
      "Build the QFT from a Hadamard and controlled-phase gates per wire, plus final swaps.",
      "Count the gates and show the total is $O(n^2)$.",
      "Verify a hand-built QFT2 against the engine's QFT gate.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The product form from the last lesson says wire $j$ must end in $(|0\rangle + e^{2\pi i\, x/2^{n-j}}|1\rangle)/\sqrt{2}$. A Hadamard on a wire holding bit $x_j$ gives $(|0\rangle + (-1)^{x_j}|1\rangle)/\sqrt{2}$, and $(-1)^{x_j} = e^{2\pi i\, x_j/2}$ is the first binary digit of the phase we want. Lower bits are added by controlled-phase gates. Define $R_k$ as the gate that multiplies $|1\rangle$ by $e^{2\pi i/2^k}$. A controlled-$R_k$ applies it to the target only when the control wire holds 1.

The recipe, starting from the top wire $n-1$ and moving down:
1. Apply $H$ to wire $n-1$.
2. For each lower wire $m = n-2, \ldots, 0$, apply controlled-$R_{n-m}$ with control $m$ and target $n-1$.
3. Repeat the same steps for wire $n-2$ using the wires below it, and so on down to wire 0, which gets only an $H$.
4. Swap wire $j$ with wire $n-1-j$ to put the phases on the right wires.`,
      },
      {
        kind: "math",
        tex: String.raw`\#\text{gates} = \underbrace{n}_{H} + \underbrace{\tfrac{n(n-1)}{2}}_{\text{controlled phases}} + \underbrace{\lfloor n/2 \rfloor}_{\text{swaps}} = O(n^2)`,
        caption: "Wire j needs one H and j controlled phases, so the phase gates add up to (n−1) + … + 1 + 0",
      },
      {
        kind: "figure",
        id: "qft3-gates",
        qubits: 3,
        circuit: {
          cols: [[1, 1, "H"], [1, "•", "Z^½"], ["•", 1, "Z^¼"], [1, "H"], ["•", "Z^½"], ["H"], ["Swap", 1, "Swap"]],
        },
        caption: "The n = 3 QFT: H on wire 2, controlled phases from wires 1 and 0, H on wire 1, one controlled phase from wire 0, H on wire 0, then the swap of wires 0 and 2",
      },
      {
        kind: "text",
        md: String.raw`Check the case $n = 2$ with input $|x_1 x_0\rangle$. Apply $H$ to wire 1, then a controlled-$R_2$ (a controlled-S, phase $e^{2\pi i/4} = i$) from wire 0 to wire 1. Wire 1 is now $(|0\rangle + (-1)^{x_1} i^{x_0}|1\rangle)/\sqrt{2}$, and $(-1)^{x_1} i^{x_0} = e^{2\pi i (x_1/2 + x_0/4)} = e^{2\pi i\, x/4}$. Then $H$ on wire 0 gives $(|0\rangle + (-1)^{x_0}|1\rangle)/\sqrt{2}$, and $(-1)^{x_0} = e^{2\pi i\, x/2}$ because $x/2$ differs from $x_0/2$ by a whole number. The product form wants $e^{2\pi i\, x/4}$ on wire 0 and $e^{2\pi i\, x/2}$ on wire 1, which is the same pair on swapped wires. A final swap fixes it.

For $n = 3$ the count is 3 Hadamards, 3 controlled phases and 1 swap, 7 gates. For $n = 10$ it is 10, 45 and 5, so 60 gates. Counting gates is the honest claim here: the circuit is short, but it only produces the state, and you still need a way to use it.`,
      },
      {
        kind: "callout",
        tone: "note",
        title: "Why the swaps are there",
        md: String.raw`The circuit above builds the finest phase on the top wire first, because the top wire needs the most controlled gates. The finest phase belongs on wire 0 in this app, since wire 0 is the least significant bit. The swaps correct this. Many textbooks leave them out and read the output bits in reverse order instead.`,
      },
      {
        kind: "circuit",
        id: "hand-qft2-roundtrip",
        title: "Hand-built QFT2, then the engine's QFT†2",
        qubits: 2,
        circuit: {
          cols: [["X"], [1, "H"], ["•", "Z^½"], ["H"], ["Swap", "Swap"], ["QFT†2"]],
        },
        expect: { "01": 1 },
        md: String.raw`The first column sets wire 0 to 1, so the input is $|01\rangle$ with $x = 1$. The next four columns are the hand-built QFT2: $H$ on wire 1, controlled-S (Z^½) from wire 0, $H$ on wire 0, and the swap. By the derivation above they produce $\mathrm{QFT}|1\rangle$. The last gate is the engine's $\mathrm{QFT}^\dagger$ on both wires. Since $\mathrm{QFT}^\dagger\,\mathrm{QFT} = I$ only if the two agree, getting $|01\rangle$ back with probability 1 shows the hand circuit equals the engine's QFT2, including bit order. The next block deletes the swap.`,
      },
      {
        kind: "circuit",
        id: "hand-qft2-no-swap",
        title: "The same circuit without the swap",
        qubits: 2,
        circuit: {
          cols: [["X"], [1, "H"], ["•", "Z^½"], ["H"], ["QFT†2"]],
        },
        expect: { "01": 0.25, "10": 0.5, "11": 0.25 },
        md: String.raw`Without the swap the output is not a relabelled $|01\rangle$. The engine gives $|01\rangle$ with probability 0.25, $|10\rangle$ with 0.5 and $|11\rangle$ with 0.25. The circuit now prepares $\mathrm{SWAP}\,\mathrm{QFT}|1\rangle$, so the engine's $\mathrm{QFT}^\dagger$ returns $\mathrm{QFT}^\dagger\,\mathrm{SWAP}\,\mathrm{QFT}|1\rangle$, which is not a basis state. The swap is part of the transform, and leaving it out changes the state, not just the wire labels.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: "How many gates (H, controlled phases and swaps) does the QFT circuit use for n = 4?",
        choices: [
          { id: "a", text: "12" },
          { id: "b", text: "16" },
          { id: "c", text: "8" },
        ],
        answer: "a",
        explanation: String.raw`$n = 4$ Hadamards, $4\cdot 3/2 = 6$ controlled phases and $\lfloor 4/2\rfloor = 2$ swaps: $4 + 6 + 2 = 12$.`,
      },
      {
        id: "q2",
        prompt: "What does the controlled-R_k gate do when its control wire holds 0?",
        choices: [
          { id: "a", text: "Nothing" },
          { id: "b", text: "It flips the target" },
          { id: "c", text: String.raw`It multiplies the target by $e^{2\pi i/2^k}$` },
        ],
        answer: "a",
        explanation: String.raw`A controlled gate acts only on the part of the state where the control is 1. With the control at 0 the target is left alone.`,
      },
    ],
    recap: [
      String.raw`Each wire gets an $H$ for the first phase bit and controlled phases $R_k$ from lower wires for the rest; final swaps put the finest phase on wire 0.`,
      String.raw`The gate count is $n + n(n-1)/2 + \lfloor n/2\rfloor = O(n^2)$, for example 7 gates for $n = 3$.`,
      String.raw`Running the hand-built circuit and then the engine's $\mathrm{QFT}^\dagger$ returns the input, so the engine's QFT uses wire 0 as the least significant bit.`,
    ],
  },
  {
    id: "qpe/phase-estimation",
    moduleId: "qpe",
    title: "Phase estimation",
    summary: "Estimate an eigenphase with controlled-U powers, kickback and an inverse QFT.",
    minutes: 15,
    objectives: [
      "State the phase estimation problem for a unitary $U$ and an eigenstate $|u\\rangle$.",
      "Explain how controlled-$U^{2^k}$ writes phase onto the counting wires by kickback.",
      "Show that the inverse QFT turns the counting state into the binary digits of $\\varphi$.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`A unitary $U$ has eigenstates $|u\rangle$ with $U|u\rangle = e^{2\pi i\varphi}|u\rangle$, where $\varphi \in [0, 1)$ is the eigenphase. Phase estimation (QPE) finds $\varphi$ to $t$ bits, given the ability to apply controlled-$U$ powers and a copy of $|u\rangle$. The circuit uses $t$ counting wires and the target register holding $|u\rangle$.

Step 1: apply $H$ to every counting wire, giving the uniform superposition over $y = 0, \ldots, 2^t - 1$. Step 2: for counting wire $k$, apply controlled-$U^{2^k}$ with that wire as control and the target as target. Because $|u\rangle$ is an eigenstate, the target is not changed. Instead the phase moves onto the control, an effect called phase kickback: if the control is $|1\rangle$ the state picks up $e^{2\pi i\varphi 2^k}$. Wire $k$ ends up in $(|0\rangle + e^{2\pi i\varphi 2^k}|1\rangle)/\sqrt{2}$.`,
      },
      {
        kind: "math",
        tex: String.raw`\frac{1}{\sqrt{2^t}} \sum_{y=0}^{2^t-1} e^{2\pi i\,\varphi\, y}\,|y\rangle \;\xrightarrow{\;\mathrm{QFT}^\dagger\;}\; |m\rangle \quad\text{when } \varphi = m/2^t`,
        caption: "The counting register after the controlled powers, and the result of the inverse QFT for an exact t-bit phase.",
      },
      {
        kind: "text",
        md: String.raw`Multiplying the wire states gives the left side of the formula above, with $y = \sum_k y_k 2^k$ and wire 0 as the least significant bit. Compare it with the QFT definition: if $\varphi = m/2^t$, the counting register is exactly $\mathrm{QFT}|m\rangle$. Applying the inverse QFT then returns $|m\rangle$, and measuring the counting wires gives the integer $m$ with certainty. Then $\varphi = m/2^t$.

The T gate is a concrete case. It multiplies $|1\rangle$ by $e^{i\pi/4} = e^{2\pi i/8}$, so $|1\rangle$ is an eigenstate with $\varphi = 1/8$. With $t = 3$ we expect $m = 1$. The powers are $T^1 = T$, $T^2 = S$ and $T^4 = Z$, so the controlled gates are controlled-T from wire 0, controlled-S from wire 1 and controlled-Z from wire 2. The target is wire 3, initialised to $|1\rangle$.`,
      },
      {
        kind: "circuit",
        id: "qpe-t-gate",
        title: "Phase estimation of the T gate",
        qubits: 4,
        circuit: {
          init: [0, 0, 0, 1],
          cols: [
            ["H", "H", "H"],
            ["•", 1, 1, "Z^¼"],
            [1, "•", 1, "Z^½"],
            [1, 1, "•", "Z"],
            ["QFT†3"],
          ],
        },
        expect: { "1001": 1 },
        md: String.raw`By hand: with $\varphi = 1/8$ the counting state is $\tfrac{1}{\sqrt{8}}\sum_y e^{2\pi i\, y/8}|y\rangle = \mathrm{QFT}|1\rangle$. The inverse QFT gives $|001\rangle$ on wires 2, 1, 0, so wire 0 holds 1 and wires 1, 2 hold 0. The target wire 3 stays at 1. The label is read with wire 3 leftmost, so the only outcome is $1001$ with probability 1. Counting wires 0 to 2 read $001$, which is $m = 1$.`,
      },
      {
        kind: "callout",
        tone: "note",
        title: "Where this is used",
        md: String.raw`Shor's factoring algorithm is phase estimation applied to the unitary that multiplies a number by $a$ modulo $N$. The eigenphases of that unitary encode the period of $a^x \bmod N$, and the period leads to the factors. This lesson does not build that unitary, and nothing here says anything about what current devices can run.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`A unitary has $U|u\rangle = e^{2\pi i\cdot 3/8}|u\rangle$. With 3 counting qubits, what do the counting wires read?`,
        choices: [
          { id: "a", text: "011, with certainty" },
          { id: "b", text: "001, with certainty" },
          { id: "c", text: "A uniform spread over all outcomes" },
        ],
        answer: "a",
        explanation: String.raw`$\varphi = 3/8$ is an exact 3-bit fraction, $m = \varphi \cdot 2^3 = 3 = 011_2$. The register is $\mathrm{QFT}|3\rangle$ and the inverse QFT returns $|3\rangle$.`,
      },
      {
        id: "q2",
        prompt: "Why is the target state unchanged by the controlled-U powers?",
        choices: [
          { id: "a", text: "Because the target is measured first" },
          { id: "b", text: "Because it is an eigenstate of U, so only a phase is applied, and that phase is kicked back to the control" },
          { id: "c", text: "Because U is the identity" },
        ],
        answer: "b",
        explanation: String.raw`$U^{2^k}|u\rangle = e^{2\pi i\varphi 2^k}|u\rangle$. The target factor is the same on both control branches, so the phase is a relative phase on the control wire.`,
      },
    ],
    recap: [
      String.raw`Controlled-$U^{2^k}$ from counting wire $k$ puts the phase $e^{2\pi i\varphi 2^k}$ on that wire by kickback; the target eigenstate is unchanged.`,
      String.raw`For $\varphi = m/2^t$ the counting register equals $\mathrm{QFT}|m\rangle$, so the inverse QFT returns $m$ exactly.`,
      String.raw`For the T gate with 3 counting wires the engine gives the single outcome $1001$: target 1, counting wires reading $001 = 1 = \varphi\cdot 8$.`,
    ],
  },
  {
    id: "qpe/precision",
    moduleId: "qpe",
    title: "Precision and failure",
    summary: "See what happens when the phase is not an exact t-bit fraction.",
    minutes: 13,
    objectives: [
      "Derive the probability of each outcome when $\\varphi$ is not a $t$-bit fraction.",
      "Compute the outcome distribution for $\\varphi = 1/3$ with three counting wires.",
      "Say how adding counting wires changes the precision.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`Most phases are not exact $t$-bit fractions. The value $\varphi = 1/3$ has the infinite binary expansion $0.010101\ldots$, so no number of counting wires gets it exactly. The phase estimation circuit still runs; it just stops giving one certain answer.

Let $N = 2^t$. The counting register before the inverse QFT is $N^{-1/2}\sum_y e^{2\pi i\varphi y}|y\rangle$. The inverse QFT gives the outcome $m$ an amplitude equal to $\frac{1}{N}\sum_{y=0}^{N-1} e^{2\pi i y(\varphi - m/N)}$. Write $\delta = \varphi - m/N$, the distance from $\varphi$ to the candidate $m/N$. The sum is a geometric series, and taking the squared magnitude gives the probability:`,
      },
      {
        kind: "math",
        tex: String.raw`P(m) = \frac{\sin^2(\pi N \delta)}{N^2 \sin^2(\pi \delta)}, \qquad \delta = \varphi - \frac{m}{N}`,
        caption: "When delta = 0 this is 1. Otherwise it is largest for the m whose m/N is closest to phi.",
      },
      {
        kind: "text",
        md: String.raw`Apply it to $\varphi = 1/3$, $N = 8$. Here $N\varphi = 8/3 \approx 2.67$, so the nearest integer is $m = 3$ with $\delta = 1/3 - 3/8 = -1/24$. Then $N\delta = -1/3$, $\sin^2(\pi/3) = 3/4$ and $\sin^2(\pi/24) \approx 0.01704$, so $P(3) = 0.75/(64 \cdot 0.01704) \approx 0.688$. The next neighbour $m = 2$ has $\delta = 1/12$, $\sin^2(2\pi/3) = 3/4$, $\sin^2(\pi/12) \approx 0.06699$, so $P(2) \approx 0.175$. Continuing, $P(4) = 0.75/16 \approx 0.047$ and $P(1) \approx 0.032$, with the remaining four outcomes between 0.012 and 0.019. The eight probabilities sum to 1.

So the peak is at $m = 3$ (counting wires read $011$) and about 69% of runs return it. Reading $m = 3$ gives the estimate $3/8 = 0.375$ against the true $0.333$. The error is below $1/16$ here, and about one run in three (31%) gives a different answer.`,
      },
      {
        kind: "callout",
        tone: "warning",
        title: "A single run does not certify the answer",
        md: String.raw`A known result bounds the chance of getting one of the two closest $t$-bit values below by about $0.81$, and the single nearest by at least $4/\pi^2 \approx 0.405$. To estimate $\varphi$ to $n$ bits with high confidence you add extra counting wires beyond $n$, and each extra wire halves the spacing $1/N$ between candidates. Cost grows with it: counting wire $k$ uses $U^{2^k}$, so the largest power doubles with every added wire.`,
      },
      {
        kind: "text",
        md: String.raw`The circuit below is the circuit from the last lesson, but the controlled gates are now Z^ft gates. With argument $f$ the gate applies the phase $e^{i\pi f}$ to $|1\rangle$. We need $e^{2\pi i\varphi 2^k}$ with $\varphi = 1/3$, so $f = 2\varphi\, 2^k = 2/3, 4/3, 8/3$ for $k = 0, 1, 2$. Run it in the lab and compare the eight bars with the numbers above. The target wire stays 1, so every label starts with 1.`,
      },
      {
        kind: "circuit",
        id: "qpe-one-third",
        title: "Phase estimation with phi = 1/3",
        qubits: 4,
        circuit: {
          init: [0, 0, 0, 1],
          cols: [
            ["H", "H", "H"],
            ["•", 1, 1, { id: "Z^ft", arg: "2/3" }],
            [1, "•", 1, { id: "Z^ft", arg: "4/3" }],
            [1, 1, "•", { id: "Z^ft", arg: "8/3" }],
            ["QFT†3"],
          ],
        },
        expect: {
          "1000": 0.016,
          "1001": 0.032,
          "1010": 0.175,
          "1011": 0.688,
          "1100": 0.047,
          "1101": 0.019,
          "1110": 0.013,
          "1111": 0.012,
        },
        md: String.raw`By hand, from $P(m) = \sin^2(8\pi\delta)/(64\sin^2(\pi\delta))$ with $\delta = 1/3 - m/8$: $P(3) \approx 0.688$, $P(2) \approx 0.175$, $P(4) \approx 0.047$, $P(1) \approx 0.032$, $P(5) \approx 0.019$, $P(0) = 1/64 \approx 0.016$, $P(6) \approx 0.013$, $P(7) \approx 0.012$. The label is the target bit 1 followed by the counting bits, so $m = 3$ is $1011$. The values are rounded to 3 decimals.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`With $\varphi = 1/3$ and 3 counting wires, which counting-wire outcome is most likely?`,
        choices: [
          { id: "a", text: "010" },
          { id: "b", text: "011" },
          { id: "c", text: "100" },
        ],
        answer: "b",
        explanation: String.raw`$\varphi \cdot 8 = 8/3 \approx 2.67$, and the closest integer is 3, which is $011$ in binary. The calculation gives $P(3) \approx 0.688$.`,
      },
      {
        id: "q2",
        prompt: "You add one counting wire to a phase estimation circuit. What changes?",
        choices: [
          { id: "a", text: "The spacing between candidate phases halves, but the largest controlled power doubles" },
          { id: "b", text: "Nothing, the outcome distribution is the same" },
          { id: "c", text: "The estimate is now always exact" },
        ],
        answer: "a",
        explanation: String.raw`Candidates are $m/2^t$, so one more wire halves their spacing. The new wire controls $U^{2^t}$, twice the previous largest power. The result is still not exact for a phase like $1/3$.`,
      },
    ],
    recap: [
      String.raw`If $\varphi$ is not a $t$-bit fraction, outcome $m$ has probability $\sin^2(\pi N\delta)/(N^2\sin^2(\pi\delta))$ with $\delta = \varphi - m/N$.`,
      String.raw`For $\varphi = 1/3$ and $t = 3$ the peak is $011$ with $P \approx 0.688$, then $010$ with $0.175$; the other six outcomes share the remaining 0.137.`,
      String.raw`More counting wires give finer candidates but need larger controlled powers, and one run does not certify the estimate.`,
    ],
  },
];
