import unittest

from backends import local_backends, run_qasm
from contract import ExecError

BACKENDS = ("aer", "cirq", "pennylane")


def qasm(n, body):
    return f'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[{n}];\n{body}\n'


X0 = qasm(3, "x q[0];")
X1 = qasm(3, "x q[1];")
BELL = qasm(2, "h q[0];\ncx q[0],q[1];")
GHZ3 = qasm(3, "h q[0];\ncx q[0],q[1];\ncx q[1],q[2];")
RY3 = qasm(3, "ry(0.3) q[0];")
# Asymmetric circuit: catches wire-order slips and sign errors in phase gates.
MIXED = qasm(3, """
h q[0];
ry(0.7) q[1];
rx(1.1) q[2];
cx q[0],q[2];
s q[0];
t q[1];
sdg q[2];
tdg q[0];
p(0.9) q[1];
rz(0.4) q[2];
h q[0];
h q[1];
cz q[1],q[2];
swap q[0],q[2];
y q[1];
z q[0];
h q[2];
""")


class LocalBackendsTest(unittest.TestCase):
    def test_listing(self):
        infos = {b["id"]: b for b in local_backends()}
        self.assertEqual(set(infos), set(BACKENDS))
        for bid, info in infos.items():
            self.assertTrue(info["available"], bid)
            self.assertIsNone(info["reason"])
            self.assertEqual(info["devices"], [])
            self.assertEqual(info["framework"], bid if bid != "aer" else "qiskit")
            self.assertTrue(info["label"])


class RunQasmTest(unittest.TestCase):
    def test_x_on_wire_0_every_backend(self):
        for b in BACKENDS:
            with self.subTest(backend=b):
                r = run_qasm(X0, b, 200, 7)
                self.assertEqual(r["backend"], b)
                self.assertEqual(r["qubits"], 3)
                self.assertEqual(r["shots"], 200)
                self.assertEqual(r["seed"], 7)
                self.assertEqual(len(r["probabilities"]), 8)
                self.assertAlmostEqual(r["probabilities"][1], 1.0, places=9)
                self.assertEqual(r["counts"], {"001": 200})
                self.assertEqual(r["countsSource"], "simulator" if b == "aer" else "sampled")
                self.assertIn("durationMs", r)
                self.assertTrue(r["versions"])

    def test_x_on_wire_1_is_index_2(self):
        for b in BACKENDS:
            with self.subTest(backend=b):
                r = run_qasm(X1, b, 50, 1)
                self.assertAlmostEqual(r["probabilities"][2], 1.0, places=9)
                self.assertEqual(r["counts"], {"010": 50})

    def _agree(self, text):
        runs = {b: run_qasm(text, b, 100, 3) for b in BACKENDS}
        ref = runs["aer"]["probabilities"]
        self.assertAlmostEqual(sum(ref), 1.0, places=9)
        for b in ("cirq", "pennylane"):
            p = runs[b]["probabilities"]
            self.assertEqual(len(p), len(ref))
            for i, (x, y) in enumerate(zip(ref, p)):
                self.assertAlmostEqual(x, y, delta=1e-6, msg=f"{b} index {i}")
        return ref

    def test_bell_agrees(self):
        p = self._agree(BELL)
        self.assertAlmostEqual(p[0], 0.5, places=6)
        self.assertAlmostEqual(p[3], 0.5, places=6)

    def test_ghz3_agrees(self):
        p = self._agree(GHZ3)
        self.assertAlmostEqual(p[0], 0.5, places=6)
        self.assertAlmostEqual(p[7], 0.5, places=6)

    def test_ry_agrees(self):
        p = self._agree(RY3)
        import math
        self.assertAlmostEqual(p[1], math.sin(0.15) ** 2, places=6)

    def test_mixed_agrees(self):
        p = self._agree(MIXED)
        # not a trivial case: at least three outcomes carry weight
        self.assertGreaterEqual(sum(1 for x in p if x > 1e-3), 3)

    def test_counts_keys_match_probabilities(self):
        for b in BACKENDS:
            with self.subTest(backend=b):
                r = run_qasm(RY3, b, 500, 11)
                self.assertEqual(sum(r["counts"].values()), 500)
                for k in r["counts"]:
                    self.assertEqual(len(k), 3)
                self.assertTrue(set(r["counts"]) <= {"000", "001"})

    def test_same_seed_same_counts(self):
        for b in BACKENDS:
            with self.subTest(backend=b):
                a = run_qasm(GHZ3, b, 300, 42)
                c = run_qasm(GHZ3, b, 300, 42)
                self.assertEqual(a["counts"], c["counts"])

    def test_seed_none_is_returned(self):
        for b in BACKENDS:
            with self.subTest(backend=b):
                r = run_qasm(BELL, b, 10, None)
                self.assertIsInstance(r["seed"], int)
                self.assertGreaterEqual(r["seed"], 0)

    def test_sampled_counts_follow_seed_across_backends(self):
        c1 = run_qasm(GHZ3, "cirq", 400, 5)["counts"]
        c2 = run_qasm(GHZ3, "pennylane", 400, 5)["counts"]
        self.assertEqual(c1, c2)

    def test_measure_rejected(self):
        text = qasm(2, "h q[0];\ncreg c[2];\nmeasure q[0] -> c[0];")
        for b in BACKENDS:
            with self.subTest(backend=b):
                with self.assertRaises(ExecError) as cm:
                    run_qasm(text, b, 10, 1)
                self.assertEqual(cm.exception.code, "INVALID_QASM")
                self.assertEqual(cm.exception.status, 422)

    def test_eleven_qubits_rejected(self):
        for b in BACKENDS:
            with self.subTest(backend=b):
                with self.assertRaises(ExecError) as cm:
                    run_qasm(qasm(11, "h q[0];"), b, 10, 1)
                self.assertEqual(cm.exception.code, "TOO_MANY_QUBITS")
                self.assertEqual(cm.exception.status, 422)

    def test_ten_qubits_ok(self):
        r = run_qasm(qasm(10, "x q[9];"), "cirq", 10, 1)
        self.assertEqual(len(r["probabilities"]), 1024)
        self.assertEqual(r["counts"], {"1000000000": 10})

    def test_garbage_rejected(self):
        for b in BACKENDS:
            with self.subTest(backend=b):
                with self.assertRaises(ExecError) as cm:
                    run_qasm("this is not qasm", b, 10, 1)
                self.assertEqual(cm.exception.code, "INVALID_QASM")

    def test_unknown_backend(self):
        with self.assertRaises(ExecError) as cm:
            run_qasm(BELL, "nope", 10, 1)
        self.assertEqual(cm.exception.code, "BACKEND_UNAVAILABLE")


if __name__ == "__main__":
    unittest.main()
