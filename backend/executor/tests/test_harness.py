"""Challenge harness: exporters, endianness, oracle fragments, values coercion, hidden-case output.

The rendered harness runs in a plain subprocess here (no sandbox; the sandbox has its own
tests), so these tests cover what the harness computes, not how it is confined.
"""

import json
import math
import os
import subprocess
import sys
import tempfile
import unittest

import numpy as np
from qiskit import QuantumCircuit, qasm2
from qiskit.quantum_info import Operator, Statevector

import harness
from contract import CORE_BASIS

TAU = 2 * math.pi

LEARNERS = {
    "qiskit": "from qiskit import QuantumCircuit\n",
    "cirq": "import cirq\n",
    "pennylane": "import pennylane as qml\n",
}


def run_harness(code, cases, framework="qiskit", entry="build", function="build", case_seconds=None, args=None):
    """Render the harness, run it beside main.py, return (results list or None, CompletedProcess)."""
    with tempfile.TemporaryDirectory(prefix="lqs-h-") as d:
        results_path = os.path.join(d, "_results.json")
        kwargs = {} if case_seconds is None else {"case_seconds": case_seconds}
        source = harness.render(cases, results_path, framework, entry, function, **kwargs) if args is None \
            else harness.render(*args)
        with open(os.path.join(d, "_harness.py"), "w", encoding="utf-8") as f:
            f.write(source)
        with open(os.path.join(d, "main.py"), "w", encoding="utf-8") as f:
            f.write(code)
        proc = subprocess.run(
            [sys.executable, "-I", "_harness.py"], cwd=d, capture_output=True, text=True, timeout=120,
            env={"PATH": os.environ.get("PATH", ""), "MPLBACKEND": "Agg", "HOME": d},
        )
        results = None
        if os.path.exists(results_path):
            with open(results_path, encoding="utf-8") as f:
                results = json.load(f)
        return results, proc


def probabilities(qasm):
    circuit = qasm2.loads(qasm, custom_instructions=qasm2.LEGACY_CUSTOM_INSTRUCTIONS)
    return Statevector(circuit).probabilities()


def unitary(qasm):
    return Operator(qasm2.loads(qasm, custom_instructions=qasm2.LEGACY_CUSTOM_INSTRUCTIONS))


def case(cid="visible", params=None, **extra):
    return {"id": cid, "params": params or {}, **extra}


def x_circuit(framework, wire, qubits):
    """Learner source: X on one wire of a register, no other gates."""
    return {
        "qiskit": f"{LEARNERS['qiskit']}def build():\n    qc = QuantumCircuit({qubits})\n    qc.x({wire})\n    return qc\n",
        "cirq": f"{LEARNERS['cirq']}def build():\n    q = cirq.LineQubit.range({qubits})\n    return cirq.Circuit([cirq.X(q[{wire}])])\n",
        "pennylane": f"{LEARNERS['pennylane']}def build():\n    return qml.tape.QuantumScript([qml.PauliX({wire})])\n",
    }[framework]


class EndiannessSelfTest(unittest.TestCase):
    """Lab convention: wire 0 is the least significant bit of the basis index."""

    def check(self, framework, wire, qubits, index):
        results, proc = run_harness(
            x_circuit(framework, wire, qubits), [case(qubits=qubits)], framework=framework
        )
        self.assertIsNotNone(results, proc.stderr[-1500:])
        self.assertIsNone(results[0]["error"], results[0])
        p = probabilities(results[0]["qasm"])
        self.assertEqual(len(p), 2**qubits)
        self.assertAlmostEqual(p[index], 1.0, places=9)

    def test_x_on_wire_0_of_2_is_index_1(self):
        for framework in LEARNERS:
            with self.subTest(framework=framework):
                self.check(framework, 0, 2, 1)

    def test_x_on_wire_2_of_3_is_index_4(self):
        for framework in LEARNERS:
            with self.subTest(framework=framework):
                self.check(framework, 2, 3, 4)


