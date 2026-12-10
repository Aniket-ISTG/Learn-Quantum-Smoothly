"""Cross-check the JS exporter fixtures against the Python backends.

FIXTURES (default ../fixtures/circuits.json, relative to backend/executor) is the file
written by node-backend/circuit/test/write-fixtures.js. Each entry's qasm must give the
fixture probabilities on aer, cirq and pennylane, and each exported code snippet must
give them when run with exec, after converting to the lab's bit order
(index = sum of bit_w << w, wire 0 least significant).
"""

import json
import math
import os
import unittest

import numpy as np

from backends import run_qasm

TOL = 1e-6
EXECUTOR_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_PATH = os.path.join(EXECUTOR_DIR, "..", "fixtures", "circuits.json")


def load_fixtures():
    explicit = os.environ.get("FIXTURES")
    path = explicit or DEFAULT_PATH
    if not os.path.exists(path):
        if explicit:
            raise FileNotFoundError(f"FIXTURES points at a missing file: {path}")
        return None
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, list) or not data:
        raise ValueError(f"{path} must hold a non-empty list of fixtures")
    return data


def big_endian_to_lab(p, n):
    """Probabilities with wire 0 as the most significant bit -> wire 0 least significant."""
    p = np.asarray(p, dtype=np.float64)
    if n <= 1:
        return p.reshape(-1)
    return p.reshape([2] * n).transpose(list(range(n))[::-1]).reshape(-1)


def qubits_of(probabilities):
    n = int(round(math.log2(len(probabilities))))
    assert 2 ** n == len(probabilities)
    return n


def run_snippet(framework, code, n):
    """exec the exported snippet and return lab-order probabilities."""
    ns = {"__name__": "__fixture__"}
    exec(compile(code, f"<{framework}-snippet>", "exec"), ns)
    if framework == "qiskit":
        from qiskit.quantum_info import Statevector

        # Qiskit is little-endian already: index = sum bit_w << w.
        return np.asarray(Statevector(ns["qc"]).probabilities(), dtype=np.float64)
    if framework == "cirq":
        import cirq

        qubits = list(ns["q"])
        sv = cirq.Simulator(dtype=np.complex128).simulate(
            ns["circuit"], qubit_order=qubits
        ).final_state_vector
        return big_endian_to_lab(np.abs(sv) ** 2, len(qubits))
    if framework == "pennylane":
        probs = np.asarray(ns["circuit"](), dtype=np.float64)
        return big_endian_to_lab(probs, qubits_of(probs))
    raise AssertionError(framework)


FIXTURES = load_fixtures()


@unittest.skipIf(FIXTURES is None, "no fixtures file (set FIXTURES)")
class FixtureTest(unittest.TestCase):
    def assertClose(self, got, want, label):
        self.assertEqual(len(got), len(want), f"{label}: length")
        for i, (g, w) in enumerate(zip(got, want)):
            self.assertAlmostEqual(float(g), float(w), delta=TOL, msg=f"{label}: index {i}")

    def test_file_shape(self):
        self.assertGreaterEqual(len(FIXTURES), 12)
        names = [f["name"] for f in FIXTURES]
        self.assertEqual(len(names), len(set(names)), "fixture names must be unique")
        for f in FIXTURES:
            self.assertIn("qasm", f)
            self.assertIn("probabilities", f)
            self.assertEqual(set(f["code"]), {"qiskit", "cirq", "pennylane"}, f["name"])
            self.assertAlmostEqual(sum(f["probabilities"]), 1.0, delta=1e-9, msg=f["name"])

    def test_qasm_on_every_backend(self):
        for f in FIXTURES:
            for backend in ("aer", "cirq", "pennylane"):
                with self.subTest(fixture=f["name"], backend=backend):
                    r = run_qasm(f["qasm"], backend, 64, 1)
                    self.assertEqual(r["qubits"], qubits_of(f["probabilities"]))
                    self.assertClose(r["probabilities"], f["probabilities"], f"{f['name']}/{backend}")

    def test_code_snippets_with_exec(self):
        for f in FIXTURES:
            n = qubits_of(f["probabilities"])
            for framework in ("qiskit", "cirq", "pennylane"):
                with self.subTest(fixture=f["name"], framework=framework):
                    got = run_snippet(framework, f["code"][framework], n)
                    self.assertClose(got, f["probabilities"], f"{f['name']}/{framework} snippet")

    def test_x_on_wire_0_is_index_1(self):
        x0 = next(f for f in FIXTURES if f["name"] == "x-wire0")
        self.assertAlmostEqual(x0["probabilities"][1], 1.0, places=9)


if __name__ == "__main__":
    unittest.main()
