import type { Lesson } from "../types";

export const LESSONS: Lesson[] = [
  {
    id: "qaoa/maxcut",
    moduleId: "qaoa",
    title: "MaxCut as a cost Hamiltonian",
    summary: "Encode MaxCut as C = sum (1 - Z_i Z_j)/2 and implement a ZZ phase gadget.",
    minutes: 13,
    objectives: [
      "Write the MaxCut cost operator $C$ as a sum over edges of $(1 - Z_iZ_j)/2$.",
      "Evaluate $C$ on a bit string by counting edges whose endpoints differ.",
      "Build the ZZ phase gadget from two CNOTs and one $R_z$ and say what phase it applies.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`MaxCut is a graph problem. Given a graph with vertices and edges, colour every vertex 0 or 1. An edge is cut when its two endpoints get different colours. The goal is the colouring that cuts as many edges as possible. A colouring is a bit string with one bit per vertex, so a qubit register can hold every colouring at once, one basis state per colouring.

The Pauli matrix $Z$ reads a bit: $Z|0\rangle = +|0\rangle$ and $Z|1\rangle = -|1\rangle$. For an edge between vertices $i$ and $j$, the product $Z_iZ_j$ has eigenvalue $+1$ when the bits are equal and $-1$ when they differ. Here $Z_i$ means $Z$ acting on qubit $i$ and the identity elsewhere. So $(1 - Z_iZ_j)/2$ equals 0 for an uncut edge and 1 for a cut edge. Summing over all edges gives the cost operator $C$, whose value on a basis state is the number of cut edges.`,
      },
      {
        kind: "math",
        tex: String.raw`C = \sum_{(i,j)\in E} \frac{1 - Z_iZ_j}{2}, \qquad C|x\rangle = \mathrm{cut}(x)\,|x\rangle`,
        caption: "E is the set of edges. cut(x) is the number of edges cut by the bit string x.",
      },
      {
        kind: "text",
        md: String.raw`Take a triangle with edges 01, 12 and 02. The string 001 cuts two edges and no string cuts three, so the maximum cut is 2. QAOA, the Quantum Approximate Optimisation Algorithm, looks for strings with a large value of the average $\langle C\rangle$ over the measured outcomes. The next lesson builds the full circuit. Here we build its first ingredient, the cost layer $U_C(\gamma) = e^{-i\gamma C}$ for a real angle $\gamma$.

Because $C$ is diagonal in the computational basis, $U_C$ only multiplies each basis state by a phase. For one edge, $e^{-i\gamma C} = e^{-i\gamma/2}\,e^{+i\gamma Z_0Z_1/2}$. The factor $e^{-i\gamma/2}$ is a global phase and is dropped. The remaining operator gives phase $e^{+i\gamma/2}$ to strings with equal bits and $e^{-i\gamma/2}$ to strings with different bits.`,
      },
      {
        kind: "callout",
        tone: "note",
        title: "Phases are invisible to one measurement",
        md: String.raw`The cost layer changes no probabilities when applied to a uniform superposition, because only phases change. Its effect appears after the mixer layer of the next lesson turns phase differences into probability differences.`,
      },
      {
        kind: "text",
        md: String.raw`The ZZ phase gadget builds this phase with gates. A CNOT with control wire 0 and target wire 1 writes the parity of the two bits onto wire 1: wire 1 now holds 0 when the bits were equal and 1 when they differed. The rotation $R_z(\theta) = e^{-i\theta Z/2}$ multiplies $|0\rangle$ by $e^{-i\theta/2}$ and $|1\rangle$ by $e^{+i\theta/2}$. Choosing $\theta = -\gamma$ gives exactly the phases above. A second CNOT restores wire 1.

In the circuit below we use $\gamma = \pi/2$ on two wires in $|{+}{+}\rangle$. Wire 0 is the rightmost bit of every label. All four outcomes keep probability 0.25.`,
      },
      {
        kind: "circuit",
        id: "zz-gadget",
        title: "ZZ phase gadget on |++>",
        qubits: 2,
        circuit: {
          cols: [
            ["H", "H"],
            ["•", "X"],
            [1, { id: "Rzft", arg: "-pi/2" }],
            ["•", "X"],
          ],
        },
        expect: { "00": 0.25, "01": 0.25, "10": 0.25, "11": 0.25 },
        md: String.raw`By hand: after the two $H$ gates every amplitude is $1/2$. The gadget multiplies 00 and 11 by $e^{i\pi/4}$ and 01 and 10 by $e^{-i\pi/4}$. Each phase has magnitude 1, so every amplitude still has magnitude $1/2$ and every probability is $1/4$. The sign pattern is hidden in the phases, which the Chance display cannot show. Open the circuit in the lab and check the amplitude table.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`For one edge, what is the value of $(1 - Z_0Z_1)/2$ on the basis state $|01\rangle$?`,
        choices: [
          { id: "a", text: "0, because the bits differ" },
          { id: "b", text: "1, because the bits differ" },
          { id: "c", text: "1, because the bits are equal" },
        ],
        answer: "b",
        explanation: String.raw`The bits 0 and 1 differ, so $Z_0Z_1$ has eigenvalue $-1$ and $(1-(-1))/2 = 1$. The edge is cut.`,
      },
      {
        id: "q2",
        prompt: "What does the first CNOT in the ZZ phase gadget do?",
        choices: [
          { id: "a", text: "It writes the parity of the two bits onto the target wire." },
          { id: "b", text: "It applies the phase to both wires." },
          { id: "c", text: "It measures the control wire." },
        ],
        answer: "a",
        explanation: String.raw`After the CNOT the target holds the XOR of both bits, so one $R_z$ on that wire can give different phases to equal and unequal pairs. The second CNOT undoes the change.`,
      },
      {
        id: "q3",
        prompt: String.raw`Why do all four probabilities stay at 0.25 in the circuit?`,
        choices: [
          { id: "a", text: "The CNOT gates cancel the Hadamards." },
          { id: "b", text: "The gadget only multiplies amplitudes by phases of magnitude 1." },
          { id: "c", text: "The angle $\gamma = \pi/2$ is a special case." },
        ],
        answer: "b",
        explanation: String.raw`A probability is the squared magnitude of an amplitude, and a phase factor $e^{i\varphi}$ has magnitude 1. The same holds for any $\gamma$.`,
      },
    ],
    recap: [
      String.raw`$C = \sum (1 - Z_iZ_j)/2$ counts the cut edges: each term is 1 when the endpoints differ and 0 when they match.`,
      String.raw`The cost layer $e^{-i\gamma C}$ is diagonal, so it only adds phases to basis states.`,
      String.raw`CNOT, $R_z(-\gamma)$, CNOT is the ZZ phase gadget and it implements that phase for one edge.`,
    ],
  },
  {
    id: "qaoa/layers",
    moduleId: "qaoa",
    title: "The QAOA circuit",
    summary: "Alternate cost and mixer layers and tune the angles with a classical loop.",
    minutes: 14,
    objectives: [
      "Write the depth-$p$ QAOA state from the cost layer and the mixer layer.",
      "Compute $\\langle C\\rangle$ for one edge at $p = 1$ by hand.",
      "Describe the classical outer loop that tunes $\\gamma$ and $\\beta$.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`QAOA prepares a state from $|{+}\rangle^{\otimes n}$ by repeating two layers $p$ times. The cost layer is $U_C(\gamma) = e^{-i\gamma C}$ from the last lesson. The mixer layer is $U_B(\beta) = e^{-i\beta B}$ with $B = \sum_k X_k$, which is one $R_x(2\beta)$ rotation on every qubit. The angles $\gamma_1, \beta_1, \ldots, \gamma_p, \beta_p$ are free parameters.`,
      },
      {
        kind: "math",
        tex: String.raw`|\gamma,\beta\rangle = U_B(\beta_p)\,U_C(\gamma_p)\cdots U_B(\beta_1)\,U_C(\gamma_1)\,|{+}\rangle^{\otimes n}`,
        caption: "The depth-p QAOA state. The rightmost layer acts first.",
      },
      {
        kind: "text",
        md: String.raw`Work out the smallest case: one edge, $p = 1$, $\gamma = \pi/4$ and $\beta = \pi/8$. After the cost layer, dropping a global phase, the amplitudes in the order 00, 01, 10, 11 are $\tfrac12(e^{i\kappa}, e^{-i\kappa}, e^{-i\kappa}, e^{i\kappa})$ with $\kappa = \gamma/2 = \pi/8$.

The mixer rotates each $Z$ as $R_x(\varphi)^\dagger Z R_x(\varphi) = Z\cos\varphi + Y\sin\varphi$ with $\varphi = 2\beta = \pi/4$. Expanding $Z_0Z_1$ this way gives
$$\langle Z_0Z_1\rangle = \cos^2\varphi\,\langle ZZ\rangle + \sin\varphi\cos\varphi\,(\langle ZY\rangle + \langle YZ\rangle) + \sin^2\varphi\,\langle YY\rangle.$$
On the state above, $\langle ZZ\rangle = 0$ and $\langle YY\rangle = 0$, because each sign pattern cancels, and $\langle ZY\rangle = \langle YZ\rangle = -\sin 2\kappa$. So $\langle Z_0Z_1\rangle = -\sin 2\varphi\,\sin 2\kappa = -\sin(\pi/2)\sin(\pi/4) = -0.707$.`,
      },
      {
        kind: "math",
        tex: String.raw`\langle C\rangle = \frac{1 - \langle Z_0Z_1\rangle}{2} = \frac{1 + 1/\sqrt{2}}{2} \approx 0.854`,
        caption: "Average number of cut edges. Only 01 and 10 cut the edge, so P(01) + P(10) = 0.854.",
      },
      {
        kind: "text",
        md: String.raw`The probabilities follow: 01 and 10 each have $(1 + 1/\sqrt{2})/4 \approx 0.427$, and 00 and 11 each have $(1 - 1/\sqrt{2})/4 \approx 0.073$. The best possible value for one edge is 1. The ratio $\langle C\rangle / C_{\max} = 0.854$ is called the approximation ratio. Here it is below 1, so these angles are not optimal: $\gamma = \pi/2$ with $\beta = \pi/8$ would make $\sin 2\varphi \sin 2\kappa = 1$ and give ratio 1.`,
      },
      {
        kind: "circuit",
        id: "qaoa-one-edge",
        title: "One edge, p = 1",
        qubits: 2,
        circuit: {
          cols: [
            ["H", "H"],
            ["•", "X"],
            [1, { id: "Rzft", arg: "-pi/4" }],
            ["•", "X"],
            [{ id: "Rxft", arg: "pi/4" }, { id: "Rxft", arg: "pi/4" }],
          ],
        },
        expect: { "00": 0.073, "01": 0.427, "10": 0.427, "11": 0.073 },
        md: String.raw`By hand: $P(01) = P(10) = (1 + 1/\sqrt{2})/4 = 0.4268$ and $P(00) = P(11) = (1 - 1/\sqrt{2})/4 = 0.0732$, which sum to 1. The cost gadget uses $R_z(-\gamma)$ with $\gamma = \pi/4$ and the mixer is $R_x(2\beta) = R_x(\pi/4)$ on both wires. Change the $R_z$ angle to $-\pi/2$ in the lab and the cut outcomes reach probability 0.5 each.`,
      },
      {
        kind: "callout",
        tone: "insight",
        title: "The classical outer loop",
        md: String.raw`The quantum computer only evaluates $\langle C\rangle$ for given angles, by running the circuit many times and averaging the cut values of the outcomes. A classical optimiser proposes new angles, the circuit runs again, and the loop repeats until $\langle C\rangle$ stops improving. More layers give more freedom, at the price of a deeper circuit.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`In the depth-$p$ QAOA state, which layer acts first on $|{+}\rangle^{\otimes n}$?`,
        choices: [
          { id: "a", text: String.raw`The mixer $U_B(\beta_1)$` },
          { id: "b", text: String.raw`The cost layer $U_C(\gamma_1)$` },
          { id: "c", text: "A measurement" },
        ],
        answer: "b",
        explanation: String.raw`Operators apply right to left, so $U_C(\gamma_1)$ comes first, then $U_B(\beta_1)$, and so on up to layer $p$.`,
      },
      {
        id: "q2",
        prompt: "In the one-edge example, what does the value 0.854 measure?",
        choices: [
          { id: "a", text: "The probability of measuring 00" },
          { id: "b", text: String.raw`The average number of cut edges, $\langle C\rangle$, which is also the approximation ratio here` },
          { id: "c", text: "The optimal angle $\\gamma$" },
        ],
        answer: "b",
        explanation: String.raw`$\langle C\rangle = P(01) + P(10) = 0.854$. With one edge the maximum is 1, so the ratio is also 0.854.`,
      },
      {
        id: "q3",
        prompt: "What does the classical outer loop do?",
        choices: [
          { id: "a", text: "It simulates the circuit exactly for large graphs." },
          { id: "b", text: String.raw`It updates $\gamma$ and $\beta$ using the measured estimate of $\langle C\rangle$.` },
          { id: "c", text: "It replaces the mixer layer." },
        ],
        answer: "b",
        explanation: "The circuit only returns an estimate for fixed angles. The optimiser, which runs on a classical computer, chooses the next angles.",
      },
    ],
    recap: [
      String.raw`A depth-$p$ QAOA circuit alternates the cost layer $e^{-i\gamma C}$ and the mixer $e^{-i\beta B}$, starting from $|{+}\rangle^{\otimes n}$.`,
      String.raw`For one edge, $\langle C\rangle = (1 + \sin 2\varphi\sin 2\kappa)/2$, which is 0.854 at $\gamma = \pi/4$, $\beta = \pi/8$.`,
      "A classical loop tunes the angles from measured averages; the approximation ratio is the average cut over the best cut.",
    ],
  },
  {
    id: "vqe/variational-principle",
    moduleId: "vqe",
    title: "The variational principle",
    summary: "Show that the energy of any trial state is at least E0 and compute <Z> from probabilities.",
    minutes: 12,
    objectives: [
      "State the variational principle $\\langle\\psi|H|\\psi\\rangle \\ge E_0$.",
      "Compute $\\langle Z\\rangle$ from measurement probabilities as $P(0) - P(1)$.",
      "Use a rotation angle as a variational parameter and find its best value.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`A Hamiltonian $H$ is a Hermitian matrix that assigns an energy to each state. Its eigenvalues are the possible energies. The smallest one, $E_0$, is the ground-state energy, and finding it is the goal of the Variational Quantum Eigensolver, VQE.

The variational principle says that no trial state can have an energy below $E_0$. To see why, write the trial state $|\psi\rangle$ in the eigenbasis of $H$ with eigenvalues $E_k$ and amplitudes $c_k$. Then $\langle\psi|H|\psi\rangle = \sum_k |c_k|^2 E_k$. This is an average of the energies with weights $|c_k|^2$ that are non-negative and sum to 1. An average cannot fall below its smallest term, so it is at least $E_0$.`,
      },
      {
        kind: "math",
        tex: String.raw`E(\theta) = \langle\psi(\theta)|H|\psi(\theta)\rangle = \sum_k |c_k|^2 E_k \;\ge\; E_0`,
        caption: "Equality holds only when the trial state is a ground state.",
      },
      {
        kind: "text",
        md: String.raw`VQE turns this into an algorithm. Prepare a circuit whose state $|\psi(\theta)\rangle$ depends on a parameter $\theta$, estimate $E(\theta)$ from measurements, and let a classical optimiser lower it. Every value it finds is an upper bound on $E_0$, and the best one is the answer.

Take the simplest case, $H = Z$ on one qubit, with $E_0 = -1$ for the eigenstate $|1\rangle$. The expectation of $Z$ comes straight from probabilities, since $Z$ has eigenvalue $+1$ on $|0\rangle$ and $-1$ on $|1\rangle$:
$$\langle Z\rangle = (+1)\,P(0) + (-1)\,P(1) = P(0) - P(1).$$
Use the trial state $|\psi(\theta)\rangle = R_y(\theta)|0\rangle = \cos(\theta/2)|0\rangle + \sin(\theta/2)|1\rangle$. Then $P(0) = \cos^2(\theta/2)$ and $P(1) = \sin^2(\theta/2)$, so $E(\theta) = \cos\theta$. This never goes below $-1$, as the principle demands, and it reaches $-1$ at $\theta = \pi$, where the state is $|1\rangle$.`,
      },
      {
        kind: "callout",
        tone: "warning",
        title: "Upper bound, not the answer",
        md: String.raw`A low energy only shows that $E_0$ is at most that value. If the circuit cannot represent the true ground state, the optimiser stops above $E_0$ and nothing in the number says by how much. Report it as a bound.`,
      },
      {
        kind: "text",
        md: String.raw`The first circuit below sets $\theta = \pi$ and the result is 1 with probability 1, so $\langle Z\rangle = 0 - 1 = -1$. The second uses $\theta = \pi/2$, a halfway point, and gives $\langle Z\rangle = 0.5 - 0.5 = 0$.`,
      },
      {
        kind: "circuit",
        id: "ry-pi",
        title: "Ry(pi): the ground state of Z",
        qubits: 1,
        circuit: { cols: [[{ id: "Ryft", arg: "pi" }]] },
        expect: { "1": 1 },
        md: String.raw`By hand: $R_y(\pi)|0\rangle = \cos(\pi/2)|0\rangle + \sin(\pi/2)|1\rangle = |1\rangle$. So $P(1) = 1$ and $E = P(0) - P(1) = -1 = E_0$.`,
      },
      {
        kind: "circuit",
        id: "ry-half-pi",
        title: "Ry(pi/2): a worse trial state",
        qubits: 1,
        circuit: { cols: [[{ id: "Ryft", arg: "pi/2" }]] },
        expect: { "0": 0.5, "1": 0.5 },
        md: String.raw`By hand: $\cos^2(\pi/4) = \sin^2(\pi/4) = 1/2$, so $E = 0.5 - 0.5 = 0$. This is above $E_0 = -1$, consistent with the principle.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`A trial state gives $P(0) = 0.8$ and $P(1) = 0.2$. What is $\langle Z\rangle$?`,
        choices: [
          { id: "a", text: "0.6" },
          { id: "b", text: "1.0" },
          { id: "c", text: "-0.6" },
        ],
        answer: "a",
        explanation: String.raw`$\langle Z\rangle = P(0) - P(1) = 0.8 - 0.2 = 0.6$.`,
      },
      {
        id: "q2",
        prompt: "A VQE run reaches energy -0.9 for a Hamiltonian. What can you conclude?",
        choices: [
          { id: "a", text: String.raw`$E_0$ equals $-0.9$.` },
          { id: "b", text: String.raw`$E_0 \le -0.9$.` },
          { id: "c", text: String.raw`$E_0 \ge -0.9$.` },
        ],
        answer: "b",
        explanation: String.raw`Every trial energy is at least $E_0$, so $-0.9$ is an upper bound on the ground-state energy.`,
      },
    ],
    recap: [
      String.raw`For every state, $\langle\psi|H|\psi\rangle = \sum_k |c_k|^2 E_k \ge E_0$, because it is a weighted average of the eigenvalues.`,
      String.raw`$\langle Z\rangle = P(0) - P(1)$, so energies of $Z$-type terms are read from measurement probabilities.`,
      String.raw`VQE lowers $E(\theta)$ over circuit parameters; the result is an upper bound on $E_0$.`,
    ],
  },
  {
    id: "vqe/ansatz-and-optimizer",
    moduleId: "vqe",
    title: "Ansatz and optimiser",
    summary: "Build a hardware-efficient ansatz and optimise it with parameter-shift gradients.",
    minutes: 15,
    objectives: [
      "Describe a hardware-efficient ansatz as rotation layers plus entangling gates.",
      "Compute a gradient with the parameter-shift rule.",
      "Read a gradient-descent loop that minimises a measured energy.",
    ],
    blocks: [
      {
        kind: "text",
        md: String.raw`The ansatz is the circuit family $|\psi(\theta)\rangle$ whose parameters the optimiser tunes. A hardware-efficient ansatz uses gates a device does natively: a layer of single-qubit rotations, then entangling gates such as CNOT, repeated for as many layers as needed. It is cheap to run but it does not encode any knowledge about the problem. The trade-off is expressiveness: with too few layers the ansatz may not contain the ground state at all, and with many layers the optimiser has more parameters to search and the circuit is deeper and noisier on real devices. Choosing the depth is a judgement you test by comparing the energies you reach.

Our ansatz has two qubits: $R_y(\theta_0)$ on wire 0, $R_y(\theta_1)$ on wire 1, then CNOT with control wire 0 and target wire 1. Take the Hamiltonian $H = Z_0Z_1$. Conjugating by CNOT turns $Z_0Z_1$ into $Z_1$, so the energy depends only on wire 1 after its rotation: $E(\theta) = \cos\theta_1$. It does not depend on $\theta_0$ at all.`,
      },
      {
        kind: "math",
        tex: String.raw`\frac{\partial E}{\partial\theta} = \frac{E(\theta + \pi/2) - E(\theta - \pi/2)}{2}`,
        caption: "The parameter-shift rule for a gate generated by a Pauli operator, such as Ry.",
      },
      {
        kind: "text",
        md: String.raw`Gradient descent needs $\partial E/\partial\theta$. On hardware you cannot differentiate the circuit, but the parameter-shift rule gives the exact derivative from two extra runs with $\theta$ moved by $\pm\pi/2$. Check it on $E = \cos\theta_1$: the right side is $[\cos(\theta_1 + \pi/2) - \cos(\theta_1 - \pi/2)]/2 = (-\sin\theta_1 - \sin\theta_1)/2 = -\sin\theta_1$, which is the true derivative. The optimiser then updates $\theta \leftarrow \theta - \eta\,\partial E/\partial\theta$ with step size $\eta$.

For the circuit below we fix $\theta_0 = \pi/2$ and $\theta_1 = \pi/3$. Wire 0 is $|{+}\rangle$ and wire 1 has $P(0) = 3/4$. The CNOT flips wire 1 when wire 0 is 1. Labels read wire 1 then wire 0.`,
      },
      {
        kind: "circuit",
        id: "ansatz-fixed",
        title: "Ry, Ry, CNOT with fixed angles",
        qubits: 2,
        circuit: {
          cols: [
            [{ id: "Ryft", arg: "pi/2" }, { id: "Ryft", arg: "pi/3" }],
            ["•", "X"],
          ],
        },
        expect: { "00": 0.375, "01": 0.125, "10": 0.125, "11": 0.375 },
        md: String.raw`By hand: wire 0 is 0 or 1 with probability $1/2$. Wire 1 starts at 0 with probability $\cos^2(\pi/6) = 3/4$. If wire 0 is 0, wire 1 is unchanged: 00 has $1/2\cdot 3/4 = 0.375$ and 10 has $1/2\cdot 1/4 = 0.125$. If wire 0 is 1, wire 1 flips: 11 has $0.375$ and 01 has $0.125$. Then $E = P(\text{even}) - P(\text{odd}) = 0.75 - 0.25 = 0.5 = \cos(\pi/3)$.`,
      },
      {
        kind: "code",
        framework: "pennylane",
        title: "Gradient descent on the ansatz",
        code: String.raw`import pennylane as qml
from pennylane import numpy as np

dev = qml.device("default.qubit", wires=2)

@qml.qnode(dev, diff_method="parameter-shift")
def energy(params):
    qml.RY(params[0], wires=0)
    qml.RY(params[1], wires=1)
    qml.CNOT(wires=[0, 1])
    return qml.expval(qml.PauliZ(0) @ qml.PauliZ(1))

opt = qml.GradientDescentOptimizer(stepsize=0.4)
params = np.array([np.pi / 2, np.pi / 3], requires_grad=True)

for step in range(30):
    params = opt.step(energy, params)
    if step % 10 == 9:
        print(step + 1, float(energy(params)))

print("final energy", float(energy(params)))
print("theta_1", float(params[1]))
`,
        md: String.raw`The outer loop is classical: each step asks the circuit for the energy and its shifted copies, then moves the parameters downhill. Expect the energy to fall towards $-1$ as $\theta_1$ approaches $\pi$, while $\theta_0$ stays put because its gradient is 0.`,
      },
      {
        kind: "callout",
        tone: "warning",
        title: "Check what the optimiser can reach",
        md: String.raw`Gradient descent finds a nearby minimum, not necessarily the lowest one. A different start or a richer ansatz can end at a different energy, so compare several starts before trusting a result.`,
      },
    ],
    check: [
      {
        id: "q1",
        prompt: String.raw`For $E(\theta) = \cos\theta$ at $\theta = \pi/2$, what does the parameter-shift rule give?`,
        choices: [
          { id: "a", text: "-1" },
          { id: "b", text: "0" },
          { id: "c", text: "1" },
        ],
        answer: "a",
        explanation: String.raw`$[\cos(\pi) - \cos(0)]/2 = (-1 - 1)/2 = -1$, which equals $-\sin(\pi/2)$.`,
      },
      {
        id: "q2",
        prompt: String.raw`In this ansatz, why does $\theta_0$ not change the energy of $Z_0Z_1$?`,
        choices: [
          { id: "a", text: String.raw`CNOT maps $Z_0Z_1$ to $Z_1$, which does not involve wire 0.` },
          { id: "b", text: String.raw`$R_y(\theta_0)$ is always the identity.` },
          { id: "c", text: "The optimiser ignores it." },
        ],
        answer: "a",
        explanation: String.raw`Conjugation by CNOT sends $Z_0Z_1$ to $Z_1$, so only $\theta_1$ matters and $E = \cos\theta_1$.`,
      },
      {
        id: "q3",
        prompt: "Which part of the VQE loop runs on a classical computer?",
        choices: [
          { id: "a", text: "Updating the parameters from the gradient" },
          { id: "b", text: "Estimating the energy from circuit runs" },
          { id: "c", text: "Applying the rotation gates" },
        ],
        answer: "a",
        explanation: String.raw`The quantum device evaluates $E(\theta)$ and its shifted values. The parameter update $\theta \leftarrow \theta - \eta\,\partial E/\partial\theta$ is plain classical arithmetic.`,
      },
    ],
    recap: [
      "A hardware-efficient ansatz is a few layers of single-qubit rotations and entangling gates; it is cheap but problem-agnostic.",
      String.raw`The parameter-shift rule gives the exact gradient from two runs: $[E(\theta + \pi/2) - E(\theta - \pi/2)]/2$.`,
      "Gradient descent updates the parameters classically; it finds a nearby minimum, which is an upper bound on the ground-state energy.",
    ],
  },
];
