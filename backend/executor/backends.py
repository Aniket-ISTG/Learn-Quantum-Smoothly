"""Local simulator backends (aer, cirq, pennylane) for measure-free OpenQASM 2.

Every result uses the lab's order: probability index = sum(bit_w << w) and
count keys have wire 0 rightmost. Heavy imports happen inside the functions so
importing this module is cheap and listing backends never loads a simulator.
"""

import importlib.util
import re
import secrets
import time
from importlib import metadata

from contract import CORE_BASIS, LIMITS, ExecError

_QREG_RE = re.compile(r"\bqreg\s+[A-Za-z_]\w*\s*\[\s*(\d+)\s*\]")

_INFO = {
    "aer": ("Qiskit Aer", "qiskit", ("qiskit", "qiskit_aer")),
    "cirq": ("Cirq", "cirq", ("cirq",)),
    "pennylane": ("PennyLane", "pennylane", ("pennylane",)),
}

_VERSION_PACKAGES = {
    "aer": ("qiskit", "qiskit-aer", "numpy"),
    "cirq": ("qiskit", "cirq-core", "numpy"),
    "pennylane": ("qiskit", "pennylane", "numpy"),
}


def local_backends():
    """BackendInfo dicts for aer, cirq and pennylane."""
    out = []
    for bid, (label, framework, modules) in _INFO.items():
        missing = [m for m in modules if importlib.util.find_spec(m) is None]
        out.append({
            "id": bid,
            "label": label,
            "framework": framework,
            "available": not missing,
            "reason": f"{missing[0]} is not installed" if missing else None,
            "devices": [],
        })
    return out


def _versions(backend):
    out = {}
    for pkg in _VERSION_PACKAGES[backend]:
        try:
            out[pkg] = metadata.version(pkg)
        except metadata.PackageNotFoundError:
            pass
    return out


def _load(qasm):
    """Parse QASM 2 and enforce the measure-free, <= 10 qubit rules."""
    max_q = LIMITS["maxQubits"]
    declared = sum(int(m) for m in _QREG_RE.findall(qasm))
    if declared > max_q:
        raise ExecError("TOO_MANY_QUBITS", f"{declared} qubits requested; the limit is {max_q}")

    from qiskit import qasm2

    try:
        circ = qasm2.loads(qasm, custom_instructions=qasm2.LEGACY_CUSTOM_INSTRUCTIONS)
    except Exception as exc:  # QASM2ParseError and friends
        raise ExecError("INVALID_QASM", f"Cannot parse OpenQASM 2: {str(exc)[:300]}") from None

    if circ.num_qubits < 1:
        raise ExecError("INVALID_QASM", "The circuit has no qubits")
    if circ.num_qubits > max_q:
        raise ExecError("TOO_MANY_QUBITS", f"{circ.num_qubits} qubits requested; the limit is {max_q}")
    for inst in circ.data:
        name = inst.operation.name
        if name == "measure":
            raise ExecError("INVALID_QASM", "measure is not allowed; send a measurement-free circuit")
        if name in ("reset", "if_else") or getattr(inst.operation, "condition", None) is not None:
            raise ExecError("INVALID_QASM", "reset and conditional operations are not allowed")
    return circ


def _to_basis(circ):
    """Transpile to CORE_BASIS and return [(name, wires, params)]."""
    from qiskit import transpile

    try:
        t = transpile(circ, basis_gates=list(CORE_BASIS), optimization_level=0)
    except Exception as exc:
        raise ExecError("INVALID_QASM", f"Cannot reduce the circuit to the core gate set: {str(exc)[:300]}") from None
    ops = []
    for inst in t.data:
        name = inst.operation.name
        if name == "barrier":
            continue
        wires = [t.find_bit(q).index for q in inst.qubits]
        params = [float(p) for p in inst.operation.params]
        ops.append((name, wires, params))
    return ops


def _to_lab_order(p, n):
    """Big-endian probabilities (wire 0 most significant) -> index = sum bit_w << w."""
    import numpy as np

    p = np.asarray(p, dtype=np.float64)
    if n <= 1:
        return p.reshape(-1)
    return p.reshape([2] * n).transpose(list(range(n))[::-1]).reshape(-1)


