"""Challenge harness template (stdlib only at import time).

`render(cases, results_path, framework, entry, function)` returns the source of
`_harness.py`. The sandbox runs it instead of the learner's file. It runs `main.py` with
runpy, then for each case calls the learner's function and writes the list of results as
JSON to `results_path`, rewriting the file after every case so a later crash keeps the
earlier results.

Entry `build`: the function returns a circuit object of the case's framework
(Qiskit `QuantumCircuit`, Cirq `cirq.Circuit` on `cirq.LineQubit`s, PennyLane
`qml.tape.QuantumScript` on wires 0..n-1). The harness exports it to OpenQASM 2 with the
framework's own exporter, then normalises every framework the same way: parse with
`qasm2.loads(..., custom_instructions=qasm2.LEGACY_CUSTOM_INSTRUCTIONS)`, `transpile` to
the core basis, `qasm2.dumps`. Qiskit circuits skip the export and parse steps. Wire 0 is the
least significant bit everywhere; the endianness tests in tests/test_harness.py pin it.

Entry `values`: the function returns 1..MAX_VALUES finite numbers; the harness returns them
as floats and never judges them.

A case with an `oracle` (list of OpSpec dicts, angles in turns) also gets `oracle=` passed to
the function: a `QuantumCircuit` for Qiskit, a list of operations for Cirq and PennyLane.

Hidden cases (`visible` false): the error text is reduced to an exception class name, so
nothing the learner formats from the params leaves the process.
"""

import json
import re

from contract import CORE_BASIS, FRAMEWORKS, ENTRIES, LIMITS, MAX_VALUES

RESULTS_BUDGET_BYTES = 900_000  # the sandbox caps file size at 1 MB
CASE_SECONDS = 8  # soft per-case limit; the sandbox wall clock is the backstop

_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,31}$")

