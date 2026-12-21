import type { Lesson } from "../types";

export const LESSONS: Lesson[] = [
  // ---------------------------------------------------------------------------
  {
    id: "qubits/bits-and-qubits",
    moduleId: "qubits",
    title: "Bits and qubits",
    summary: "Write a qubit as a normalised vector and see why X turns |0> into |1>.",
    minutes: 10,
    objectives: [
      String.raw`Write $|0\rangle$ and $|1\rangle$ as column vectors and a general qubit as $\alpha|0\rangle + \beta|1\rangle$.`,
      String.raw`Apply the normalisation rule $|\alpha|^2 + |\beta|^2 = 1$ to decide whether a state is valid.`,
      String.raw`Explain with matrix multiplication why the X gate turns $|0\rangle$ into $|1\rangle$.`,
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`A classical bit is either 0 or 1. A qubit is described by a **state vector** in a two-dimensional complex vector space. The two standard basis vectors are $|0\rangle = (1, 0)^T$ and $|1\rangle = (0, 1)^T$, the quantum counterparts of the bit values 0 and 1. A general qubit state is a weighted sum $|\psi\rangle = \alpha|0\rangle + \beta|1\rangle$, where the weights $\alpha$ and $\beta$ are complex numbers called **amplitudes**. If you measure in this basis you read 0 with probability $|\alpha|^2$ and 1 with probability $|\beta|^2$. Here $|\alpha|^2$ means the squared magnitude of the complex number $\alpha$.`,
      },
      {
        kind: "text",
        md: String.raw`Probabilities must add up to one, so the amplitudes obey the **normalisation** rule $|\alpha|^2 + |\beta|^2 = 1$. The state $\tfrac{1}{\sqrt 2}(|0\rangle + |1\rangle)$ is normalised because $\tfrac12 + \tfrac12 = 1$. So is $\tfrac35|0\rangle + \tfrac{4i}{5}|1\rangle$. Its second amplitude is imaginary, but $|4i/5|^2 = 16/25$ and $9/25 + 16/25 = 1$. By contrast, $\alpha = \beta = 1$ is not a valid state until you divide both by $\sqrt 2$.`,
      },
      {
        kind: "callout",
        tone: "note",
        title: "How basis states are labelled here",
        md: String.raw`This app labels a basis state by a string of bits, and wire 0 is the rightmost bit. The top wire of a circuit is wire 0. With one qubit the label is a single bit, so nothing is ambiguous yet. With two qubits the label 10 will mean that wire 1 holds 1 and wire 0 holds 0.`,
      },
      {
        kind: "math",
        tex: String.raw`|0\rangle=\begin{pmatrix}1\\0\end{pmatrix},\qquad |1\rangle=\begin{pmatrix}0\\1\end{pmatrix},\qquad |\psi\rangle=\alpha|0\rangle+\beta|1\rangle=\begin{pmatrix}\alpha\\ \beta\end{pmatrix}`,
        caption: "Basis vectors and a general state",
      },
      {
        kind: "text",
        md: String.raw`Gates are the operations that change a state. A single-qubit gate is a 2 by 2 matrix that multiplies the state vector. To keep the state normalised the matrix must be **unitary**: $U^\dagger U = I$, where $U^\dagger$ is the conjugate transpose of $U$ and $I$ is the identity matrix. The simplest gate is X, the quantum NOT. It swaps the two components, so $X|0\rangle = |1\rangle$ and $X|1\rangle = |0\rangle$.`,
      },
      {
        kind: "math",
        tex: String.raw`X|0\rangle=\begin{pmatrix}0&1\\1&0\end{pmatrix}\begin{pmatrix}1\\0\end{pmatrix}=\begin{pmatrix}0\\1\end{pmatrix}=|1\rangle`,
        caption: "X as a matrix acting on |0>",
      },
      {
        kind: "callout",
        tone: "warning",
        title: "Amplitudes are not probabilities",
        md: String.raw`An amplitude can be negative or complex, and no probability can. Only the squared magnitude of an amplitude is a probability. The sign and complex phase still matter, because amplitudes add before they are squared. Later lessons on interference rely on exactly that.`,
      },
      {
        kind: "circuit",
        id: "x-flip",
        title: "Flip a qubit with X",
        md: String.raw`Every wire starts in $|0\rangle$ and this circuit applies X once. By hand, $X|0\rangle = |1\rangle$, so $\alpha = 0$ and $\beta = 1$. The probability of reading 1 is $|\beta|^2 = 1$ and of reading 0 is $|\alpha|^2 = 0$. The expected result is therefore the single outcome 1 with probability 1. Open it in the lab and check that the probability bar for 1 is full.`,
        circuit: { cols: [["X"]] },
        qubits: 1,
        expect: { "1": 1 },
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`Which of these is a valid (normalised) qubit state?`,
        choices: [
          { id: "a", text: String.raw`$|0\rangle + |1\rangle$` },
          { id: "b", text: String.raw`$\tfrac{1}{2}|0\rangle + \tfrac{1}{2}|1\rangle$` },
          { id: "c", text: String.raw`$\tfrac{3}{5}|0\rangle - \tfrac{4}{5}|1\rangle$` },
          { id: "d", text: String.raw`$2|0\rangle$` },
        ],
        answer: "c",
        explanation: String.raw`Check $|\alpha|^2 + |\beta|^2$. Option c gives $9/25 + 16/25 = 1$. The negative sign does not matter because only the squared magnitude counts. Option a gives 2, option b gives $1/2$ and option d gives 4.`,
      },
      {
        id: "q2",
        prompt: String.raw`A qubit is in the state $\tfrac35|0\rangle + \tfrac{4i}{5}|1\rangle$. What is the probability of reading 1?`,
        choices: [
          { id: "a", text: String.raw`$4i/5$` },
          { id: "b", text: String.raw`$4/5$` },
          { id: "c", text: String.raw`$16/25$` },
          { id: "d", text: String.raw`$-16/25$` },
        ],
        answer: "c",
        explanation: String.raw`The probability is the squared magnitude of the amplitude: $|4i/5|^2 = 16/25$. The amplitude itself is complex and so is not a probability, and no probability is negative.`,
      },
      {
        id: "q3",
        prompt: String.raw`The circuit applies X to a qubit that starts in $|0\rangle$. What does it output?`,
        choices: [
          { id: "a", text: "0 with probability 1" },
          { id: "b", text: "1 with probability 1" },
          { id: "c", text: "0 and 1 with probability 1/2 each" },
          { id: "d", text: "It cannot be predicted" },
        ],
        answer: "b",
        explanation: String.raw`$X|0\rangle = |1\rangle$ exactly, so the outcome is deterministic: 1 with probability 1.`,
      },
    ],
    recap: [
      String.raw`A qubit is $\alpha|0\rangle + \beta|1\rangle$ with complex amplitudes and $|\alpha|^2 + |\beta|^2 = 1$.`,
      "Gates are unitary matrices; unitarity is what keeps a state normalised.",
      String.raw`X swaps the two amplitudes, so $X|0\rangle = |1\rangle$.`,
    ],
  },

  // ---------------------------------------------------------------------------
  {
    id: "qubits/bloch-sphere",
    moduleId: "qubits",
    title: "The Bloch sphere",
    summary: "Map any qubit state to a point on a sphere and see why global phase does not matter.",
    minutes: 12,
    objectives: [
      String.raw`Write any single-qubit state as $\cos(\theta/2)|0\rangle + e^{i\varphi}\sin(\theta/2)|1\rangle$.`,
      "Explain why a global phase cannot be observed and why that removes one parameter.",
      String.raw`Read the Bloch vector of a state and place $|0\rangle$, $|1\rangle$, $|+\rangle$, $|-\rangle$ on the sphere.`,
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`A qubit state has two complex amplitudes, which is four real numbers. Two facts remove two of them. Normalisation ties the magnitudes together, and a **global phase** carries no physical information. Two real numbers remain, and two angles are exactly the coordinates of a point on a sphere. That sphere is the **Bloch sphere**.`,
      },
      {
        kind: "text",
        md: String.raw`Here is the global phase argument. Multiply a state by $e^{i\gamma}$ for any real $\gamma$. Every amplitude keeps its magnitude because $|e^{i\gamma}| = 1$, so every measurement probability is unchanged. More generally, an overlap $\langle\chi|\psi\rangle$ with any other state only picks up a factor of magnitude 1. No experiment can tell $|\psi\rangle$ from $e^{i\gamma}|\psi\rangle$, so we are free to choose $\gamma$ that makes the amplitude of $|0\rangle$ real and non-negative. Write that amplitude as $\cos(\theta/2)$ with $0 \le \theta \le \pi$. Normalisation then forces the other amplitude to have magnitude $\sin(\theta/2)$, and its only remaining freedom is a phase angle $\varphi$ with $0 \le \varphi < 2\pi$.`,
      },
      {
        kind: "math",
        tex: String.raw`|\psi\rangle=\cos\tfrac{\theta}{2}\,|0\rangle+e^{i\varphi}\sin\tfrac{\theta}{2}\,|1\rangle,\qquad \vec r=(\sin\theta\cos\varphi,\ \sin\theta\sin\varphi,\ \cos\theta)`,
        caption: "Bloch parametrisation and the Bloch vector",
      },
      {
        kind: "text",
        md: String.raw`The pair $(\theta, \varphi)$ are the polar and azimuthal angles of the Bloch vector $\vec r$ on a unit sphere. The north pole $\theta = 0$ is $|0\rangle$ and the south pole $\theta = \pi$ is $|1\rangle$. On the equator $\theta = \pi/2$ the angle $\varphi$ picks the direction. With $\varphi = 0$ you get $|+\rangle = (|0\rangle + |1\rangle)/\sqrt 2$ on the $+x$ axis. With $\varphi = \pi$ you get $|-\rangle = (|0\rangle - |1\rangle)/\sqrt 2$ on the $-x$ axis. With $\varphi = \pi/2$ you get $|i\rangle = (|0\rangle + i|1\rangle)/\sqrt 2$ on the $+y$ axis. The probability of reading 0 depends only on the height of the point: $P(0) = \cos^2(\theta/2) = (1 + \cos\theta)/2$.`,
      },
      {
        kind: "callout",
        tone: "insight",
        title: "Why half angles",
        md: String.raw`The states $|0\rangle$ and $|1\rangle$ are orthogonal, which is the quantum meaning of perfectly distinguishable. On the sphere they sit at opposite poles, 180 degrees apart. Orthogonal states are always antipodal points, and this is why the sphere angle $\theta$ appears as $\theta/2$ in the amplitudes.`,
      },
      {
        kind: "callout",
        tone: "warning",
        title: "Relative phase is real, global phase is not",
        md: String.raw`The angle $\varphi$ is a relative phase between the two amplitudes, and it is physical: $|+\rangle$ and $|-\rangle$ differ only in $\varphi$ yet behave differently under later gates. A factor in front of the whole state is global and does not move the point. The sphere also describes one qubit on its own. A qubit that is entangled with another sits inside the ball, not on its surface.`,
      },
      {
        kind: "circuit",
        id: "ry-bloch",
        title: "Tilt the Bloch vector with Ry(pi/3)",
        md: String.raw`The gate $R_y(\theta)$ turns $|0\rangle$ into $\cos(\theta/2)|0\rangle + \sin(\theta/2)|1\rangle$, which is the Bloch form with $\varphi = 0$. With $\theta = \pi/3$ we get $P(0) = \cos^2(\pi/6) = (\sqrt3/2)^2 = 3/4$ and $P(1) = \sin^2(\pi/6) = 1/4$. The Bloch vector is $(\sin\tfrac{\pi}{3}, 0, \cos\tfrac{\pi}{3}) = (0.866, 0, 0.5)$, a point in the x-z plane. The Bloch display gate does not change the state, so the probabilities are 0.75 and 0.25.`,
        circuit: { cols: [[{ id: "Ryft", arg: "pi/3" }], ["Bloch"]] },
        qubits: 1,
        expect: { "0": 0.75, "1": 0.25 },
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`Which state has $\theta = \pi/2$ and $\varphi = \pi$?`,
        choices: [
          { id: "a", text: String.raw`$|+\rangle$` },
          { id: "b", text: String.raw`$|-\rangle$` },
          { id: "c", text: String.raw`$|0\rangle$` },
          { id: "d", text: String.raw`$|1\rangle$` },
        ],
        answer: "b",
        explanation: String.raw`$\cos(\pi/4)|0\rangle + e^{i\pi}\sin(\pi/4)|1\rangle = (|0\rangle - |1\rangle)/\sqrt 2 = |-\rangle$, the point on the $-x$ axis.`,
      },
      {
        id: "q2",
        prompt: "Why can no measurement reveal a global phase?",
        choices: [
          { id: "a", text: "Multiplying by a phase factor of magnitude 1 leaves every measurement probability unchanged." },
          { id: "b", text: "Global phases are always equal to 1." },
          { id: "c", text: "Measurement destroys the phase before it can be read." },
          { id: "d", text: "Global phase only matters for entangled states." },
        ],
        answer: "a",
        explanation: String.raw`Every probability is a squared magnitude, and $|e^{i\gamma}z| = |z|$ for any amplitude $z$. The factor drops out of everything we can observe.`,
      },
      {
        id: "q3",
        prompt: String.raw`After $R_y(\pi/3)$ acts on $|0\rangle$, what is the z component of the Bloch vector?`,
        choices: [
          { id: "a", text: String.raw`$\sqrt3/2$` },
          { id: "b", text: String.raw`$1/2$` },
          { id: "c", text: String.raw`$3/4$` },
          { id: "d", text: String.raw`$1/4$` },
        ],
        answer: "b",
        explanation: String.raw`The z component is $\cos\theta = \cos(\pi/3) = 1/2$. It also equals $P(0) - P(1) = 3/4 - 1/4 = 1/2$. The value $\sqrt3/2$ is the x component.`,
      },
    ],
    recap: [
      String.raw`Any qubit is $\cos(\theta/2)|0\rangle + e^{i\varphi}\sin(\theta/2)|1\rangle$ up to a global phase, which is a point on the Bloch sphere.`,
      "A global phase multiplies every amplitude equally and changes no probability; a relative phase moves the point around the z axis.",
      String.raw`The north pole is $|0\rangle$, the south pole is $|1\rangle$, and $P(0) = (1 + \cos\theta)/2$ depends only on the height.`,
    ],
  },

  // ---------------------------------------------------------------------------
  {
    id: "qubits/dirac-notation",
    moduleId: "qubits",
    title: "Dirac notation",
    summary: "Use bras, kets and inner products to compute measurement probabilities.",
    minutes: 10,
    objectives: [
      String.raw`Read a ket $|\psi\rangle$ as a column vector and a bra $\langle\psi|$ as its conjugate transpose.`,
      String.raw`Compute an inner product $\langle\varphi|\psi\rangle$ and use $\langle 0|1\rangle = 0$.`,
      String.raw`Compute a probability as $P(x) = |\langle x|\psi\rangle|^2$.`,
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`Dirac notation is a compact way to write vectors and the operations on them. A **ket** $|\psi\rangle$ is a column vector. A **bra** $\langle\psi|$ is the matching row vector with every entry complex-conjugated: if $|\psi\rangle = (\alpha, \beta)^T$ then $\langle\psi| = (\alpha^*, \beta^*)$, where $\alpha^*$ is the complex conjugate of $\alpha$. Putting a bra next to a ket gives a **bracket**, or inner product, which is a single complex number: $\langle\varphi|\psi\rangle = \alpha_\varphi^*\alpha_\psi + \beta_\varphi^*\beta_\psi$.`,
      },
      {
        kind: "text",
        md: String.raw`The basis states are **orthonormal**: $\langle 0|0\rangle = \langle 1|1\rangle = 1$ (normalised) and $\langle 0|1\rangle = \langle 1|0\rangle = 0$ (orthogonal). A state is normalised exactly when $\langle\psi|\psi\rangle = 1$. The conjugate in the bra matters. For $|\psi\rangle = (|0\rangle + i|1\rangle)/\sqrt2$ we get $\langle\psi|\psi\rangle = (1 + (-i)(i))/2 = 1$, but without the conjugate we would compute $(1 + i \cdot i)/2 = 0$, which is wrong.`,
      },
      {
        kind: "math",
        tex: String.raw`\langle 0|\psi\rangle=\alpha,\qquad \langle 1|\psi\rangle=\beta,\qquad P(x)=\bigl|\langle x|\psi\rangle\bigr|^2`,
        caption: "Amplitudes as brackets, probabilities as squared brackets",
      },
      {
        kind: "text",
        md: String.raw`Because $\langle 0|\psi\rangle = \alpha$ and $\langle 1|\psi\rangle = \beta$, the measurement rule from the first lesson becomes one formula: the probability of reading $x$ is $P(x) = |\langle x|\psi\rangle|^2$. For $|+\rangle = (|0\rangle + |1\rangle)/\sqrt 2$ we find $\langle 0|+\rangle = 1/\sqrt 2$ and so $P(0) = 1/2$. The same formula works for any target state, not only basis states: $|\langle\varphi|\psi\rangle|^2$ is the probability that a measurement of $|\psi\rangle$ along $|\varphi\rangle$ gives that outcome.`,
      },
      {
        kind: "callout",
        tone: "insight",
        title: "Ket-bra products are matrices",
        md: String.raw`Writing a ket before a bra gives a matrix, called an outer product. For example $|1\rangle\langle 0|$ sends $|0\rangle$ to $|1\rangle$ and kills $|1\rangle$. The X gate is the sum of two such pieces, $X = |0\rangle\langle 1| + |1\rangle\langle 0|$. Reading a gate as a list of "input becomes output" rules is often quicker than multiplying matrices.`,
      },
      {
        kind: "text",
        md: String.raw`A practical habit: to find the probability of an outcome, first write the state as a sum of basis kets, then read off the amplitude of the ket you care about, then take its squared magnitude. Because the basis is orthonormal, the bracket $\langle x|\psi\rangle$ picks out exactly that amplitude and ignores the rest. If the amplitudes you find do not satisfy $|\alpha|^2 + |\beta|^2 = 1$, the state was not normalised and you should divide by $\sqrt{|\alpha|^2 + |\beta|^2}$ first.`,
      },
      {
        kind: "circuit",
        id: "ry-half-pi",
        title: "A state with equal overlap on 0 and 1",
        md: String.raw`The gate $R_y(\pi/2)$ turns $|0\rangle$ into $\cos(\pi/4)|0\rangle + \sin(\pi/4)|1\rangle = (|0\rangle + |1\rangle)/\sqrt 2$, which is $|+\rangle$. The brackets are $\langle 0|\psi\rangle = \langle 1|\psi\rangle = 1/\sqrt 2$, so $P(0) = P(1) = |1/\sqrt 2|^2 = 1/2$. The expected result is 0 and 1 with probability 0.5 each.`,
        circuit: { cols: [[{ id: "Ryft", arg: "pi/2" }]] },
        qubits: 1,
        expect: { "0": 0.5, "1": 0.5 },
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`What is $\langle 0|1\rangle$?`,
        choices: [
          { id: "a", text: "0" },
          { id: "b", text: "1" },
          { id: "c", text: "-1" },
          { id: "d", text: "i" },
        ],
        answer: "a",
        explanation: String.raw`The basis states are orthogonal. In vector form, $(1, 0)\cdot(0, 1)^T = 0$.`,
      },
      {
        id: "q2",
        prompt: String.raw`For $|\psi\rangle = (|0\rangle + i|1\rangle)/\sqrt 2$, what is $P(1) = |\langle 1|\psi\rangle|^2$?`,
        choices: [
          { id: "a", text: "0" },
          { id: "b", text: "1" },
          { id: "c", text: String.raw`$i/\sqrt 2$` },
          { id: "d", text: "1/2" },
        ],
        answer: "d",
        explanation: String.raw`$\langle 1|\psi\rangle = i/\sqrt2$ and $|i/\sqrt2|^2 = 1/2$. Option c is the amplitude, not the probability.`,
      },
      {
        id: "q3",
        prompt: String.raw`What is the bra of $\alpha|0\rangle + \beta|1\rangle$?`,
        choices: [
          { id: "a", text: String.raw`$\alpha\langle 0| + \beta\langle 1|$` },
          { id: "b", text: String.raw`$\alpha^*\langle 0| + \beta^*\langle 1|$` },
          { id: "c", text: String.raw`$\beta^*\langle 0| + \alpha^*\langle 1|$` },
          { id: "d", text: String.raw`$-\alpha\langle 0| - \beta\langle 1|$` },
        ],
        answer: "b",
        explanation: String.raw`The bra is the conjugate transpose, so each amplitude is conjugated and the order is kept.`,
      },
    ],
    recap: [
      String.raw`A ket is a column vector, a bra is its conjugate transpose, and $\langle\varphi|\psi\rangle$ is a complex number.`,
      String.raw`The basis is orthonormal: $\langle 0|0\rangle = \langle 1|1\rangle = 1$ and $\langle 0|1\rangle = 0$.`,
      String.raw`The probability of outcome $x$ is $|\langle x|\psi\rangle|^2$.`,
    ],
  },

  // ---------------------------------------------------------------------------
  {
    id: "gates/pauli-gates",
    moduleId: "gates",
    title: "Pauli gates",
    summary: "Learn the X, Y and Z matrices, their unitarity, and why a phase flip hides in the Z basis.",
    minutes: 12,
    objectives: [
      "Write X, Y and Z as matrices and state how each acts on |0> and |1>.",
      String.raw`Verify that each Pauli matrix is unitary and squares to the identity.`,
      "Explain why Z changes no probabilities of a basis state yet turns |+> into |->.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The three **Pauli gates** X, Y and Z are the basic single-qubit operations. X is the bit flip: $X|0\rangle = |1\rangle$ and $X|1\rangle = |0\rangle$. Z is the phase flip: it leaves $|0\rangle$ alone and multiplies $|1\rangle$ by $-1$. Y does both a flip and a phase: $Y|0\rangle = i|1\rangle$ and $Y|1\rangle = -i|0\rangle$. On the Bloch sphere each one is a half turn, a rotation by $\pi$, about its own axis.`,
      },
      {
        kind: "math",
        tex: String.raw`X=\begin{pmatrix}0&1\\1&0\end{pmatrix},\qquad Y=\begin{pmatrix}0&-i\\ i&0\end{pmatrix},\qquad Z=\begin{pmatrix}1&0\\0&-1\end{pmatrix}`,
        caption: "The Pauli matrices",
      },
      {
        kind: "text",
        md: String.raw`Each Pauli matrix is **unitary**, meaning $U^\dagger U = I$, so it preserves normalisation. They are also Hermitian ($U^\dagger = U$) and square to the identity, so $U^\dagger U = U^2 = I$. You can check $Y^2$ directly: the diagonal entries are $(-i)(i) = 1$ and $(i)(-i) = 1$, and the off-diagonal entries are zero. The three are tied together by $Y = iXZ$. Applying a Pauli twice undoes it, so a circuit with two X gates in a row does nothing. The same holds for two Y gates or two Z gates, which makes each Pauli its own inverse and a handy way to cancel an unwanted operation in a longer circuit.`,
      },
      {
        kind: "text",
        md: String.raw`Now the phase flip. Z sends $\alpha|0\rangle + \beta|1\rangle$ to $\alpha|0\rangle - \beta|1\rangle$. The magnitudes $|\alpha|$ and $|\beta|$ are untouched, so a measurement in the 0/1 basis sees no change at all. The sign is still stored in the state. Hadamard, written H, is a gate we meet fully in the superposition track. For now you only need $H|0\rangle = |+\rangle = (|0\rangle + |1\rangle)/\sqrt 2$ and $H|1\rangle = |-\rangle = (|0\rangle - |1\rangle)/\sqrt 2$. Z turns $|+\rangle$ into $|-\rangle$, and H then converts that sign difference into a different bit value.`,
      },
      {
        kind: "callout",
        tone: "note",
        title: "Hidden in one basis, visible in another",
        md: String.raw`Whether a phase is visible depends on the measurement basis. In the 0/1 basis the sign in front of $|1\rangle$ is invisible. In the $|+\rangle/|-\rangle$ basis the same sign is the whole difference between the two states. The second circuit below uses H before and after Z to move into that basis and back.`,
      },
      {
        kind: "circuit",
        id: "x-then-z",
        title: "X then Z: a phase that cannot be seen",
        md: String.raw`Start from $|0\rangle$. X gives $|1\rangle$. Z multiplies $|1\rangle$ by $-1$, giving $-|1\rangle$. The amplitude is $-1$ but its squared magnitude is 1, so the outcome 1 has probability 1. The leftover $-1$ is a global phase, so the circuit looks the same as X alone: expected result 1 with probability 1.`,
        circuit: { cols: [["X"], ["Z"]] },
        qubits: 1,
        expect: { "1": 1 },
      },
      {
        kind: "circuit",
        id: "h-z-h",
        title: "H, Z, H: the same phase flip made visible",
        md: String.raw`H gives $|+\rangle$. Z gives $|-\rangle$. Applying H to $|-\rangle$ gives $\tfrac{1}{2}\bigl((|0\rangle + |1\rangle) - (|0\rangle - |1\rangle)\bigr) = |1\rangle$, because the $|0\rangle$ parts cancel and the $|1\rangle$ parts add. The phase flip now decides the outcome: 1 with probability 1. Without the Z in the middle, H applied twice would return $|0\rangle$.`,
        circuit: { cols: [["H"], ["Z"], ["H"]] },
        qubits: 1,
        expect: { "1": 1 },
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`What is $Y|0\rangle$?`,
        choices: [
          { id: "a", text: String.raw`$|1\rangle$` },
          { id: "b", text: String.raw`$-|1\rangle$` },
          { id: "c", text: String.raw`$i|1\rangle$` },
          { id: "d", text: String.raw`$-i|0\rangle$` },
        ],
        answer: "c",
        explanation: String.raw`Multiply $Y$ by the column $(1, 0)^T$: the result is the first column of $Y$, which is $(0, i)^T = i|1\rangle$.`,
      },
      {
        id: "q2",
        prompt: "Why do the circuits X and X-then-Z give the same measurement statistics from |0>?",
        choices: [
          { id: "a", text: "Z does nothing to any state." },
          { id: "b", text: String.raw`Z only multiplies the state $|1\rangle$ by $-1$, a global phase here.` },
          { id: "c", text: "Z is the same gate as X." },
          { id: "d", text: "Measurement always ignores the last gate." },
        ],
        answer: "b",
        explanation: String.raw`After X the state is $|1\rangle$. Z turns it into $-|1\rangle$, which differs from $|1\rangle$ only by the global factor $-1$. Z does change other states, such as $|+\rangle$.`,
      },
      {
        id: "q3",
        prompt: String.raw`What is $Z|+\rangle$?`,
        choices: [
          { id: "a", text: String.raw`$|+\rangle$` },
          { id: "b", text: String.raw`$|-\rangle$` },
          { id: "c", text: String.raw`$|0\rangle$` },
          { id: "d", text: String.raw`$-|1\rangle$` },
        ],
        answer: "b",
        explanation: String.raw`$Z(|0\rangle + |1\rangle)/\sqrt2 = (|0\rangle - |1\rangle)/\sqrt2 = |-\rangle$. This is a relative phase change, so it is a different state.`,
      },
    ],
    recap: [
      "X flips the bit, Z flips the sign of |1>, and Y does both with factors of i.",
      String.raw`Each Pauli is unitary and squares to the identity, so $U^\dagger U = U^2 = I$.`,
      "A phase flip is invisible in the 0/1 basis but visible after H, which is why relative phase matters.",
    ],
  },

  // ---------------------------------------------------------------------------
  {
    id: "gates/phase-gates",
    moduleId: "gates",
    title: "Phase gates",
    summary: "Meet S, T and the general phase gate, and check T squared is S and S squared is Z.",
    minutes: 10,
    objectives: [
      String.raw`Write the phase gate $P(\varphi) = \mathrm{diag}(1, e^{i\varphi})$ and identify Z, S and T as special cases.`,
      "Show that T squared is S and S squared is Z.",
      "Predict the result of the circuit H, S, S, H.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The **phase gate** $P(\varphi)$ leaves $|0\rangle$ unchanged and multiplies $|1\rangle$ by $e^{i\varphi}$. Its matrix is diagonal, $\mathrm{diag}(1, e^{i\varphi})$. Because it changes only the relative phase, it never changes the 0/1 probabilities of a state. On the Bloch sphere it is a rotation by $\varphi$ about the z axis, so it moves a point along a line of latitude and leaves the poles in place.`,
      },
      {
        kind: "text",
        md: String.raw`Three values of $\varphi$ are common enough to have names. Setting $\varphi = \pi$ gives $e^{i\pi} = -1$, which is the Z gate. Setting $\varphi = \pi/2$ gives $e^{i\pi/2} = i$, the **S gate**, also called the quarter-turn or $\sqrt Z$ gate. Setting $\varphi = \pi/4$ gives $e^{i\pi/4} = (1 + i)/\sqrt 2$, the **T gate**, the eighth-turn gate. Their inverses are $S^\dagger = P(-\pi/2)$ and $T^\dagger = P(-\pi/4)$, which undo them.`,
      },
      {
        kind: "math",
        tex: String.raw`P(\varphi)=\begin{pmatrix}1&0\\0&e^{i\varphi}\end{pmatrix},\quad S=\begin{pmatrix}1&0\\0&i\end{pmatrix},\quad T=\begin{pmatrix}1&0\\0&e^{i\pi/4}\end{pmatrix}`,
        caption: "Phase gate, S and T",
      },
      {
        kind: "text",
        md: String.raw`Phase angles add when gates are applied one after another: $P(a)P(b) = P(a + b)$. That gives the two identities of this lesson. Two T gates make $P(\pi/4 + \pi/4) = P(\pi/2) = S$, so $T^2 = S$. Two S gates make $P(\pi/2 + \pi/2) = P(\pi) = Z$, so $S^2 = Z$. Applying Z twice gives $P(2\pi) = I$. In the circuit editor S is the gate labelled $Z^{1/2}$ and T is $Z^{1/4}$, because $Z^t$ means the phase gate with angle $\pi t$.`,
      },
      {
        kind: "callout",
        tone: "insight",
        title: "Why T matters",
        md: String.raw`Circuits made only of Clifford gates, such as H, S and CNOT, can be simulated efficiently on a classical computer, so they cannot give a speed-up on their own. Adding the single T gate makes the gate set universal, which means any quantum computation can be approximated to any accuracy. T is not "the source of quantum advantage" by itself, but it is the gate that completes the set, and on fault-tolerant hardware it is the costly one, so machines spend most of their resources on T gates.`,
      },
      {
        kind: "text",
        md: String.raw`A phase gate is invisible when it acts on a basis state, so to see its effect you must put the qubit on the equator first. The usual recipe is H, then the phase gate, then H again. The first H creates equal amplitudes on $|0\rangle$ and $|1\rangle$, the phase gate rotates the relative phase, and the last H turns that relative phase into a change in the probabilities. The two circuits below use this recipe with $\varphi = \pi$ and $\varphi = \pi/2$.`,
      },
      {
        kind: "circuit",
        id: "h-s-s-h",
        title: "H, S, S, H equals X",
        md: String.raw`H gives $|+\rangle = (|0\rangle + |1\rangle)/\sqrt2$. The first S gives $(|0\rangle + i|1\rangle)/\sqrt 2$. The second S gives $(|0\rangle + i^2|1\rangle)/\sqrt 2 = (|0\rangle - |1\rangle)/\sqrt2 = |-\rangle$, matching $S^2 = Z$. The final H maps $|-\rangle$ to $|1\rangle$. So H, S, S, H acts as X on $|0\rangle$, and the expected result is 1 with probability 1.`,
        circuit: { cols: [["H"], ["Z^½"], ["Z^½"], ["H"]] },
        qubits: 1,
        expect: { "1": 1 },
      },
      {
        kind: "circuit",
        id: "h-t-t-h",
        title: "H, T, T, H: a half-way result",
        md: String.raw`Here $T^2 = S$, so after H, T, T the state is $(|0\rangle + i|1\rangle)/\sqrt2$. Applying H gives $\tfrac12\bigl((|0\rangle + |1\rangle) + i(|0\rangle - |1\rangle)\bigr) = \tfrac{1+i}{2}|0\rangle + \tfrac{1-i}{2}|1\rangle$. Each amplitude has squared magnitude $|1 \pm i|^2/4 = 2/4$, so the outcomes 0 and 1 have probability 0.5 each. The phase of $\pi/2$ sits half-way between the Z result (certain 1) and no phase (certain 0).`,
        circuit: { cols: [["H"], ["Z^¼"], ["Z^¼"], ["H"]] },
        qubits: 1,
        expect: { "0": 0.5, "1": 0.5 },
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`Which phase gate equals Z?`,
        choices: [
          { id: "a", text: String.raw`$P(\pi/4)$` },
          { id: "b", text: String.raw`$P(\pi/2)$` },
          { id: "c", text: String.raw`$P(\pi)$` },
          { id: "d", text: String.raw`$P(2\pi)$` },
        ],
        answer: "c",
        explanation: String.raw`$P(\pi) = \mathrm{diag}(1, e^{i\pi}) = \mathrm{diag}(1, -1) = Z$. $P(2\pi)$ is the identity.`,
      },
      {
        id: "q2",
        prompt: String.raw`What does T do to $|1\rangle$?`,
        choices: [
          { id: "a", text: String.raw`It gives $e^{i\pi/4}|1\rangle$, and the 0/1 probabilities do not change.` },
          { id: "b", text: String.raw`It gives $|0\rangle$.` },
          { id: "c", text: String.raw`It gives $i|1\rangle$.` },
          { id: "d", text: String.raw`It gives $-|1\rangle$.` },
        ],
        answer: "a",
        explanation: String.raw`T multiplies $|1\rangle$ by $e^{i\pi/4}$. The factor $i$ belongs to S and $-1$ to Z. A phase never changes the probabilities of a basis state.`,
      },
      {
        id: "q3",
        prompt: String.raw`How many T gates in a row make a Z gate?`,
        choices: [
          { id: "a", text: "2" },
          { id: "b", text: "3" },
          { id: "c", text: "4" },
          { id: "d", text: "8" },
        ],
        answer: "c",
        explanation: String.raw`Phases add: $4 \times \pi/4 = \pi$, so $T^4 = P(\pi) = Z$. Two T gates make S, and eight make the identity.`,
      },
    ],
    recap: [
      String.raw`$P(\varphi) = \mathrm{diag}(1, e^{i\varphi})$ is a rotation about the z axis; Z, S and T are $\varphi = \pi, \pi/2, \pi/4$.`,
      "Phase angles add, so T squared is S and S squared is Z.",
      "H, S, S, H acts as X, because H turns a Z phase flip into a bit flip.",
    ],
  },

  // ---------------------------------------------------------------------------
  {
    id: "gates/rotations",
    moduleId: "gates",
    title: "Rotations",
    summary: "Rotate the state about the x, y and z axes and read off P(1) = sin^2(theta/2).",
    minutes: 12,
    objectives: [
      String.raw`Write $R_x(\theta)$, $R_y(\theta)$ and $R_z(\theta)$ as $e^{-i\theta\sigma/2}$ with their matrices.`,
      String.raw`Compute $P(1) = \sin^2(\theta/2)$ after $R_x$ or $R_y$ acts on $|0\rangle$.`,
      String.raw`Explain why $R_z(\theta)$ equals the phase gate $P(\theta)$ up to a global phase.`,
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`Pauli and phase gates turn the Bloch vector by fixed angles. **Rotation gates** turn it by any angle $\theta$ you choose, about the x, y or z axis. Each is the exponential of a Pauli matrix $\sigma$: $R_\sigma(\theta) = e^{-i\theta\sigma/2}$. Because $\sigma^2 = I$, the series for the exponential collapses to $R_\sigma(\theta) = \cos(\theta/2)\,I - i\sin(\theta/2)\,\sigma$. Putting in $\sigma = X$, $Y$ and $Z$ gives the three matrices below. The angle is in radians. In the circuit editor you type it as a formula such as pi/3.`,
      },
      {
        kind: "math",
        tex: String.raw`R_x(\theta)=\begin{pmatrix}\cos\frac\theta2&-i\sin\frac\theta2\\ -i\sin\frac\theta2&\cos\frac\theta2\end{pmatrix},\quad R_y(\theta)=\begin{pmatrix}\cos\frac\theta2&-\sin\frac\theta2\\ \sin\frac\theta2&\cos\frac\theta2\end{pmatrix},\quad R_z(\theta)=\begin{pmatrix}e^{-i\theta/2}&0\\0&e^{i\theta/2}\end{pmatrix}`,
        caption: "Rotation gates",
      },
      {
        kind: "text",
        md: String.raw`Apply $R_y(\theta)$ to $|0\rangle$: the first column of the matrix gives $\cos(\theta/2)|0\rangle + \sin(\theta/2)|1\rangle$. So the probability of reading 1 is $P(1) = \sin^2(\theta/2)$. The same holds for $R_x$, which gives $\cos(\theta/2)|0\rangle - i\sin(\theta/2)|1\rangle$ and has the same magnitudes. The halves are the same ones from the Bloch sphere lesson: a state rotated by $\theta$ on the sphere has amplitude angle $\theta/2$. For $\theta = 2\pi/3$ we get $P(1) = \sin^2(\pi/3) = 3/4$.`,
      },
      {
        kind: "text",
        md: String.raw`The z rotation is special. Factor out the first entry: $R_z(\theta) = e^{-i\theta/2}\,\mathrm{diag}(1, e^{i\theta}) = e^{-i\theta/2}P(\theta)$. So $R_z(\theta)$ is the phase gate $P(\theta)$ times a global phase, and by the global phase argument the two gates cannot be told apart by any measurement. Acting on $|0\rangle$ it only changes the global phase, so it alone never changes a 0/1 probability from a basis state.`,
      },
      {
        kind: "callout",
        tone: "warning",
        title: "A rotation by pi is not the identity",
        md: String.raw`The half angle means a rotation by $2\pi$ gives $-I$, not $I$, and a rotation by $\pi$ gives $R_x(\pi) = -iX$. That is a full bit flip up to a global phase. If you want the flip you set $\theta = \pi$, not $\theta = \pi/2$. The value $\theta = \pi/2$ gives the equal split of the previous lesson.`,
      },
      {
        kind: "text",
        md: String.raw`Rotation gates are also the gates that carry the tunable numbers in variational algorithms, where a classical optimiser adjusts $\theta$ to move a measured probability toward a target. Because $P(1) = \sin^2(\theta/2)$ is smooth in $\theta$, small changes in the angle give small changes in the result. That is a useful property when you search for good angles by repeated runs.`,
      },
      {
        kind: "circuit",
        id: "ry-two-pi-thirds",
        title: "Ry(2pi/3) on |0>",
        md: String.raw`$R_y(\theta)|0\rangle = \cos(\theta/2)|0\rangle + \sin(\theta/2)|1\rangle$ with $\theta = 2\pi/3$, so the amplitudes are $\cos(\pi/3) = 1/2$ and $\sin(\pi/3) = \sqrt3/2$. Squaring gives $P(0) = 1/4$ and $P(1) = 3/4$. The expected result is 0 with probability 0.25 and 1 with probability 0.75.`,
        circuit: { cols: [[{ id: "Ryft", arg: "2*pi/3" }]] },
        qubits: 1,
        expect: { "0": 0.25, "1": 0.75 },
      },
      {
        kind: "circuit",
        id: "h-rz-h",
        title: "H, Rz(pi), H: a z rotation made visible",
        md: String.raw`$R_z(\pi) = \mathrm{diag}(e^{-i\pi/2}, e^{i\pi/2}) = \mathrm{diag}(-i, i) = -iZ$. Sandwiching Z between two H gates gives X, so the circuit equals $-iX$ and maps $|0\rangle$ to $-i|1\rangle$. The factor $-i$ is global, so the outcome is 1 with probability 1. On its own, $R_z$ cannot change a basis-state probability, but after H it can.`,
        circuit: { cols: [["H"], [{ id: "Rzft", arg: "pi" }], ["H"]] },
        qubits: 1,
        expect: { "1": 1 },
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`What does $R_x(\pi)$ do to $|0\rangle$?`,
        choices: [
          { id: "a", text: String.raw`It leaves $|0\rangle$ unchanged.` },
          { id: "b", text: String.raw`It gives $-i|1\rangle$, which is $|1\rangle$ up to a global phase.` },
          { id: "c", text: String.raw`It gives $(|0\rangle + |1\rangle)/\sqrt 2$.` },
          { id: "d", text: String.raw`It gives $-|0\rangle$.` },
        ],
        answer: "b",
        explanation: String.raw`$R_x(\pi) = \cos(\pi/2)I - i\sin(\pi/2)X = -iX$, and $-iX|0\rangle = -i|1\rangle$. The outcome is 1 with certainty.`,
      },
      {
        id: "q2",
        prompt: String.raw`After $R_y(\pi/2)$ acts on $|0\rangle$, what is $P(1)$?`,
        choices: [
          { id: "a", text: "0" },
          { id: "b", text: "1/4" },
          { id: "c", text: "1/2" },
          { id: "d", text: "1" },
        ],
        answer: "c",
        explanation: String.raw`$P(1) = \sin^2(\pi/4) = 1/2$.`,
      },
      {
        id: "q3",
        prompt: String.raw`How does $R_z(\theta)$ relate to the phase gate $P(\theta)$?`,
        choices: [
          { id: "a", text: String.raw`They are equal up to the global phase $e^{-i\theta/2}$.` },
          { id: "b", text: String.raw`They are unrelated gates.` },
          { id: "c", text: String.raw`$R_z(\theta) = P(2\theta)$.` },
          { id: "d", text: String.raw`$R_z(\theta) = P(\theta/2)$.` },
        ],
        answer: "a",
        explanation: String.raw`$R_z(\theta) = \mathrm{diag}(e^{-i\theta/2}, e^{i\theta/2}) = e^{-i\theta/2}\mathrm{diag}(1, e^{i\theta}) = e^{-i\theta/2}P(\theta)$.`,
      },
    ],
    recap: [
      String.raw`$R_\sigma(\theta) = e^{-i\theta\sigma/2} = \cos(\theta/2)I - i\sin(\theta/2)\sigma$ rotates the Bloch vector by $\theta$ about the $\sigma$ axis.`,
      String.raw`From $|0\rangle$, both $R_x(\theta)$ and $R_y(\theta)$ give $P(1) = \sin^2(\theta/2)$.`,
      "Rz is the phase gate up to a global phase, so it needs a basis change such as H to affect a measurement.",
    ],
  },
];