# Every core gate once, with parameters in turns. Wires 0..2.
ALL_OPS = [
    {"gate": "h", "wires": [0]},
    {"gate": "x", "wires": [1]},
    {"gate": "y", "wires": [2]},
    {"gate": "z", "wires": [0]},
    {"gate": "s", "wires": [1]},
    {"gate": "sdg", "wires": [2]},
    {"gate": "t", "wires": [0]},
    {"gate": "tdg", "wires": [1]},
    {"gate": "rx", "wires": [2], "params": [0.125]},
    {"gate": "ry", "wires": [0], "params": [0.3]},
    {"gate": "rz", "wires": [1], "params": [0.7]},
    {"gate": "p", "wires": [2], "params": [0.1]},
    {"gate": "cx", "wires": [2, 0]},
    {"gate": "cz", "wires": [1, 2]},
    {"gate": "swap", "wires": [0, 1]},
    {"gate": "p", "wires": [0], "params": [0.875]},
]

ORACLE_LEARNERS = {
    "qiskit": f"{LEARNERS['qiskit']}def build(oracle):\n    return oracle\n",
    "cirq": f"{LEARNERS['cirq']}def build(oracle):\n    return cirq.Circuit(oracle)\n",
    "pennylane": f"{LEARNERS['pennylane']}def build(oracle):\n    return qml.tape.QuantumScript(oracle)\n",
}


def reference(ops, qubits):
    qc = QuantumCircuit(qubits)
    for op in ops:
        gate, wires, params = op["gate"], op["wires"], op.get("params") or []
        if params:
            getattr(qc, gate)(TAU * params[0], *wires)
        else:
            getattr(qc, gate)(*wires)
    return Operator(qc)


class OracleFragmentTest(unittest.TestCase):
    def run_oracle(self, framework, ops, qubits=3):
        results, proc = run_harness(
            ORACLE_LEARNERS[framework], [case(oracle=ops, qubits=qubits)], framework=framework
        )
        self.assertIsNotNone(results, proc.stderr[-1500:])
        self.assertIsNone(results[0]["error"], results[0])
        return results[0]["qasm"]

    def test_every_gate_round_trips_in_every_framework(self):
        expected = reference(ALL_OPS, 3)
        for framework in LEARNERS:
            with self.subTest(framework=framework):
                qasm = self.run_oracle(framework, ALL_OPS)
                self.assertTrue(unitary(qasm).equiv(expected), qasm)

    def test_each_gate_alone(self):
        for framework in LEARNERS:
            for op in ALL_OPS:
                with self.subTest(framework=framework, gate=op["gate"], wires=op["wires"]):
                    qasm = self.run_oracle(framework, [op])
                    self.assertTrue(unitary(qasm).equiv(reference([op], 3)), qasm)

    def test_output_uses_only_core_gates(self):
        allowed = set(CORE_BASIS) | {"qreg", "OPENQASM", "include", "measure", "creg", "barrier"}
        for framework in LEARNERS:
            with self.subTest(framework=framework):
                qasm = self.run_oracle(framework, ALL_OPS)
                for line in qasm.splitlines():
                    word = line.replace("(", " ").split(" ")[0].rstrip(";")
                    if word:
                        self.assertIn(word, allowed, line)

    def test_oracle_register_size_follows_qubits(self):
        for framework in LEARNERS:
            with self.subTest(framework=framework):
                qasm = self.run_oracle(framework, [{"gate": "x", "wires": [0]}], qubits=4)
                self.assertEqual(len(probabilities(qasm)), 16)

    def test_empty_oracle_is_an_empty_circuit(self):
        for framework in LEARNERS:
            with self.subTest(framework=framework):
                qasm = self.run_oracle(framework, [], qubits=2)
                self.assertAlmostEqual(probabilities(qasm)[0], 1.0)

    def test_no_oracle_kwarg_without_an_oracle(self):
        code = f"{LEARNERS['qiskit']}def build(n):\n    return QuantumCircuit(n)\n"
        results, _ = run_harness(code, [case(params={"n": 2})])
        self.assertIsNone(results[0]["error"])

    def test_oracle_is_not_a_param_and_params_still_arrive(self):
        code = (
            f"{LEARNERS['qiskit']}def build(n, oracle):\n"
            "    qc = QuantumCircuit(n + 1)\n"
            "    qc.compose(oracle, inplace=True)\n"
            "    return qc\n"
        )
        ops = [{"gate": "cx", "wires": [0, 2]}]
        results, _ = run_harness(code, [case(params={"n": 2}, oracle=ops, qubits=3)])
        self.assertIsNone(results[0]["error"], results[0])
        self.assertTrue(unitary(results[0]["qasm"]).equiv(reference(ops, 3)))