def _cirq_probabilities(circ):
    import cirq
    import numpy as np

    n = circ.num_qubits
    qubits = cirq.LineQubit.range(n)
    fixed = {
        "h": cirq.H, "x": cirq.X, "y": cirq.Y, "z": cirq.Z,
        "s": cirq.S, "sdg": cirq.S ** -1, "t": cirq.T, "tdg": cirq.T ** -1,
        "cx": cirq.CNOT, "cz": cirq.CZ, "swap": cirq.SWAP,
    }
    ops = []
    for name, wires, params in _to_basis(circ):
        targets = [qubits[w] for w in wires]
        if name in fixed:
            ops.append(fixed[name].on(*targets))
        elif name == "rx":
            ops.append(cirq.rx(params[0]).on(*targets))
        elif name == "ry":
            ops.append(cirq.ry(params[0]).on(*targets))
        elif name == "rz":
            ops.append(cirq.rz(params[0]).on(*targets))
        elif name == "p":
            ops.append(cirq.ZPowGate(exponent=params[0] / np.pi).on(*targets))
        else:
            raise ExecError("INVALID_QASM", f"Unsupported operation: {name}")
    c = cirq.Circuit(ops)
    sv = cirq.Simulator(dtype=np.complex128).simulate(c, qubit_order=qubits).final_state_vector
    return _to_lab_order(np.abs(sv) ** 2, n)


def _pennylane_probabilities(circ):
    import pennylane as qml

    n = circ.num_qubits
    ops = _to_basis(circ)
    for name, _, _ in ops:
        if name not in CORE_BASIS:
            raise ExecError("INVALID_QASM", f"Unsupported operation: {name}")
    dev = qml.device("default.qubit", wires=n)

    @qml.qnode(dev)
    def node():
        for name, w, p in ops:
            if name == "h":
                qml.Hadamard(wires=w[0])
            elif name == "x":
                qml.PauliX(wires=w[0])
            elif name == "y":
                qml.PauliY(wires=w[0])
            elif name == "z":
                qml.PauliZ(wires=w[0])
            elif name == "s":
                qml.S(wires=w[0])
            elif name == "sdg":
                qml.adjoint(qml.S(wires=w[0]))
            elif name == "t":
                qml.T(wires=w[0])
            elif name == "tdg":
                qml.adjoint(qml.T(wires=w[0]))
            elif name == "rx":
                qml.RX(p[0], wires=w[0])
            elif name == "ry":
                qml.RY(p[0], wires=w[0])
            elif name == "rz":
                qml.RZ(p[0], wires=w[0])
            elif name == "p":
                qml.PhaseShift(p[0], wires=w[0])
            elif name == "cx":
                qml.CNOT(wires=w)
            elif name == "cz":
                qml.CZ(wires=w)
            elif name == "swap":
                qml.SWAP(wires=w)
        return qml.probs(wires=list(range(n)))

    return _to_lab_order(node(), n)


def _sample_counts(p, n, shots, seed):
    import numpy as np

    p = np.clip(np.asarray(p, dtype=np.float64), 0.0, None)
    p = p / p.sum()
    draw = np.random.default_rng(seed).multinomial(shots, p)
    return {format(i, f"0{n}b"): int(c) for i, c in enumerate(draw) if c > 0}


def _aer(circ, shots, seed):
    from qiskit import transpile
    from qiskit.quantum_info import Statevector
    from qiskit_aer import AerSimulator

    probs = [float(x) for x in Statevector(circ).probabilities()]
    sim = AerSimulator()
    measured = circ.measure_all(inplace=False)
    result = sim.run(transpile(measured, sim), shots=shots, seed_simulator=seed).result()
    counts = {k.replace(" ", ""): int(v) for k, v in result.get_counts().items()}
    return probs, counts, "simulator"


def run_qasm(qasm, backend, shots, seed):
    """Run measure-free OpenQASM 2 on a local simulator.

    Returns the RunQasmResponse dict. seed None draws one and returns it; a given
    seed is reduced modulo 2**31 so every engine accepts it.
    """
    if backend not in _INFO:
        raise ExecError("BACKEND_UNAVAILABLE", f"Unknown local backend: {backend}")
    if not isinstance(shots, int) or isinstance(shots, bool) or not 1 <= shots <= LIMITS["maxShots"]:
        raise ExecError("INVALID_REQUEST", f"shots must be an integer from 1 to {LIMITS['maxShots']}")

    started = time.perf_counter()
    seed = secrets.randbelow(2 ** 31) if seed is None else int(seed) % (2 ** 31)
    circ = _load(qasm)
    n = circ.num_qubits

    try:
        if backend == "aer":
            probs, counts, source = _aer(circ, shots, seed)
        else:
            raw = _cirq_probabilities(circ) if backend == "cirq" else _pennylane_probabilities(circ)
            probs = [float(x) for x in raw]
            counts = _sample_counts(raw, n, shots, seed)
            source = "sampled"
    except ExecError:
        raise
    except Exception as exc:
        raise ExecError("BACKEND_ERROR", f"{backend} failed: {type(exc).__name__}") from None

    return {
        "backend": backend,
        "deviceId": None,
        "qubits": n,
        "shots": shots,
        "seed": seed,
        "probabilities": probs,
        "counts": counts,
        "countsSource": source,
        "durationMs": int((time.perf_counter() - started) * 1000),
        "versions": _versions(backend),
    }
