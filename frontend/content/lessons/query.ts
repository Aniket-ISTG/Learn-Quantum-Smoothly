import type { Lesson } from "../types";

export const LESSONS: Lesson[] = [
  {
    id: "deutsch-jozsa/oracles",
    moduleId: "deutsch-jozsa",
    title: "Oracles",
    summary: "Define the oracle U_f, constant versus balanced functions and the classical query cost.",
    minutes: 11,
    objectives: [
      "Define the oracle $U_f$ on basis states and say why it is reversible.",
      "Tell a constant function from a balanced one.",
      "Count the queries a deterministic classical algorithm needs and state what that count does and does not prove.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`A query algorithm studies a function through a black box. You are given a Boolean function $f$ that maps an $n$-bit string $x$ to one bit, $f(x) \in \{0, 1\}$. You may not look inside it, only call it, and the cost of an algorithm is the number of calls, called queries. The question for this track is how many queries are needed to learn a property of $f$.

On a quantum computer the black box is a unitary gate $U_f$, the oracle. It acts on $n$ input wires and one extra wire, the ancilla. On basis states it is defined by

$$U_f\,|x\rangle|y\rangle = |x\rangle|y \oplus f(x)\rangle,$$

where $\oplus$ is addition modulo 2. The input $x$ passes through unchanged and $f(x)$ is XORed into the ancilla $y$. Applying $U_f$ twice returns $y$, so the gate is its own inverse. That makes it reversible and therefore unitary, even when $f$ itself is not reversible.

In every lesson of this track the inputs sit on wires $0$ to $n-1$ and the ancilla on wire $n$. Wire 0 is the rightmost bit of a basis label, so the ancilla is the leftmost bit.`,
      },
      {
        kind: "text",
        md: String.raw`Deutsch-Jozsa asks about a promise. The function $f$ is either constant, with the same value on all $2^n$ inputs, or balanced, with value 0 on exactly half the inputs and 1 on the other half. You are promised it is one of the two and must say which. For $n = 2$ the constant functions are $f = 0$ and $f = 1$. A balanced example is $f(x) = x_0 \oplus x_1$, which is 1 on the inputs 01 and 10 and 0 on 00 and 11.

A classical algorithm that must never be wrong queries inputs one at a time. After $2^{n-1}$ queries that all agree it still cannot be sure, because a balanced function could be using the other half of the inputs for the other value. One more query settles it. So the worst case for a deterministic classical algorithm is $2^{n-1} + 1$ queries.`,
      },
      {
        kind: "math",
        tex: String.raw`q_{\text{classical, exact}} = 2^{n-1} + 1, \qquad q_{\text{quantum, exact}} = 1`,
        caption: "Worst-case query counts for an algorithm that is never wrong. The quantum count is derived in the Deutsch-Jozsa lesson.",
      },
      {
        kind: "callout",
        tone: "warning",
        title: "What the count does not show",
        md: String.raw`The gap between $2^{n-1}+1$ and 1 holds for algorithms that are never wrong. A randomized classical algorithm that accepts a small error needs only a few queries: if $k$ independent random queries all return the same value, a balanced function has fooled it with probability at most $2^{1-k}$. So Deutsch-Jozsa is an exact separation on a promise problem. It is not evidence that quantum computers beat practical classical methods.`,
      },
      {
        kind: "text",
        md: String.raw`The circuit below is the smallest oracle. There is one input wire (wire 0), so $n = 1$, and the function is $f(x) = x$, which is balanced because it is 0 on one input and 1 on the other. Computing $y \oplus x$ into the ancilla is exactly a CNOT whose control is wire 0 and whose target is wire 1. The first gate, X, sets the input to $x = 1$ so that the oracle has something to copy.`,
      },
      {
        kind: "circuit",
        id: "oracle-cnot",
        title: "A one-bit oracle for f(x) = x",
        qubits: 2,
        circuit: { cols: [["X"], ["•", "X"]] },
        expect: { "11": 1 },
        md: String.raw`By hand: wire 0 holds $x = 1$ after the X and wire 1 holds $y = 0$. The oracle gives $|x\rangle|y \oplus f(x)\rangle = |1\rangle|0 \oplus 1\rangle = |1\rangle|1\rangle$. Writing wire 1 on the left, the label is 11 with probability 1. Remove the X in the lab and the label stays 00, because $f(0) = 0$.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`For $n = 5$ inputs, how many queries can a deterministic classical algorithm need in the worst case to be sure whether $f$ is constant or balanced?`,
        choices: [
          { id: "a", text: "16" },
          { id: "b", text: "17" },
          { id: "c", text: "32" },
        ],
        answer: "b",
        explanation: String.raw`The worst case is $2^{n-1} + 1 = 2^4 + 1 = 17$. After 16 agreeing answers one more query is still needed.`,
      },
      {
        id: "q2",
        prompt: String.raw`The ancilla starts as $y = 1$ and the oracle is applied to an input with $f(x) = 1$. What is the ancilla afterwards?`,
        choices: [
          { id: "a", text: "0" },
          { id: "b", text: "1" },
          { id: "c", text: "It depends on x" },
        ],
        answer: "a",
        explanation: String.raw`The ancilla becomes $y \oplus f(x) = 1 \oplus 1 = 0$.`,
      },
      {
        id: "q3",
        prompt: String.raw`Which function on two input bits is balanced?`,
        choices: [
          { id: "a", text: String.raw`$f(x) = 0$` },
          { id: "b", text: String.raw`$f(x) = x_0$` },
          { id: "c", text: String.raw`$f(x) = 1$` },
        ],
        answer: "b",
        explanation: String.raw`$f(x) = x_0$ is 1 on two of the four inputs and 0 on the other two. The other two choices are constant.`,
      },
    ],
    recap: [
      String.raw`The oracle $U_f|x\rangle|y\rangle = |x\rangle|y \oplus f(x)\rangle$ is reversible, so it is a legal quantum gate for any $f$.`,
      String.raw`A deterministic classical algorithm needs $2^{n-1}+1$ queries in the worst case to tell constant from balanced.`,
      String.raw`That gap is exact-versus-exact; a randomized classical algorithm with small error needs only a few queries.`,
    ],
  },
  {
    id: "deutsch-jozsa/phase-kickback",
    moduleId: "deutsch-jozsa",
    title: "Phase kickback",
    summary: "Put the ancilla in |-> so the oracle writes (-1)^f(x) onto the input as a phase.",
    minutes: 12,
    objectives: [
      "Prepare the ancilla in $|-\\rangle$ and compute $U_f|x\\rangle|-\\rangle$.",
      "Explain why the oracle then acts as a phase $(-1)^{f(x)}$ on the input.",
      "Predict the outcome of a one-bit kickback circuit.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The oracle writes $f(x)$ into the ancilla as a bit. Phase kickback turns that bit into a sign on the input instead. The trick is the ancilla's starting state. Use $|-\rangle = (|0\rangle - |1\rangle)/\sqrt{2}$, which the lab creates with the init value "-" or with X followed by H. Then

$$U_f|x\rangle|-\rangle = \frac{1}{\sqrt{2}}\Big(|x\rangle|f(x)\rangle - |x\rangle|1 \oplus f(x)\rangle\Big).$$

If $f(x) = 0$ this is $|x\rangle|-\rangle$, unchanged. If $f(x) = 1$ the two terms trade places and the bracket becomes $|1\rangle - |0\rangle$, which is $-(|0\rangle - |1\rangle)$, so the result is $-|x\rangle|-\rangle$. Both cases fit one formula.`,
      },
      {
        kind: "math",
        tex: String.raw`U_f\,|x\rangle|-\rangle = (-1)^{f(x)}\,|x\rangle|-\rangle`,
        caption: "Phase kickback: the answer f(x) is kicked back onto the input as a sign.",
      },
      {
        kind: "text",
        md: String.raw`The ancilla is $|-\rangle$ before and after, so it stays in a product state with the inputs and can be ignored. The whole effect of the oracle is the sign $(-1)^{f(x)}$ on the input. Because $U_f$ is linear, the same holds for superpositions: an input $\sum_x a_x|x\rangle$ becomes $\sum_x a_x(-1)^{f(x)}|x\rangle$, still tensored with $|-\rangle$. One query has applied $f$ to every input at once, but only as signs, and signs are invisible to a computational-basis measurement.`,
      },
      {
        kind: "callout",
        tone: "insight",
        title: "Why |-> and not |0>",
        md: String.raw`With the ancilla in $|0\rangle$, a superposition input gives $\sum_x a_x|x\rangle|f(x)\rangle$, which entangles the input with the answer. With $|-\rangle$ the answer becomes a relative phase between inputs. Relative phases are what interference can convert into a measurable outcome, as in the interference lesson, and that is how the next lesson reads $f$ out.`,
      },
      {
        kind: "text",
        md: String.raw`The circuit below uses one input wire and the function $f(x) = x$ again. The ancilla on wire 1 starts in $|-\rangle$. An H on wire 0 makes the input $|+\rangle$, the CNOT is the oracle, and a final H on each wire reads the result. The final H on the ancilla is there only to return $|-\rangle$ to the definite state $|1\rangle$. We always end this way in the track, so every outcome is deterministic and easy to check.`,
      },
      {
        kind: "circuit",
        id: "kickback",
        title: "Kickback with one input",
        qubits: 2,
        circuit: { cols: [["H"], ["•", "X"], ["H", "H"]], init: [0, "-"] },
        expect: { "11": 1 },
        md: String.raw`By hand: after H the state is $|+\rangle|-\rangle$. The oracle multiplies the $|0\rangle$ term by $(-1)^{f(0)} = 1$ and the $|1\rangle$ term by $(-1)^{f(1)} = -1$, giving $\tfrac{1}{\sqrt{2}}(|0\rangle - |1\rangle)|-\rangle = |-\rangle|-\rangle$. The input phase flipped from $|+\rangle$ to $|-\rangle$ and the ancilla did not change. Then $H|-\rangle = |1\rangle$ on both wires, so the label is 11 with probability 1.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`The ancilla is $|-\rangle$ and $f(x) = 1$. What does the oracle do to the input $|x\rangle$?`,
        choices: [
          { id: "a", text: String.raw`It changes $x$ to a different input.` },
          { id: "b", text: String.raw`It multiplies the state by $-1$.` },
          { id: "c", text: "Nothing at all." },
        ],
        answer: "b",
        explanation: String.raw`The result is $(-1)^{f(x)}|x\rangle|-\rangle = -|x\rangle|-\rangle$. The input label is unchanged and only its sign flips.`,
      },
      {
        id: "q2",
        prompt: String.raw`After the oracle with the ancilla in $|-\rangle$, how are the input register and the ancilla related?`,
        choices: [
          { id: "a", text: "Entangled" },
          { id: "b", text: String.raw`A product state, with the ancilla still $|-\rangle$` },
          { id: "c", text: String.raw`The ancilla has become $|+\rangle$` },
        ],
        answer: "b",
        explanation: String.raw`The state is $\big(\sum_x a_x(-1)^{f(x)}|x\rangle\big) \otimes |-\rangle$, a product with the ancilla unchanged.`,
      },
      {
        id: "q3",
        prompt: "In the circuit above, what changes if you delete the final H on wire 1?",
        choices: [
          { id: "a", text: "Wire 0 reads 0 instead of 1." },
          { id: "b", text: "Wire 1 reads 0 or 1 at random." },
          { id: "c", text: "Nothing changes." },
        ],
        answer: "b",
        explanation: String.raw`Without that H the ancilla is still $|-\rangle$, which gives 0 or 1 with probability $1/2$ each. Wire 0 still reads 1.`,
      },
    ],
    recap: [
      String.raw`With the ancilla in $|-\rangle$ the oracle acts as $|x\rangle \mapsto (-1)^{f(x)}|x\rangle$ and leaves the ancilla alone.`,
      String.raw`One query puts the value of $f$ on every input into a phase, but a phase is not directly readable.`,
      String.raw`The track ends with H on the ancilla to return it to $|1\rangle$, so outcomes are deterministic.`,
    ],
  },
  {
    id: "deutsch-jozsa/algorithm",
    moduleId: "deutsch-jozsa",
    title: "Deutsch-Jozsa",
    summary: "Run the algorithm for n = 2 and read constant or balanced from one query.",
    minutes: 14,
    objectives: [
      "List the steps of the Deutsch-Jozsa circuit and its single oracle query.",
      "Derive the final state and the amplitude of the all-zero outcome.",
      "Explain why an all-zero reading means constant and anything else means balanced.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The circuit has five steps. Put the ancilla in $|-\rangle$ and leave the $n$ input wires in $|0\ldots0\rangle$. Apply H to every input wire. Apply the oracle once. Apply H to every input wire again. Finally apply H to the ancilla to return it to $|1\rangle$, then read the input wires. If they all read 0, $f$ is constant. Any other reading means $f$ is balanced.

To follow the amplitudes we need one identity. For a single bit, $H|x\rangle = (|0\rangle + (-1)^x|1\rangle)/\sqrt{2}$. Multiplying this out over $n$ wires gives

$$H^{\otimes n}|x\rangle = \frac{1}{\sqrt{2^n}} \sum_{z} (-1)^{x \cdot z} |z\rangle,$$

where $x \cdot z = x_0 z_0 \oplus \dots \oplus x_{n-1} z_{n-1}$ is the bitwise product summed modulo 2. The sum runs over all $n$-bit strings $z$.`,
      },
      {
        kind: "text",
        md: String.raw`Now track the inputs, ignoring the ancilla, which stays $|-\rangle$. After the first layer of H gates the state is $\frac{1}{\sqrt{2^n}}\sum_x |x\rangle$. After the oracle, kickback has put a sign on each term. After the second layer, the amplitude of the outcome $|z\rangle$ collects a contribution from every $x$.`,
      },
      {
        kind: "math",
        tex: String.raw`H^{\otimes n}\,\frac{1}{\sqrt{2^n}}\sum_x (-1)^{f(x)} |x\rangle = \sum_z \left[\frac{1}{2^n}\sum_x (-1)^{f(x) + x \cdot z}\right] |z\rangle`,
        caption: "The final input state. The bracket is the amplitude of the outcome z.",
      },
      {
        kind: "text",
        md: String.raw`Set $z = 0\ldots0$. Then $x \cdot z = 0$ for every $x$, and the amplitude is $\frac{1}{2^n}\sum_x (-1)^{f(x)}$. If $f$ is constant, every term is the same sign and the amplitude is $+1$ or $-1$, so the all-zero outcome has probability 1. If $f$ is balanced, half the terms are $+1$ and half are $-1$, so the sum is 0 and the all-zero outcome has probability 0. The squared amplitudes sum to 1, so a balanced function puts all its weight on other outcomes. This is destructive interference at the all-zero outcome, built by the oracle.

The oracle was called once, whatever $n$ is. A deterministic classical algorithm needs $2^{n-1}+1$ queries in the worst case, which is 3 for $n = 2$. As the previous lesson said, that gap is against exact classical algorithms only.`,
      },
      {
        kind: "callout",
        tone: "warning",
        title: "The promise matters",
        md: String.raw`If $f$ is neither constant nor balanced, nothing is guaranteed. For $n = 2$ take $f$ equal to 1 only on input 00. Then $\sum_x(-1)^{f(x)} = -1 + 1 + 1 + 1 = 2$, the all-zero amplitude is $2/4 = 1/2$ and the all-zero probability is $1/4$. The reading is then neither certain nor impossible, and the algorithm cannot classify $f$.`,
      },
      {
        kind: "text",
        md: String.raw`The first circuit below runs $n = 2$ with the balanced function $f(x) = x_0 \oplus x_1$. The oracle is two CNOTs, one from each input wire to the ancilla on wire 2. The second circuit uses the constant function $f(x) = 1$, whose oracle is a single X on the ancilla. It only changes the sign of the whole state, which is a global phase, and the inputs return to 00.`,
      },
      {
        kind: "circuit",
        id: "dj-balanced",
        title: "Deutsch-Jozsa, balanced f = x0 xor x1",
        qubits: 3,
        circuit: {
          cols: [
            ["H", "H"],
            ["•", 1, "X"],
            [1, "•", "X"],
            ["H", "H", "H"],
          ],
          init: [0, 0, "-"],
        },
        expect: { "111": 1 },
        md: String.raw`By hand: with $z = (z_1 z_0)$ the sign is $(-1)^{x_0 \oplus x_1 \oplus x \cdot z} = \prod_i (-1)^{x_i(1 + z_i)}$, so the sum over $x$ factorises into one sum per bit. Each bit gives $\sum_{x_i}(-1)^{x_i(1+z_i)}$, which is 2 if $z_i = 1$ and 0 if $z_i = 0$. The amplitude of $z = 11$ is $\frac{1}{4}\cdot 2 \cdot 2 = 1$ and every other $z$ has amplitude 0. The inputs read 1 and 1, nonzero, so the function is balanced. The ancilla ends in $|1\rangle$, so the label is 111.`,
      },
      {
        kind: "circuit",
        id: "dj-constant",
        title: "Deutsch-Jozsa, constant f = 1",
        qubits: 3,
        circuit: {
          cols: [
            ["H", "H"],
            [1, 1, "X"],
            ["H", "H", "H"],
          ],
          init: [0, 0, "-"],
        },
        expect: { "100": 1 },
        md: String.raw`By hand: $X|-\rangle = -|-\rangle$, so the oracle multiplies the whole state by $-1$. The all-zero amplitude is $\frac{1}{4}\sum_x (-1)^1 = -1$, probability 1. The inputs read 00 and the ancilla reads 1, so the label is 100. Delete the X for $f = 0$ and the label is the same.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`With $n = 3$ the input wires read 000 at the end. What do you conclude, given the promise?`,
        choices: [
          { id: "a", text: String.raw`$f$ is balanced.` },
          { id: "b", text: String.raw`$f$ is constant.` },
          { id: "c", text: "Nothing, because 000 is also a possible balanced result." },
        ],
        answer: "b",
        explanation: String.raw`For a balanced function the all-zero amplitude is exactly 0, so 000 cannot occur. Under the promise it means constant.`,
      },
      {
        id: "q2",
        prompt: "How many oracle queries does the circuit use for n input wires?",
        choices: [
          { id: "a", text: "One" },
          { id: "b", text: String.raw`$n$` },
          { id: "c", text: String.raw`$2^{n-1} + 1$` },
        ],
        answer: "a",
        explanation: String.raw`The oracle appears once between the two layers of Hadamards, for every $n$.`,
      },
      {
        id: "q3",
        prompt: String.raw`Why is the all-zero amplitude 0 for a balanced function?`,
        choices: [
          { id: "a", text: String.raw`Half of the terms $(-1)^{f(x)}$ are $+1$ and half are $-1$, so they cancel.` },
          { id: "b", text: String.raw`The final Hadamards set the amplitude to 0.` },
          { id: "c", text: "The ancilla absorbs it." },
        ],
        answer: "a",
        explanation: String.raw`The amplitude is $\frac{1}{2^n}\sum_x(-1)^{f(x)}$. Equal numbers of $+1$ and $-1$ terms sum to 0.`,
      },
    ],
    recap: [
      String.raw`The circuit is H on inputs, one oracle query with the ancilla in $|-\rangle$, H on inputs, then read.`,
      String.raw`The all-zero amplitude is $\frac{1}{2^n}\sum_x(-1)^{f(x)}$: magnitude 1 for constant $f$, 0 for balanced $f$.`,
      String.raw`The result holds only under the promise, and the one-query advantage is over exact classical algorithms.`,
    ],
  },
  {
    id: "bernstein-vazirani/hidden-string",
    moduleId: "bernstein-vazirani",
    title: "The hidden-string problem",
    summary: "Define f(x) = s.x mod 2 and build its oracle from CNOTs.",
    minutes: 11,
    objectives: [
      "Define the function $f(x) = s \\cdot x \\bmod 2$ for a hidden string $s$.",
      "Build its oracle from CNOT gates, one per 1 in $s$.",
      "Count the queries a classical algorithm needs to find $s$.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`A friend picks a secret $n$-bit string $s$ and gives you a black box for the function

$$f(x) = s \cdot x \bmod 2 = s_0 x_0 \oplus s_1 x_1 \oplus \dots \oplus s_{n-1} x_{n-1}.$$

Each $s_i$ is a bit, and $f(x)$ is the parity of the bits of $x$ at the positions where $s$ has a 1. Your task is to find $s$. We follow the app convention: bit $s_i$ belongs to wire $i$, so when $s$ is written as a string its last character is $s_0$. The string 101 means $s_0 = 1$, $s_1 = 0$, $s_2 = 1$. The same convention applies to $x$.

Classically the best you can do is to ask one bit at a time. Query the input with a single 1 at position $i$ and nothing else. The answer is $s \cdot x = s_i$. Repeat for every $i$ and you have $s$ after $n$ queries. You cannot do better with certainty: each query returns one bit, and $s$ is one of $2^n$ possibilities, which takes $n$ bits to tell apart.`,
      },
      {
        kind: "math",
        tex: String.raw`f(x) = \bigoplus_{i=0}^{n-1} s_i x_i, \qquad q_{\text{classical}} = n`,
        caption: "The hidden-string function and the classical number of queries.",
      },
      {
        kind: "text",
        md: String.raw`The oracle for this $f$ needs no new gate. The oracle XORs $f(x)$ into the ancilla, and a CNOT from wire $i$ to the ancilla XORs the bit $x_i$ into it. Place one CNOT for each position where $s_i = 1$ and none where $s_i = 0$. The ancilla then collects exactly $\bigoplus_i s_i x_i = s \cdot x$. The oracle has as many CNOTs as $s$ has ones.`,
      },
      {
        kind: "callout",
        tone: "note",
        title: "A link back to Deutsch-Jozsa",
        md: String.raw`The balanced example $f(x) = x_0 \oplus x_1$ from the Deutsch-Jozsa lesson is the case $s = 11$. Every $s \neq 0$ gives a balanced function, because the parity of a nonempty set of bits is 1 on exactly half the inputs, and $s = 0$ gives the constant function 0. So Bernstein-Vazirani uses the same circuit as Deutsch-Jozsa and asks it a richer question: which balanced function, rather than whether balanced.`,
      },
      {
        kind: "text",
        md: String.raw`The circuit below takes $s = 11$ on two inputs and tests the oracle on one classical input. The X gates set the inputs to $x = 11$, and the two CNOTs, from wire 0 and wire 1 to the ancilla on wire 2, write $f(11)$ into the ancilla. This is one classical query, and it returns a single bit. That is all a classical algorithm learns from one call, and the next lesson shows how a quantum circuit extracts all of $s$ from one call instead.`,
      },
      {
        kind: "circuit",
        id: "bv-oracle-test",
        title: "Oracle for s = 11 on input 11",
        qubits: 3,
        circuit: {
          cols: [
            ["X", "X"],
            ["•", 1, "X"],
            [1, "•", "X"],
          ],
        },
        expect: { "011": 1 },
        md: String.raw`By hand: the inputs are $x_0 = 1$ and $x_1 = 1$ and the ancilla starts at 0. The first CNOT makes it $0 \oplus 1 = 1$ and the second makes it $1 \oplus 1 = 0$, which equals $s \cdot x = 1\cdot 1 \oplus 1 \cdot 1 = 0$. The inputs pass through unchanged, so the label, with the ancilla on the left, is 011 with probability 1.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`The secret is $s = 101$ (last character is $s_0$). What is $f(110)$, using the same convention for $x$?`,
        choices: [
          { id: "a", text: "0" },
          { id: "b", text: "1" },
          { id: "c", text: "It cannot be computed without the oracle." },
        ],
        answer: "b",
        explanation: String.raw`For $x = 110$ we have $x_0 = 0$, $x_1 = 1$, $x_2 = 1$. Then $f = 1\cdot 0 \oplus 0 \cdot 1 \oplus 1 \cdot 1 = 1$.`,
      },
      {
        id: "q2",
        prompt: String.raw`Which CNOTs build the oracle for $s = 101$ with the ancilla on wire 3?`,
        choices: [
          { id: "a", text: "Wire 1 to wire 3 only" },
          { id: "b", text: "Wire 0 to wire 3 and wire 2 to wire 3" },
          { id: "c", text: "Wires 0, 1 and 2 each to wire 3" },
        ],
        answer: "b",
        explanation: String.raw`One CNOT for each 1 in $s$. Bits $s_0$ and $s_2$ are 1, so wires 0 and 2 are the controls.`,
      },
      {
        id: "q3",
        prompt: String.raw`How many classical queries are needed to find an $n$-bit hidden string with certainty?`,
        choices: [
          { id: "a", text: "1" },
          { id: "b", text: String.raw`$n$` },
          { id: "c", text: String.raw`$2^n$` },
        ],
        answer: "b",
        explanation: String.raw`Each query returns one bit and there are $2^n$ candidates, so at least $n$ queries are needed, and querying each single-bit input uses exactly $n$.`,
      },
    ],
    recap: [
      String.raw`The hidden-string function is $f(x) = s \cdot x \bmod 2$, with bit $s_i$ on wire $i$.`,
      String.raw`Its oracle is one CNOT from wire $i$ to the ancilla for every $i$ where $s_i = 1$.`,
      String.raw`A classical algorithm needs $n$ queries to recover $s$, one bit per query.`,
    ],
  },
  {
    id: "bernstein-vazirani/algorithm",
    moduleId: "bernstein-vazirani",
    title: "Bernstein-Vazirani",
    summary: "Recover a three-bit hidden string with a single oracle query.",
    minutes: 13,
    objectives: [
      "Run the Deutsch-Jozsa circuit on $f(x) = s \\cdot x \\bmod 2$.",
      "Show why the input register ends in $|s\\rangle$.",
      "State the query count and what it does not say about total gates.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The Bernstein-Vazirani circuit is the Deutsch-Jozsa circuit unchanged: ancilla in $|-\rangle$, H on the inputs, one oracle query, H on the inputs again, then H on the ancilla so that it reads 1. The difference is in how we read the answer. The input wires now spell out the hidden string $s$ itself.

Follow the state. After the first layer of H, and with the oracle's kickback phase $(-1)^{s \cdot x}$ applied, the inputs are in the state $\frac{1}{\sqrt{2^n}}\sum_x (-1)^{s \cdot x}|x\rangle$. Compare it with the identity from the Deutsch-Jozsa lesson, $H^{\otimes n}|s\rangle = \frac{1}{\sqrt{2^n}}\sum_x (-1)^{s \cdot x}|x\rangle$. They are the same state. So the inputs are exactly $H^{\otimes n}|s\rangle$, and since $H^{\otimes n}$ is its own inverse, the second layer of H returns $|s\rangle$.`,
      },
      {
        kind: "math",
        tex: String.raw`\sum_x (-1)^{x \cdot w} = \begin{cases} 2^n & \text{if } w = 0\ldots0 \\ 0 & \text{otherwise} \end{cases}`,
        caption: "Equal numbers of +1 and -1 terms cancel unless w is all zeros.",
      },
      {
        kind: "text",
        md: String.raw`The same result follows from the amplitude formula. After the second layer the amplitude of $|z\rangle$ is $\frac{1}{2^n}\sum_x (-1)^{s \cdot x + z \cdot x} = \frac{1}{2^n}\sum_x (-1)^{x \cdot (s \oplus z)}$. By the sum above this is 1 when $s \oplus z$ is all zeros, that is when $z = s$, and 0 for every other $z$. It is the all-zero cancellation of Deutsch-Jozsa, shifted to the point $s$.

The circuit queries the oracle once, against $n$ queries classically. Be exact about what that saves. The oracle here is a list of at most $n$ CNOTs, so anyone who can see inside it reads $s$ off the gates. The saving is in the number of oracle calls, the model in which the oracle is a black box. It is not a claim about total gate count or about practical problems.`,
      },
      {
        kind: "callout",
        tone: "insight",
        title: "The string s = 000",
        md: String.raw`If $s = 0\ldots0$ the oracle does nothing and $f$ is constant 0. The circuit reads 000 on the inputs. This matches the Deutsch-Jozsa rule that an all-zero reading means constant.`,
      },
      {
        kind: "text",
        md: String.raw`The circuit below uses $s = 101$ on three inputs, with the ancilla on wire 3. Bit $s_0 = 1$ and $s_2 = 1$, so the oracle is a CNOT from wire 0 and one from wire 2, both targeting wire 3. The last column puts H on all four wires: the second layer on the inputs and the final H on the ancilla.`,
      },
      {
        kind: "circuit",
        id: "bv-101",
        title: "Bernstein-Vazirani, s = 101",
        qubits: 4,
        circuit: {
          cols: [
            ["H", "H", "H"],
            ["•", 1, 1, "X"],
            [1, 1, "•", "X"],
            ["H", "H", "H", "H"],
          ],
          init: [0, 0, 0, "-"],
        },
        expect: { "1101": 1 },
        md: String.raw`By hand: the oracle multiplies each $|x\rangle$ by $(-1)^{x_0 \oplus x_2}$, which is $(-1)^{s \cdot x}$ for $s = 101$. The input state is $H^{\otimes 3}|101\rangle$, and the last H layer maps it back to $|101\rangle$. Wire 0 reads 1, wire 1 reads 0 and wire 2 reads 1. The ancilla returns to $|1\rangle$ on wire 3, so the label is 1101 with probability 1.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`The hidden string is $s = 110$, with the last character being $s_0$. What do the input wires read at the end, written with wire 2 leftmost?`,
        choices: [
          { id: "a", text: "110" },
          { id: "b", text: "011" },
          { id: "c", text: "111" },
        ],
        answer: "a",
        explanation: String.raw`The inputs end in $|s\rangle$ and basis labels use the same convention as $s$: wire 0 is the rightmost bit. The reading is 110.`,
      },
      {
        id: "q2",
        prompt: String.raw`Why does $\sum_x (-1)^{x \cdot w}$ vanish for $w \neq 0\ldots0$?`,
        choices: [
          { id: "a", text: String.raw`Half of the inputs give $+1$ and half give $-1$.` },
          { id: "b", text: String.raw`Every term equals $-1$.` },
          { id: "c", text: String.raw`The sum is only defined for $w = 0\ldots0$.` },
        ],
        answer: "a",
        explanation: String.raw`For $w \neq 0$ the parity $x \cdot w$ is 1 on exactly half the inputs, so the signs cancel in pairs.`,
      },
      {
        id: "q3",
        prompt: String.raw`What does the circuit read if the oracle has no CNOTs, so that $s = 000$?`,
        choices: [
          { id: "a", text: "000 on the inputs" },
          { id: "b", text: "A random string" },
          { id: "c", text: "111 on the inputs" },
        ],
        answer: "a",
        explanation: String.raw`With $s = 000$ the inputs end in $|000\rangle$. The oracle is the constant function 0, matching the Deutsch-Jozsa constant case.`,
      },
    ],
    recap: [
      String.raw`Bernstein-Vazirani is the Deutsch-Jozsa circuit with $f(x) = s \cdot x \bmod 2$, and the input wires end in $|s\rangle$.`,
      String.raw`The oracle's phase $(-1)^{s \cdot x}$ makes the inputs $H^{\otimes n}|s\rangle$, and the last Hadamards undo it.`,
      String.raw`One oracle query replaces $n$; that counts calls to a black box, not gates, since the oracle itself is at most $n$ CNOTs.`,
    ],
  },
];