HARNESS_TEMPLATE = '''\
import json, math, numbers, os, re, runpy, signal, sys

CASES = __CASES__
RESULTS_PATH = __RESULTS_PATH__
CORE_BASIS = __CORE_BASIS__
MAX_QASM_BYTES = __MAX_QASM_BYTES__
BUDGET = __BUDGET__
FRAMEWORK = __FRAMEWORK__
ENTRY = __ENTRY__
FUNCTION = __FUNCTION__
CASE_SECONDS = __CASE_SECONDS__
MAX_VALUES = __MAX_VALUES__
TAU = 2 * math.pi
_CLASS_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")


class _CaseTimeout(BaseException):
    pass


def _on_alarm(signum, frame):
    raise _CaseTimeout()


def _describe(exc, visible):
    if visible:
        return (type(exc).__name__ + ": " + str(exc))[:300]
    name = type(exc).__name__
    return name if _CLASS_NAME.match(name) else "Exception"


def _write(results):
    tmp = RESULTS_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(results, f)
    os.replace(tmp, RESULTS_PATH)


# -- oracle fragments: OpSpecs -> the framework's own objects ----------------------------


def _oracle_qubits(case, ops):
    if case.get("qubits"):
        return case["qubits"]
    return 1 + max([w for op in ops for w in op["wires"]] or [0])


def _oracle_qiskit(n, ops):
    from qiskit import QuantumCircuit

    qc = QuantumCircuit(n)
    for op in ops:
        params = op.get("params") or []
        method = getattr(qc, op["gate"])
        if params:
            method(TAU * params[0], *op["wires"])
        else:
            method(*op["wires"])
    return qc


def _oracle_cirq(n, ops):
    import cirq

    fixed = {
        "h": cirq.H, "x": cirq.X, "y": cirq.Y, "z": cirq.Z, "s": cirq.S, "sdg": cirq.S ** -1,
        "t": cirq.T, "tdg": cirq.T ** -1, "cx": cirq.CNOT, "cz": cirq.CZ, "swap": cirq.SWAP,
    }
    turned = {
        "rx": lambda a: cirq.rx(a),
        "ry": lambda a: cirq.ry(a),
        "rz": lambda a: cirq.rz(a),
        "p": lambda a: cirq.ZPowGate(exponent=a / math.pi),
    }
    out = []
    for op in ops:
        gate = op["gate"]
        params = op.get("params") or []
        qubits = [cirq.LineQubit(w) for w in op["wires"]]
        g = turned[gate](TAU * params[0]) if gate in turned else fixed[gate]
        out.append(g.on(*qubits))
    return out


def _oracle_pennylane(n, ops):
    import pennylane as qml

    fixed = {
        "h": qml.Hadamard, "x": qml.PauliX, "y": qml.PauliY, "z": qml.PauliZ, "s": qml.S,
        "t": qml.T, "cx": qml.CNOT, "cz": qml.CZ, "swap": qml.SWAP,
    }
    turned = {"rx": qml.RX, "ry": qml.RY, "rz": qml.RZ, "p": qml.PhaseShift}
    out = []
    for op in ops:
        gate = op["gate"]
        params = op.get("params") or []
        wires = list(op["wires"])
        if gate in turned:
            out.append(turned[gate](TAU * params[0], wires=wires))
        elif gate == "sdg":
            out.append(qml.adjoint(qml.S(wires=wires)))
        elif gate == "tdg":
            out.append(qml.adjoint(qml.T(wires=wires)))
        else:
            out.append(fixed[gate](wires=wires))
    return out


_ORACLES = {"qiskit": _oracle_qiskit, "cirq": _oracle_cirq, "pennylane": _oracle_pennylane}


def _oracle_for(case):
    ops = case.get("oracle")
    if ops is None:
        return None
    return _ORACLES[FRAMEWORK](_oracle_qubits(case, ops), ops)


# -- extraction: framework circuit -> OpenQASM 2 over the core basis ----------------------


def _normalise(circuit):
    from qiskit import qasm2, transpile

    circuit = circuit.remove_final_measurements(inplace=False)
    compiled = transpile(circuit, basis_gates=list(CORE_BASIS) + ["measure"], optimization_level=0)
    return qasm2.dumps(compiled)


def _cirq_qasm(result, qubits):
    import cirq

    if not isinstance(result, cirq.AbstractCircuit):
        raise TypeError("build must return a cirq.Circuit, got " + type(result).__name__)
    used = sorted(result.all_qubits())
    for q in used:
        if not isinstance(q, cirq.LineQubit) or q.x < 0:
            raise ValueError("build must use cirq.LineQubit(0), LineQubit(1), ... found " + str(q))
    if qubits is None:
        qubits = 1 + max([q.x for q in used] or [0])
    for q in used:
        if q.x >= qubits:
            raise ValueError("build must use cirq.LineQubit.range(%d); found %s" % (qubits, q))
    bare = cirq.Circuit(op for op in result.all_operations() if not cirq.is_measurement(op))
    return bare.to_qasm(qubit_order=cirq.LineQubit.range(qubits))


def _pennylane_qasm(result, qubits):
    import pennylane as qml

    if not isinstance(result, qml.tape.QuantumScript):
        raise TypeError("build must return a qml.tape.QuantumScript, got " + type(result).__name__)
    wires = list(result.wires)
    for w in wires:
        if isinstance(w, bool) or not isinstance(w, numbers.Integral) or w < 0:
            raise ValueError("build must use integer wires 0, 1, ...; found wire " + repr(w))
    if qubits is None:
        qubits = 1 + max([int(w) for w in wires] or [0])
    for w in wires:
        if w >= qubits:
            raise ValueError("build must use wires 0..%d; found wire %d" % (qubits - 1, w))
    tape = qml.tape.QuantumScript(list(result.operations))
    return qml.to_openqasm(tape, wires=range(qubits), rotations=False, measure_all=False)


def _extract(result, case):
    from qiskit import QuantumCircuit, qasm2

    if FRAMEWORK == "qiskit":
        if not isinstance(result, QuantumCircuit):
            raise TypeError("build must return a QuantumCircuit, got " + type(result).__name__)
        return _normalise(result)
    text = (_cirq_qasm if FRAMEWORK == "cirq" else _pennylane_qasm)(result, case.get("qubits"))
    return _normalise(qasm2.loads(text, custom_instructions=qasm2.LEGACY_CUSTOM_INSTRUCTIONS))


def _coerce_values(result):
    if not isinstance(result, (list, tuple)) and hasattr(result, "tolist"):
        result = result.tolist()
    if not isinstance(result, (list, tuple)):
        raise TypeError(FUNCTION + " must return a list of numbers, got " + type(result).__name__)
    if not 1 <= len(result) <= MAX_VALUES:
        raise ValueError(FUNCTION + " must return 1 to %d numbers" % MAX_VALUES)
    out = []
    for x in result:
        if isinstance(x, bool) or not isinstance(x, numbers.Real):
            raise TypeError(FUNCTION + " must return only real numbers, got " + type(x).__name__)
        f = float(x)
        if not math.isfinite(f):
            raise ValueError(FUNCTION + " returned a number that is not finite")
        out.append(f)
    return out


# -- run ----------------------------------------------------------------------------------

learner = runpy.run_path("main.py", run_name="__learner__")

results = []
used = 0
signal.signal(signal.SIGALRM, _on_alarm)
for case in CASES:
    visible = case.get("visible", True)
    entry = {"caseId": case["id"], "qasm": None, "values": None, "error": None, "timedOut": False}
    try:
        signal.setitimer(signal.ITIMER_REAL, CASE_SECONDS)
        fn = learner.get(FUNCTION)
        if not callable(fn):
            raise TypeError("define a function named " + FUNCTION)
        kwargs = dict(case["params"])
        if ENTRY == "values":
            entry["values"] = _coerce_values(fn(**kwargs))
        else:
            oracle = _oracle_for(case)
            if oracle is not None:
                kwargs["oracle"] = oracle
            text = _extract(fn(**kwargs), case)
            size = len(text.encode("utf-8"))
            if size > MAX_QASM_BYTES or used + size > BUDGET:
                raise ValueError("the circuit is too large")
            used += size
            entry["qasm"] = text
    except _CaseTimeout:
        entry["timedOut"] = True
        entry["error"] = "timeout"
    except (Exception, SystemExit) as exc:
        entry["error"] = _describe(exc, visible)
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
    results.append(entry)
    _write(results)

if not CASES:
    _write(results)
'''