class FrameworkErrorsTest(unittest.TestCase):
    def error_of(self, framework, code, **extra):
        results, proc = run_harness(code, [case(qubits=2, **extra)], framework=framework)
        self.assertIsNotNone(results, proc.stderr[-1500:])
        self.assertIsNone(results[0]["qasm"])
        return results[0]["error"]

    def test_wrong_return_types(self):
        for framework, code, word in [
            ("qiskit", "def build():\n    return 1\n", "QuantumCircuit"),
            ("cirq", "def build():\n    return [1]\n", "cirq.Circuit"),
            ("pennylane", "def build():\n    return 1\n", "QuantumScript"),
        ]:
            with self.subTest(framework=framework):
                err = self.error_of(framework, code)
                self.assertIn("TypeError", err)
                self.assertIn(word, err)

    def test_cirq_needs_line_qubits_in_range(self):
        named = "import cirq\ndef build():\n    return cirq.Circuit([cirq.X(cirq.NamedQubit('a'))])\n"
        self.assertIn("LineQubit", self.error_of("cirq", named))
        far = "import cirq\ndef build():\n    return cirq.Circuit([cirq.X(cirq.LineQubit(5))])\n"
        self.assertIn("LineQubit", self.error_of("cirq", far))

    def test_pennylane_needs_integer_wires_in_range(self):
        named = "import pennylane as qml\ndef build():\n    return qml.tape.QuantumScript([qml.PauliX('a')])\n"
        self.assertIn("wire", self.error_of("pennylane", named))
        far = "import pennylane as qml\ndef build():\n    return qml.tape.QuantumScript([qml.PauliX(5)])\n"
        self.assertIn("wire", self.error_of("pennylane", far))

    def test_cirq_and_pennylane_final_measurements_are_dropped(self):
        cirq_code = (
            "import cirq\ndef build():\n    q = cirq.LineQubit.range(2)\n"
            "    return cirq.Circuit([cirq.H(q[0]), cirq.CNOT(q[0], q[1]), cirq.measure(*q, key='m')])\n"
        )
        results, proc = run_harness(cirq_code, [case(qubits=2)], framework="cirq")
        self.assertIsNone(results[0]["error"], proc.stderr[-800:])
        self.assertNotIn("measure", results[0]["qasm"])
        pl_code = (
            "import pennylane as qml\ndef build():\n"
            "    with qml.tape.QuantumTape() as t:\n"
            "        qml.Hadamard(0)\n        qml.CNOT([0, 1])\n        qml.probs(wires=[0, 1])\n"
            "    return t\n"
        )
        results, proc = run_harness(pl_code, [case(qubits=2)], framework="pennylane")
        self.assertIsNone(results[0]["error"], proc.stderr[-800:])
        self.assertNotIn("measure", results[0]["qasm"])
        p = probabilities(results[0]["qasm"])
        self.assertAlmostEqual(p[0], 0.5)
        self.assertAlmostEqual(p[3], 0.5)

    def test_qubit_count_is_inferred_when_not_given(self):
        results, _ = run_harness(x_circuit("cirq", 2, 3), [case()], framework="cirq")
        self.assertEqual(len(probabilities(results[0]["qasm"])), 8)
        results, _ = run_harness(x_circuit("pennylane", 2, 3), [case()], framework="pennylane")
        self.assertEqual(len(probabilities(results[0]["qasm"])), 8)


