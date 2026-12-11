import type { GateKey } from "./types";

/** One-line teaching briefs shown when a learner hovers a gate. */
export interface GateBrief {
  /** What the gate does, in plain words. */
  brief: string;
  /** Its action on basis states, or what it shows. */
  effect: string;
}

export const GATE_BRIEFS: Record<GateKey, GateBrief> = {
  H: { brief: "Puts a qubit into an equal superposition, and undoes it when applied twice", effect: "|0⟩ → (|0⟩ + |1⟩)/√2 · |1⟩ → (|0⟩ − |1⟩)/√2" },
  X: { brief: "Flips the qubit, the quantum NOT gate", effect: "|0⟩ → |1⟩ · |1⟩ → |0⟩" },
  Y: { brief: "Flips the qubit and adds a phase of i", effect: "|0⟩ → i|1⟩ · |1⟩ → −i|0⟩" },
  Z: { brief: "Leaves |0⟩ alone and flips the sign of |1⟩", effect: "|0⟩ → |0⟩ · |1⟩ → −|1⟩" },
  S: { brief: "Quarter turn about the Z axis, the square root of Z", effect: "|1⟩ → i|1⟩" },
  Sdg: { brief: "Undoes S, a quarter turn the other way about Z", effect: "|1⟩ → −i|1⟩" },
  T: { brief: "Eighth turn about the Z axis, the square root of S", effect: "|1⟩ → e^(iπ/4)|1⟩" },
  Tdg: { brief: "Undoes T, an eighth turn the other way about Z", effect: "|1⟩ → e^(−iπ/4)|1⟩" },
  SqrtX: { brief: "Half of an X flip, applied twice it equals X", effect: "|0⟩ → ((1+i)|0⟩ + (1−i)|1⟩)/2" },
  Rx: { brief: "Rotates the state about the X axis of the Bloch sphere by the angle you set", effect: "Rx(θ) = cos(θ/2)·I − i·sin(θ/2)·X" },
  Ry: { brief: "Rotates the state about the Y axis by the angle you set, with real amplitudes only", effect: "Ry(θ)|0⟩ = cos(θ/2)|0⟩ + sin(θ/2)|1⟩" },
  Rz: { brief: "Rotates the state about the Z axis by the angle you set, changing phase only", effect: "Rz(θ) = e^(−iθ/2)|0⟩⟨0| + e^(iθ/2)|1⟩⟨1|" },
  Phase: { brief: "Adds the phase you set to |1⟩ and leaves |0⟩ alone", effect: "|1⟩ → e^(iφ)|1⟩" },
  Swap: { brief: "Exchanges the states of the two qubits it joins", effect: "|01⟩ ↔ |10⟩" },
  Control: { brief: "Makes the other gates in its column act only when this qubit is |1⟩", effect: "Drop it in the same column as the gate to control" },
  AntiControl: { brief: "Makes the other gates in its column act only when this qubit is |0⟩", effect: "Drop it in the same column as the gate to control" },
  Measure: { brief: "Reads the qubit out as 0 or 1, after which the wire carries a classical bit", effect: "P(0) = |α|² · P(1) = |β|²" },
  Bloch: { brief: "Shows this qubit's state as a point on the Bloch sphere at this step", effect: "Display only, it does not change the state" },
  Chance: { brief: "Shows the chance of each outcome for the qubits it covers at this step", effect: "Display only, it does not change the state" },
  Amps: { brief: "Shows the amplitudes of the qubits it covers when they are not entangled with the rest", effect: "Display only, it does not change the state" },
  Density: { brief: "Shows the density matrix of the qubits it covers at this step", effect: "Display only, it does not change the state" },
  QFT: { brief: "Quantum Fourier transform over the qubits it covers, the core of phase estimation", effect: "|j⟩ → Σₖ e^(2πi·jk/N)|k⟩ / √N" },
  QFTdg: { brief: "Inverse quantum Fourier transform, turns phase back into a readable number", effect: "Undoes QFT on the same qubits" },
  Inc: { brief: "Adds 1 to the number stored in the qubits it covers, wrapping around", effect: "|k⟩ → |k + 1 mod 2ⁿ⟩" },
  Dec: { brief: "Subtracts 1 from the number stored in the qubits it covers, wrapping around", effect: "|k⟩ → |k − 1 mod 2ⁿ⟩" },
  AddA: { brief: "Adds the value held in input A to the qubits it covers", effect: "|k⟩ → |k + A mod 2ⁿ⟩, place an A gate in the same column" },
  SubA: { brief: "Subtracts the value held in input A from the qubits it covers", effect: "|k⟩ → |k − A mod 2ⁿ⟩, place an A gate in the same column" },
  InputA: { brief: "Marks these qubits as input A for +A and −A in the same column", effect: "Not changed by the arithmetic" },
};