def render(cases, results_path, framework="qiskit", entry="build", function="build", case_seconds=CASE_SECONDS):
    """Return harness source with the cases embedded via json.loads(<repr(json)>).

    Each case is `{id, params?, visible?, qubits?, oracle?}`; `visible` defaults to true.
    """
    if framework not in FRAMEWORKS:
        raise ValueError("unknown framework: %r" % (framework,))
    if entry not in ENTRIES:
        raise ValueError("unknown entry: %r" % (entry,))
    if not isinstance(function, str) or not _NAME_RE.match(function):
        raise ValueError("invalid function name")
    payload = json.dumps(
        [
            {
                "id": c["id"],
                "params": c.get("params", {}),
                "visible": c.get("visible", True),
                "qubits": c.get("qubits"),
                "oracle": c.get("oracle"),
            }
            for c in cases
        ],
        ensure_ascii=True,
    )
    # The cases go in last so nothing inside them can be mistaken for a placeholder.
    return (
        HARNESS_TEMPLATE
        .replace("__RESULTS_PATH__", repr(results_path))
        .replace("__CORE_BASIS__", repr(list(CORE_BASIS)))
        .replace("__MAX_QASM_BYTES__", str(LIMITS["maxQasmBytes"]))
        .replace("__BUDGET__", str(RESULTS_BUDGET_BYTES))
        .replace("__FRAMEWORK__", repr(framework))
        .replace("__ENTRY__", repr(entry))
        .replace("__FUNCTION__", repr(function))
        .replace("__CASE_SECONDS__", str(float(case_seconds)))
        .replace("__MAX_VALUES__", str(MAX_VALUES))
        .replace("__CASES__", "json.loads(" + repr(payload) + ")")
    )