class HiddenCaseOutputTest(unittest.TestCase):
    RAISES = "def build(secret):\n    raise ValueError('secret is %r' % (secret,))\n"

    def test_visible_error_keeps_its_message(self):
        results, _ = run_harness(self.RAISES, [case(params={"secret": 5}, visible=True)])
        self.assertEqual(results[0]["error"], "ValueError: secret is 5")

    def test_hidden_error_is_the_class_name_only(self):
        results, _ = run_harness(self.RAISES, [case(params={"secret": 5}, visible=False)])
        self.assertEqual(results[0]["error"], "ValueError")
        self.assertNotIn("5", json.dumps(results))

    def test_hidden_class_name_cannot_carry_text(self):
        code = (
            "def build(secret):\n"
            "    raise type('secret %r' % (secret,), (Exception,), {})('x')\n"
        )
        results, _ = run_harness(code, [case(params={"secret": 7}, visible=False)])
        self.assertEqual(results[0]["error"], "Exception")

    def test_hidden_values_error_is_the_class_name_only(self):
        code = "def angles(secret):\n    return [float('nan')]\n"
        results, _ = run_harness(code, [case(params={"secret": 3}, visible=False)], entry="values", function="angles")
        self.assertEqual(results[0]["error"], "ValueError")

    def test_default_is_visible(self):
        results, _ = run_harness(self.RAISES, [case(params={"secret": 5})])
        self.assertIn("secret is 5", results[0]["error"])

    def test_one_failing_case_does_not_stop_the_next(self):
        code = (
            "from qiskit import QuantumCircuit\n"
            "def build(n):\n    if n == 0:\n        raise ValueError('zero')\n    return QuantumCircuit(n)\n"
        )
        results, _ = run_harness(code, [case("a", {"n": 0}), case("b", {"n": 2})])
        self.assertIn("ValueError", results[0]["error"])
        self.assertIsNone(results[1]["error"])
        self.assertIn("qreg q[2]", results[1]["qasm"])

    def test_a_slow_case_times_out_alone(self):
        code = (
            "from qiskit import QuantumCircuit\n"
            "def build(n):\n    if n == 0:\n        while True:\n            pass\n    return QuantumCircuit(n)\n"
        )
        results, _ = run_harness(
            code, [case("slow", {"n": 0}, visible=False), case("fast", {"n": 1}, visible=False)], case_seconds=1
        )
        slow, fast = results
        self.assertTrue(slow["timedOut"])
        self.assertEqual(slow["error"], "timeout")
        self.assertIsNone(slow["qasm"])
        self.assertFalse(fast["timedOut"])
        self.assertIsNotNone(fast["qasm"])

    def test_results_are_on_disk_after_each_case(self):
        # A later case that kills the process must not erase the earlier result.
        code = (
            "import os\nfrom qiskit import QuantumCircuit\n"
            "def build(n):\n    if n == 0:\n        os._exit(3)\n    return QuantumCircuit(n)\n"
        )
        results, _ = run_harness(code, [case("a", {"n": 1}), case("b", {"n": 0})])
        self.assertEqual([r["caseId"] for r in results], ["a"])
        self.assertIsNotNone(results[0]["qasm"])


class ValuesEntryTest(unittest.TestCase):
    def values(self, expr, **extra):
        code = f"import numpy as np\ndef angles(n):\n    return {expr}\n"
        results, proc = run_harness(code, [case(params={"n": 2}, **extra)], entry="values", function="angles")
        self.assertIsNotNone(results, proc.stderr[-1500:])
        return results[0]

    def test_numbers_become_floats(self):
        for expr in ["[0.5, 1]", "(0.5, 1)", "np.array([0.5, 1])", "np.array([0.5, 1], dtype=np.float32)",
                     "[np.float64(0.5), np.int64(1)]"]:
            with self.subTest(expr=expr):
                out = self.values(expr)
                self.assertIsNone(out["error"], out)
                self.assertEqual(out["values"], [0.5, 1.0])
                self.assertTrue(all(type(v) is float for v in out["values"]))
                self.assertIsNone(out["qasm"])

    def test_sixteen_values_are_allowed(self):
        out = self.values("list(range(16))")
        self.assertEqual(len(out["values"]), 16)

    def test_rejected_shapes(self):
        for expr in ["0.5", "None", "'ab'", "{'a': 1}", "[]", "list(range(17))", "[True, False]",
                     "[1, 'a']", "[[1, 2]]", "[1j]", "np.zeros((2, 2))", "iter([1, 2])", "[None]"]:
            with self.subTest(expr=expr):
                out = self.values(expr)
                self.assertIsNone(out["values"], out)
                self.assertRegex(out["error"], r"^(TypeError|ValueError)")

    def test_non_finite_is_rejected(self):
        for expr in ["[float('nan')]", "[float('inf')]", "[1, -float('inf')]", "[np.nan]"]:
            with self.subTest(expr=expr):
                out = self.values(expr)
                self.assertIsNone(out["values"])
                self.assertIn("ValueError", out["error"])

    def test_missing_function(self):
        code = "def other():\n    return [1]\n"
        results, _ = run_harness(code, [case()], entry="values", function="angles")
        self.assertIn("angles", results[0]["error"])

    def test_framework_is_irrelevant_to_values(self):
        for framework in LEARNERS:
            with self.subTest(framework=framework):
                code = "def angles(n):\n    return [n / 2]\n"
                results, _ = run_harness(code, [case(params={"n": 3})], framework=framework, entry="values", function="angles")
                self.assertEqual(results[0]["values"], [1.5])


