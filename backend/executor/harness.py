"""Challenge harness template (stdlib only at import time).

`render(cases, results_path)` returns the source of `_harness.py`. The sandbox runs it
instead of the learner's file. It runs `main.py` with runpy, calls `build(**params)` once
per case, turns each returned QuantumCircuit into OpenQASM 2 over the core gate set and
writes the list of results as JSON to `results_path`.
"""

import json

from contract import CORE_BASIS, LIMITS

RESULTS_BUDGET_BYTES = 900_000  # the sandbox caps file size at 1 MB

HARNESS_TEMPLATE = '''\
import json, runpy, sys

CASES = __CASES__
RESULTS_PATH = __RESULTS_PATH__
CORE_BASIS = __CORE_BASIS__
MAX_QASM_BYTES = __MAX_QASM_BYTES__
BUDGET = __BUDGET__


def _describe(exc):
    return (type(exc).__name__ + ": " + str(exc))[:300]


def _write(results):
    with open(RESULTS_PATH, "w", encoding="utf-8") as f:
        json.dump(results, f)


learner = runpy.run_path("main.py", run_name="__learner__")

from qiskit import QuantumCircuit, qasm2, transpile

results = []
used = 0
for case in CASES:
    entry = {"caseId": case["id"], "qasm": None, "error": None}
    try:
        build = learner.get("build")
        if not callable(build):
            raise TypeError("define a function named build")
        circuit = build(**case["params"])
        if not isinstance(circuit, QuantumCircuit):
            raise TypeError("build must return a QuantumCircuit, got " + type(circuit).__name__)
        circuit = circuit.remove_final_measurements(inplace=False)
        compiled = transpile(circuit, basis_gates=list(CORE_BASIS) + ["measure"], optimization_level=0)
        text = qasm2.dumps(compiled)
        size = len(text.encode("utf-8"))
        if size > MAX_QASM_BYTES or used + size > BUDGET:
            raise ValueError("the circuit is too large")
        used += size
        entry["qasm"] = text
    except (Exception, SystemExit) as exc:
        entry["error"] = _describe(exc)
    results.append(entry)

_write(results)
'''


def render(cases, results_path):
    """Return harness source with the cases embedded via json.loads(<repr(json)>)."""
    payload = json.dumps(
        [{"id": c["id"], "params": c.get("params", {})} for c in cases],
        ensure_ascii=True,
    )
    # The cases go in last so nothing inside them can be mistaken for a placeholder.
    return (
        HARNESS_TEMPLATE
        .replace("__RESULTS_PATH__", repr(results_path))
        .replace("__CORE_BASIS__", repr(list(CORE_BASIS)))
        .replace("__MAX_QASM_BYTES__", str(LIMITS["maxQasmBytes"]))
        .replace("__BUDGET__", str(RESULTS_BUDGET_BYTES))
        .replace("__CASES__", "json.loads(" + repr(payload) + ")")
    )
