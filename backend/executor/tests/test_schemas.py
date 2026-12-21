"""Schema tests for the executor internal API (run-2 compatibility and run-04 additions)."""

import math
import unittest

from pydantic import ValidationError

from contract import CORE_BASIS, ENTRIES, LIMITS, MAX_VALUES
from schemas import CaseSpec, CircuitOut, OpSpec, RunCodeRequest, RunCodeResponse


class ContractConstants(unittest.TestCase):
    def test_constants(self):
        self.assertEqual(tuple(ENTRIES), ("build", "values"))
        self.assertEqual(MAX_VALUES, 16)
        self.assertEqual(LIMITS["maxOracleOps"], 200)
        self.assertEqual(LIMITS["maxCases"], 10)


class OldRequestsStillValid(unittest.TestCase):
    def test_run2_script_request(self):
        r = RunCodeRequest(code="print(1)", framework="qiskit")
        self.assertEqual(r.mode, "script")
        self.assertEqual(r.entry, "build")
        self.assertEqual(r.function, "build")

    def test_run2_challenge_request(self):
        r = RunCodeRequest.model_validate(
            {
                "code": "def build(n=2): ...",
                "framework": "qiskit",
                "mode": "challenge",
                "cases": [{"id": "c1", "params": {"n": 2}}],
            }
        )
        c = r.cases[0]
        self.assertFalse(c.visible)
        self.assertIsNone(c.qubits)
        self.assertIsNone(c.oracle)

    def test_old_circuit_out_and_response(self):
        out = CircuitOut(caseId="c1", qasm="OPENQASM 2.0;")
        self.assertIsNone(out.values)
        self.assertFalse(out.timedOut)
        resp = RunCodeResponse(
            ok=True, stdout="", stderr="", truncated=False, timedOut=False, durationMs=3
        )
        self.assertEqual(resp.versions, {})


class RunCodeRequestRules(unittest.TestCase):
    def test_entry_and_function(self):
        r = RunCodeRequest(code="x", framework="cirq", entry="values", function="energy_1")
        self.assertEqual(r.entry, "values")
        self.assertEqual(r.function, "energy_1")

    def test_bad_entry(self):
        with self.assertRaises(ValidationError):
            RunCodeRequest(code="x", framework="cirq", entry="other")

    def test_bad_function_names(self):
        for name in ("", "1abc", "a-b", "a b", "a.b", "x" * 33, "__import__('os')", "é"):
            with self.assertRaises(ValidationError, msg=name):
                RunCodeRequest(code="x", framework="qiskit", function=name)

    def test_function_name_max_length_ok(self):
        RunCodeRequest(code="x", framework="qiskit", function="a" * 32)


class OpSpecRules(unittest.TestCase):
    def test_every_core_gate_accepted(self):
        for g in CORE_BASIS:
            OpSpec(gate=g, wires=[0])

    def test_valid_two_wire_with_params(self):
        op = OpSpec(gate="cx", wires=[0, 9], params=[0.5])
        self.assertEqual(op.wires, [0, 9])

    def test_params_default_empty(self):
        self.assertEqual(OpSpec(gate="h", wires=[1]).params, [])

    def test_bad_gate(self):
        for g in ("ccx", "H", "", "measure"):
            with self.assertRaises(ValidationError, msg=g):
                OpSpec(gate=g, wires=[0])

    def test_bad_wires(self):
        for w in ([], [0, 1, 2], [-1], [10], [0, 10]):
            with self.assertRaises(ValidationError, msg=str(w)):
                OpSpec(gate="cx", wires=w)

    def test_bad_params(self):
        for p in ([0.0, 1.0], [float("nan")], [float("inf")]):
            with self.assertRaises(ValidationError, msg=str(p)):
                OpSpec(gate="rx", wires=[0], params=p)


class CaseSpecRules(unittest.TestCase):
    def test_oracle_and_qubits(self):
        c = CaseSpec(id="a", qubits=3, visible=True, oracle=[{"gate": "x", "wires": [2]}])
        self.assertEqual(c.oracle[0].gate, "x")

    def test_qubits_bounds(self):
        for q in (0, 11):
            with self.assertRaises(ValidationError):
                CaseSpec(id="a", qubits=q)

    def test_oracle_bad_gate(self):
        with self.assertRaises(ValidationError):
            CaseSpec(id="a", oracle=[{"gate": "nope", "wires": [0]}])

    def test_oracle_max_ops(self):
        ops = [{"gate": "h", "wires": [0]}] * LIMITS["maxOracleOps"]
        CaseSpec(id="a", oracle=ops)
        with self.assertRaises(ValidationError):
            CaseSpec(id="a", oracle=ops + ops[:1])


class ValuesRules(unittest.TestCase):
    def test_values_ok(self):
        out = CircuitOut(caseId="c", values=[0.5, -1, 2.25], timedOut=True)
        self.assertEqual(out.values, [0.5, -1.0, 2.25])
        self.assertTrue(out.timedOut)

    def test_values_count_bounds(self):
        CircuitOut(caseId="c", values=[0.0] * 16)
        for v in ([], [0.0] * 17):
            with self.assertRaises(ValidationError):
                CircuitOut(caseId="c", values=v)

    def test_values_reject_non_finite(self):
        for bad in (math.nan, math.inf, -math.inf):
            with self.assertRaises(ValidationError):
                CircuitOut(caseId="c", values=[1.0, bad])

    def test_response_versions(self):
        resp = RunCodeResponse(
            ok=True, stdout="", stderr="", truncated=False, timedOut=False, durationMs=1,
            versions={"qiskit": "1.0", "numpy": "2.0"},
        )
        self.assertEqual(resp.versions["qiskit"], "1.0")


if __name__ == "__main__":
    unittest.main()