class LegacyQiskitTest(unittest.TestCase):
    """Run-03 requests: two positional arguments, qiskit, build."""

    BELL = (
        "from qiskit import QuantumCircuit\n"
        "def build(n=2):\n    qc = QuantumCircuit(n)\n    qc.h(0)\n    qc.cx(0, 1)\n    qc.measure_all()\n    return qc\n"
    )

    def test_two_argument_render_still_works(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "_results.json")
            source = harness.render([{"id": "a", "params": {}}], path)
            self.assertIn("FRAMEWORK = 'qiskit'", source)
            self.assertIn("ENTRY = 'build'", source)

    def test_entries_have_the_old_shape_plus_new_keys(self):
        results, _ = run_harness(self.BELL, [case("a")], args=None)
        entry = results[0]
        self.assertEqual(entry["caseId"], "a")
        self.assertTrue(entry["qasm"].startswith("OPENQASM 2.0;"))
        self.assertNotIn("measure", entry["qasm"])
        self.assertIsNone(entry["error"])
        self.assertFalse(entry["timedOut"])

    def test_qiskit_gets_the_same_qasm_as_before(self):
        # remove_final_measurements, transpile to the core basis at level 0, dumps. No round trip.
        results, _ = run_harness(self.BELL, [case("a")])
        expected = QuantumCircuit(2)
        expected.h(0)
        expected.cx(0, 1)
        self.assertEqual(results[0]["qasm"], qasm2.dumps(expected))

    def test_tricky_text_in_params_survives_the_template(self):
        tricky = "it's \"q\" \\ \u00e9 \n __CASES__ __RESULTS_PATH__ __FRAMEWORK__"
        code = "def build(s):\n    raise ValueError(s)\n"
        results, _ = run_harness(code, [case("t'q\"", {"s": tricky})])
        self.assertEqual(results[0]["caseId"], "t'q\"")
        self.assertEqual(results[0]["error"], ("ValueError: " + tricky)[:300])

    def test_script_that_fails_at_import_writes_nothing(self):
        results, proc = run_harness("raise RuntimeError('no')\n", [case("a")])
        self.assertIsNone(results)
        self.assertNotEqual(proc.returncode, 0)


class RenderTest(unittest.TestCase):
    def test_no_placeholder_is_left(self):
        source = harness.render([{"id": "a", "params": {}}], "/tmp/x.json", "cirq", "values", "angles")
        self.assertNotRegex(source.split("CASES = ")[0], r"__[A-Z_]+__")
        self.assertIn("FUNCTION = 'angles'", source)
        self.assertIn("FRAMEWORK = 'cirq'", source)

    def test_unknown_framework_or_entry_is_refused(self):
        with self.assertRaises(ValueError):
            harness.render([{"id": "a"}], "/tmp/x.json", "braket")
        with self.assertRaises(ValueError):
            harness.render([{"id": "a"}], "/tmp/x.json", "qiskit", "sideways")
        with self.assertRaises(ValueError):
            harness.render([{"id": "a"}], "/tmp/x.json", "qiskit", "build", "bad name")

    def test_oracle_and_flags_are_embedded_as_data(self):
        source = harness.render(
            [{"id": "a", "params": {}, "visible": False, "qubits": 3, "oracle": [{"gate": "x", "wires": [0]}]}],
            "/tmp/x.json",
        )
        compile(source, "_harness.py", "exec")
        self.assertIn("oracle", source)


if __name__ == "__main__":
    unittest.main()
