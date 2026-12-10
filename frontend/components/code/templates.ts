import type { Framework } from "@/lib/api/types";

export const TEMPLATES: Record<Framework | "qasm", string> = {
  qiskit: `from qiskit import QuantumCircuit
from qiskit_aer import AerSimulator

# Bell state: H on qubit 0, then CNOT 0 -> 1
qc = QuantumCircuit(2, 2)
qc.h(0)
qc.cx(0, 1)
qc.measure([0, 1], [0, 1])

result = AerSimulator().run(qc, shots=1024).result()
print(result.get_counts())
`,
  pennylane: `import pennylane as qml

dev = qml.device("default.qubit", wires=2)

# Bell state: H on wire 0, then CNOT 0 -> 1
@qml.qnode(dev)
def bell():
    qml.Hadamard(wires=0)
    qml.CNOT(wires=[0, 1])
    return qml.probs(wires=[0, 1])

print(bell())
`,
  cirq: `import cirq

q0, q1 = cirq.LineQubit.range(2)

# Bell state: H on q0, then CNOT q0 -> q1
circuit = cirq.Circuit(
    cirq.H(q0),
    cirq.CNOT(q0, q1),
    cirq.measure(q0, q1, key="m"),
)

result = cirq.Simulator().run(circuit, repetitions=1024)
print(result.histogram(key="m"))
`,
  qasm: `OPENQASM 2.0;
include "qelib1.inc";

// Bell state: H on qubit 0, then CNOT 0 -> 1
qreg q[2];
creg c[2];
h q[0];
cx q[0],q[1];
measure q[0] -> c[0];
measure q[1] -> c[1];
`,
};
