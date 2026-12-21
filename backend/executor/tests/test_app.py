"""HTTP-level tests for the executor app (FastAPI TestClient, real sandbox)."""

import json
import os
import subprocess
import sys
import unittest
from unittest import mock

from fastapi.testclient import TestClient

import executor
from contract import ERROR_STATUS, ExecError
from qbraid_adapter import QbraidAdapter

TOKEN = "test-token-abc123"
HDR = {"X-Executor-Token": TOKEN}
EXECUTOR_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

BELL = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\nh q[0];\ncx q[0],q[1];\n'
X0 = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[3];\nx q[0];\n'

BELL_BUILD = """
from qiskit import QuantumCircuit

def build(n=2):
    if n < 1:
        raise ValueError("n must be positive")
    qc = QuantumCircuit(n)
    qc.h(0)
    for i in range(1, n):
        qc.cx(0, i)
    qc.measure_all()
    return qc
"""


class FakeQbraid:
    """Stands in for QbraidAdapter when only routing and status mapping matter."""

    def __init__(self, error=None, result=None):
        self.error = error
        self.result = result
        self.calls = []

    def info(self):
        return {"id": "qbraid", "label": "qBraid simulators", "framework": "qbraid",
                "available": True, "reason": None,
                "devices": [{"id": "sim-1", "name": "Sim One"}]}

    def run(self, qasm, shots, device_id):
        self.calls.append((qasm, shots, device_id))
        if self.error:
            raise ExecError(*self.error)
        return self.result


class AppTestCase(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.dict(os.environ, {"EXECUTOR_TOKEN": TOKEN})
        patcher.start()
        self.addCleanup(patcher.stop)
        os.environ.pop("EXECUTOR_ALLOW_CODE", None)
        self.client = TestClient(executor.app)
        saved = executor._qbraid
        self.addCleanup(lambda: setattr(executor, "_qbraid", saved))
        executor._qbraid = None

    def post_code(self, body, headers=HDR):
        return self.client.post("/v1/run-code", json=body, headers=headers)

    def post_qasm(self, body, headers=HDR):
        return self.client.post("/v1/run-qasm", json=body, headers=headers)

    def assertError(self, resp, status, code):
        self.assertEqual(resp.status_code, status, resp.text)
        body = resp.json()
        self.assertEqual(set(body), {"error", "code"}, body)
        self.assertEqual(body["code"], code)
        self.assertIsInstance(body["error"], str)
        self.assertTrue(body["error"])


class HealthAndAuthTest(AppTestCase):
    def test_health_needs_no_token(self):
        r = self.client.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json(), {"status": "ok", "version": "2"})

    def test_health_without_token_env(self):
        os.environ.pop("EXECUTOR_TOKEN")
        self.assertEqual(self.client.get("/health").status_code, 200)

    def test_missing_token_is_401(self):
        self.assertError(self.client.get("/v1/backends"), 401, "UNAUTHORIZED")

    def test_wrong_token_is_401(self):
        r = self.client.get("/v1/backends", headers={"X-Executor-Token": "nope"})
        self.assertError(r, 401, "UNAUTHORIZED")

    def test_non_ascii_token_is_401_not_a_crash(self):
        r = self.client.get("/v1/backends", headers={"X-Executor-Token": "café".encode("latin-1")})
        self.assertError(r, 401, "UNAUTHORIZED")

    def test_unconfigured_is_503_for_every_v1_route(self):
        os.environ.pop("EXECUTOR_TOKEN")
        self.assertError(self.client.get("/v1/backends", headers=HDR), 503, "NOT_CONFIGURED")
        self.assertError(self.post_code({"code": "print(1)", "framework": "qiskit"}), 503, "NOT_CONFIGURED")
        self.assertError(self.post_qasm({"qasm": BELL, "backend": "aer"}), 503, "NOT_CONFIGURED")

    def test_empty_token_env_is_unconfigured(self):
        os.environ["EXECUTOR_TOKEN"] = ""
        self.assertError(self.client.get("/v1/backends", headers={"X-Executor-Token": ""}), 503, "NOT_CONFIGURED")

    def test_auth_comes_before_validation(self):
        r = self.client.post("/v1/run-code", json={"bad": 1})
        self.assertError(r, 401, "UNAUTHORIZED")

    def test_error_statuses_match_contract(self):
        self.assertEqual(ERROR_STATUS["UNAUTHORIZED"], 401)
        self.assertEqual(ERROR_STATUS["TIMEOUT"], 504)


class BackendsTest(AppTestCase):
    def test_lists_four_backends(self):
        r = self.client.get("/v1/backends", headers=HDR)
        self.assertEqual(r.status_code, 200)
        backends = r.json()["backends"]
        self.assertEqual([b["id"] for b in backends], ["aer", "cirq", "pennylane", "qbraid"])
        by_id = {b["id"]: b for b in backends}
        for bid in ("aer", "cirq", "pennylane"):
            self.assertTrue(by_id[bid]["available"], bid)
        # Constructed with an empty env, so no QBRAID_API_KEY: unavailable with a reason.
        self.assertFalse(by_id["qbraid"]["available"])
        self.assertTrue(by_id["qbraid"]["reason"])
        self.assertEqual(by_id["qbraid"]["devices"], [])

    def test_qbraid_devices_pass_through(self):
        executor._qbraid = FakeQbraid()
        backends = self.client.get("/v1/backends", headers=HDR).json()["backends"]
        qb = backends[-1]
        self.assertTrue(qb["available"])
        self.assertEqual(qb["devices"], [{"id": "sim-1", "name": "Sim One"}])


class RunQasmTest(AppTestCase):
    def test_x_on_wire_0_every_local_backend(self):
        for b in ("aer", "cirq", "pennylane"):
            with self.subTest(backend=b):
                r = self.post_qasm({"qasm": X0, "backend": b, "shots": 64, "seed": 5})
                self.assertEqual(r.status_code, 200, r.text)
                body = r.json()
                self.assertEqual(body["backend"], b)
                self.assertEqual(body["qubits"], 3)
                self.assertEqual(body["seed"], 5)
                self.assertAlmostEqual(body["probabilities"][1], 1.0, places=9)
                self.assertEqual(body["counts"], {"001": 64})

    def test_defaults_shots(self):
        r = self.post_qasm({"qasm": BELL, "backend": "aer"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["shots"], 1024)

    def test_invalid_qasm_422(self):
        text = BELL + "creg c[2];\nmeasure q[0] -> c[0];\n"
        self.assertError(self.post_qasm({"qasm": text, "backend": "aer"}), 422, "INVALID_QASM")
        self.assertError(self.post_qasm({"qasm": "not qasm", "backend": "cirq"}), 422, "INVALID_QASM")

    def test_too_many_qubits_422(self):
        text = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[11];\nh q[0];\n'
        self.assertError(self.post_qasm({"qasm": text, "backend": "pennylane"}), 422, "TOO_MANY_QUBITS")

    def test_validation_errors_are_400(self):
        cases = [
            {"backend": "aer"},
            {"qasm": BELL},
            {"qasm": BELL, "backend": "nope"},
            {"qasm": BELL, "backend": "aer", "shots": 0},
            {"qasm": BELL, "backend": "aer", "shots": 8193},
            {"qasm": BELL, "backend": "aer", "seed": "x"},
            {"qasm": "", "backend": "aer"},
        ]
        for body in cases:
            with self.subTest(body=body):
                self.assertError(self.post_qasm(body), 400, "INVALID_REQUEST")

    def test_not_json_is_400(self):
        r = self.client.post("/v1/run-qasm", content=b"{not json", headers={**HDR, "Content-Type": "application/json"})
        self.assertError(r, 400, "INVALID_REQUEST")

    def test_busy_429(self):
        sem = executor._local_sem
        taken = 0
        try:
            while sem.acquire(blocking=False):
                taken += 1
            self.assertError(self.post_qasm({"qasm": BELL, "backend": "aer"}), 429, "BUSY")
        finally:
            for _ in range(taken):
                sem.release()
        self.assertEqual(self.post_qasm({"qasm": BELL, "backend": "aer"}).status_code, 200)

    def test_semaphore_released_after_error(self):
        for _ in range(5):
            self.assertError(self.post_qasm({"qasm": "bad", "backend": "aer"}), 422, "INVALID_QASM")
        self.assertEqual(self.post_qasm({"qasm": BELL, "backend": "aer"}).status_code, 200)

    def test_backend_error_502(self):
        with mock.patch.object(executor, "run_qasm", side_effect=ExecError("BACKEND_ERROR", "aer failed: X")):
            self.assertError(self.post_qasm({"qasm": BELL, "backend": "aer"}), 502, "BACKEND_ERROR")

    def test_unavailable_local_backend_409(self):
        down = [{"id": "aer", "label": "Qiskit Aer", "framework": "qiskit", "available": False,
                 "reason": "qiskit_aer is not installed", "devices": []}]
        with mock.patch.object(executor, "local_backends", return_value=down):
            self.assertError(self.post_qasm({"qasm": BELL, "backend": "aer"}), 409, "BACKEND_UNAVAILABLE")


class QbraidRoutingTest(AppTestCase):
    def body(self, **extra):
        return {"qasm": BELL, "backend": "qbraid", "shots": 10, "deviceId": "sim-1", **extra}

    def test_no_key_is_409(self):
        executor._qbraid = QbraidAdapter({})
        self.assertError(self.post_qasm(self.body()), 409, "BACKEND_UNAVAILABLE")

    def test_device_id_required_400(self):
        executor._qbraid = FakeQbraid()
        body = self.body()
        del body["deviceId"]
        self.assertError(self.post_qasm(body), 400, "INVALID_REQUEST")

    def test_error_codes_map_to_statuses(self):
        table = [
            ("DEVICE_NOT_ALLOWED", 422),
            ("QUOTA_EXCEEDED", 429),
            ("TIMEOUT", 504),
            ("BACKEND_ERROR", 502),
        ]
        for code, status in table:
            with self.subTest(code=code):
                executor._qbraid = FakeQbraid(error=(code, "msg"))
                self.assertError(self.post_qasm(self.body()), status, code)

    def test_success_appends_measurement_and_returns_response(self):
        fake = FakeQbraid(result={
            "backend": "qbraid", "deviceId": "sim-1", "qubits": 2, "shots": 10, "seed": 0,
            "probabilities": None, "counts": {"00": 6, "11": 4}, "countsSource": "qbraid",
            "durationMs": 3, "versions": {},
        })
        executor._qbraid = fake
        r = self.post_qasm(self.body())
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["counts"], {"00": 6, "11": 4})
        self.assertIsNone(r.json()["probabilities"])
        qasm, shots, device = fake.calls[0]
        self.assertEqual((shots, device), (10, "sim-1"))
        self.assertIn("measure", qasm)
        self.assertIn("cx q[0],q[1];", qasm)

    def test_invalid_qasm_never_reaches_qbraid(self):
        fake = FakeQbraid()
        executor._qbraid = fake
        self.assertError(self.post_qasm(self.body(qasm="garbage")), 422, "INVALID_QASM")
        self.assertEqual(fake.calls, [])

    def test_qbraid_has_its_own_semaphore(self):
        executor._qbraid = FakeQbraid(error=("TIMEOUT", "t"))
        sem = executor._local_sem
        taken = 0
        try:
            while sem.acquire(blocking=False):
                taken += 1
            # local pool exhausted, qbraid pool free: reaches the adapter
            self.assertError(self.post_qasm(self.body()), 504, "TIMEOUT")
        finally:
            for _ in range(taken):
                sem.release()
        qsem = executor._qbraid_sem
        taken = 0
        try:
            while qsem.acquire(blocking=False):
                taken += 1
            self.assertError(self.post_qasm(self.body()), 429, "BUSY")
        finally:
            for _ in range(taken):
                qsem.release()


class RunCodeScriptTest(AppTestCase):
    def test_print_ok(self):
        r = self.post_code({"code": "print('hi')", "framework": "qiskit"})
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertTrue(body["ok"])
        self.assertEqual(body["exitCode"], 0)
        self.assertEqual(body["stdout"].strip(), "hi")
        self.assertEqual(body["stderr"], "")
        self.assertFalse(body["truncated"])
        self.assertFalse(body["timedOut"])
        self.assertIsNone(body["error"])
        self.assertEqual(body["circuits"], [])
        self.assertIsInstance(body["durationMs"], int)

    def test_failing_script_has_stderr_and_error(self):
        r = self.post_code({"code": "x = 1\nraise ValueError('boom')", "framework": "cirq", "mode": "script"})
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertFalse(body["ok"])
        self.assertNotEqual(body["exitCode"], 0)
        self.assertIn("ValueError: boom", body["stderr"])
        self.assertEqual(body["error"], {"type": "ValueError", "message": "boom", "line": 2})

    def test_syntax_error(self):
        body = self.post_code({"code": "a = = 1\n", "framework": "pennylane"}).json()
        self.assertFalse(body["ok"])
        self.assertEqual(body["error"]["type"], "SyntaxError")
        self.assertEqual(body["error"]["line"], 1)

    def test_timeout_reports_timed_out(self):
        with mock.patch.dict(os.environ, {"EXEC_CPU_SECONDS": "5", "EXEC_WALL_SECONDS": "1"}):
            body = self.post_code({"code": "import time\ntime.sleep(30)", "framework": "qiskit"}).json()
        self.assertFalse(body["ok"])
        self.assertTrue(body["timedOut"])
        self.assertIsNone(body["exitCode"])

    def test_code_disabled_403(self):
        os.environ["EXECUTOR_ALLOW_CODE"] = "0"
        self.assertError(self.post_code({"code": "print(1)", "framework": "qiskit"}), 403, "CODE_DISABLED")
        # run-qasm keeps working
        self.assertEqual(self.post_qasm({"qasm": BELL, "backend": "aer"}).status_code, 200)

    def test_code_disabled_wins_over_validation(self):
        os.environ["EXECUTOR_ALLOW_CODE"] = "0"
        self.assertError(self.post_code({"nope": 1}), 403, "CODE_DISABLED")

    def test_validation_errors_are_400(self):
        cases = [
            {},
            {"code": "print(1)"},
            {"code": "", "framework": "qiskit"},
            {"code": "print(1)", "framework": "julia"},
            {"code": "print(1)", "framework": "qiskit", "mode": "weird"},
            {"code": "x" * 100001, "framework": "qiskit"},
        ]
        for body in cases:
            with self.subTest(body=str(body)[:60]):
                self.assertError(self.post_code(body), 400, "INVALID_REQUEST")

    def test_busy_429(self):
        sem = executor._local_sem
        taken = 0
        try:
            while sem.acquire(blocking=False):
                taken += 1
            self.assertError(self.post_code({"code": "print(1)", "framework": "qiskit"}), 429, "BUSY")
        finally:
            for _ in range(taken):
                sem.release()


class RunCodeChallengeTest(AppTestCase):
    def challenge(self, code, cases, framework="qiskit"):
        return self.post_code({"code": code, "framework": framework, "mode": "challenge", "cases": cases})

    def test_results_dir_is_passed_rw_to_sandbox(self):
        seen = {}
        real = executor.run_python

        def spy(*a, **kw):
            seen["rw"] = kw.get("rw_paths")
            return real(*a, **kw)

        with mock.patch.object(executor, "run_python", spy):
            r = self.challenge(BELL_BUILD, [{"id": "a", "params": {}}])
        self.assertTrue(r.json()["circuits"][0]["qasm"], r.text)
        self.assertEqual(len(seen["rw"]), 1)
        self.assertTrue(os.path.basename(seen["rw"][0]).startswith("lqs-out-"))

    def test_bell_gives_cx_qasm(self):
        r = self.challenge(BELL_BUILD, [{"id": "visible", "params": {"n": 2}}])
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertTrue(body["ok"], body)
        self.assertEqual(len(body["circuits"]), 1)
        c = body["circuits"][0]
        self.assertEqual(c["caseId"], "visible")
        self.assertIsNone(c["error"])
        self.assertTrue(c["qasm"].startswith("OPENQASM 2.0;"))
        self.assertIn("cx", c["qasm"])
        self.assertIn("h q[0]", c["qasm"])

    def test_final_measurements_are_removed(self):
        qasm = self.challenge(BELL_BUILD, [{"id": "a", "params": {}}]).json()["circuits"][0]["qasm"]
        self.assertNotIn("measure", qasm)
        self.assertNotIn("creg", qasm)

    def test_qasm_runs_on_a_backend(self):
        qasm = self.challenge(BELL_BUILD, [{"id": "a", "params": {"n": 3}}]).json()["circuits"][0]["qasm"]
        r = self.post_qasm({"qasm": qasm, "backend": "aer", "shots": 100, "seed": 1})
        self.assertEqual(r.status_code, 200, r.text)
        p = r.json()["probabilities"]
        self.assertAlmostEqual(p[0], 0.5, places=6)
        self.assertAlmostEqual(p[7], 0.5, places=6)

    def test_params_reach_build(self):
        body = self.challenge(BELL_BUILD, [
            {"id": "two", "params": {"n": 2}},
            {"id": "four", "params": {"n": 4}},
        ]).json()
        self.assertEqual([c["caseId"] for c in body["circuits"]], ["two", "four"])
        self.assertIn("qreg q[2]", body["circuits"][0]["qasm"])
        self.assertIn("qreg q[4]", body["circuits"][1]["qasm"])

    def test_raising_build_gives_that_cases_error(self):
        body = self.challenge(BELL_BUILD, [
            {"id": "good", "params": {"n": 2}},
            {"id": "bad", "params": {"n": 0}},
        ]).json()
        good, bad = body["circuits"]
        self.assertIsNotNone(good["qasm"])
        self.assertIsNone(good["error"])
        self.assertIsNone(bad["qasm"])
        self.assertIn("ValueError", bad["error"])
        self.assertIn("n must be positive", bad["error"])

    def test_wrong_params_give_case_error(self):
        body = self.challenge(BELL_BUILD, [{"id": "x", "params": {"nope": 1}}]).json()
        self.assertIn("TypeError", body["circuits"][0]["error"])

    def test_build_must_return_circuit(self):
        body = self.challenge("def build():\n    return 42\n", [{"id": "x", "params": {}}]).json()
        c = body["circuits"][0]
        self.assertIsNone(c["qasm"])
        self.assertIn("QuantumCircuit", c["error"])

    def test_missing_build(self):
        body = self.challenge("x = 1\n", [{"id": "x", "params": {}}]).json()
        c = body["circuits"][0]
        self.assertIsNone(c["qasm"])
        self.assertIn("build", c["error"])

    def test_script_failing_at_import(self):
        body = self.challenge("raise RuntimeError('no')\n", [{"id": "a", "params": {}}, {"id": "b", "params": {}}]).json()
        self.assertFalse(body["ok"])
        self.assertEqual(body["error"]["type"], "RuntimeError")
        self.assertEqual(body["error"]["line"], 1)
        self.assertEqual([c["caseId"] for c in body["circuits"]], ["a", "b"])
        for c in body["circuits"]:
            self.assertIsNone(c["qasm"])
            self.assertTrue(c["error"])

    def test_learner_stdout_is_kept(self):
        code = "print('hello from learner')\n" + BELL_BUILD
        body = self.challenge(code, [{"id": "a", "params": {}}]).json()
        self.assertIn("hello from learner", body["stdout"])

    def test_cases_with_quotes_and_unicode_are_embedded_safely(self):
        code = "def build(s):\n    raise ValueError(s)\n"
        tricky = "it's \"quoted\" \\ é \n done"
        body = self.challenge(code, [{"id": "t'q\"", "params": {"s": tricky}}]).json()
        c = body["circuits"][0]
        self.assertEqual(c["caseId"], "t'q\"")
        self.assertIn("quoted", c["error"])

    def test_cirq_and_pennylane_are_accepted(self):
        learners = {
            "cirq": "import cirq\ndef build():\n    q = cirq.LineQubit.range(2)\n    return cirq.Circuit([cirq.H(q[0]), cirq.CNOT(q[0], q[1])])\n",
            "pennylane": "import pennylane as qml\ndef build():\n    return qml.tape.QuantumScript([qml.Hadamard(0), qml.CNOT([0, 1])])\n",
        }
        for fw, code in learners.items():
            with self.subTest(fw=fw):
                body = self.challenge(code, [{"id": "a", "params": {}, "visible": True, "qubits": 2}], framework=fw).json()
                self.assertTrue(body["ok"], body)
                c = body["circuits"][0]
                self.assertIsNone(c["error"], c)
                self.assertIn("cx q[0],q[1]", c["qasm"])

    def test_response_carries_installed_versions(self):
        body = self.challenge(BELL_BUILD, [{"id": "a", "params": {}}]).json()
        for name in ("qiskit", "qiskit-aer", "cirq-core", "pennylane", "numpy"):
            self.assertRegex(body["versions"][name], r"^\d+\.\d+")

    def test_two_visible_cases_are_400(self):
        cases = [{"id": "a", "params": {}, "visible": True}, {"id": "b", "params": {}, "visible": True}]
        self.assertError(self.challenge(BELL_BUILD, cases), 400, "INVALID_REQUEST")

    def test_bad_function_name_and_entry_are_400(self):
        base = {"code": BELL_BUILD, "framework": "qiskit", "mode": "challenge",
                "cases": [{"id": "a", "params": {}, "visible": True}]}
        self.assertError(self.post_code({**base, "function": "not a name"}), 400, "INVALID_REQUEST")
        self.assertError(self.post_code({**base, "entry": "sideways"}), 400, "INVALID_REQUEST")

    def test_oracle_and_qubits_reach_build(self):
        code = (
            "from qiskit import QuantumCircuit\n"
            "def build(n, oracle):\n"
            "    qc = QuantumCircuit(n + 1)\n"
            "    qc.h(range(n))\n"
            "    qc.compose(oracle, inplace=True)\n"
            "    return qc\n"
        )
        cases = [
            {"id": "v", "params": {"n": 2}, "visible": True, "qubits": 3, "oracle": [{"gate": "cx", "wires": [0, 2]}]},
            {"id": "h1", "params": {"n": 2}, "qubits": 3, "oracle": [{"gate": "cx", "wires": [1, 2]}]},
        ]
        body = self.challenge(code, cases).json()
        v, h1 = body["circuits"]
        self.assertIn("cx q[0],q[2]", v["qasm"])
        self.assertIn("cx q[1],q[2]", h1["qasm"])

    def test_invalid_oracle_gate_is_400(self):
        case = {"id": "a", "params": {}, "visible": True, "oracle": [{"gate": "ccx", "wires": [0, 1]}]}
        self.assertError(self.challenge(BELL_BUILD, [case]), 400, "INVALID_REQUEST")

    def test_values_entry(self):
        code = "def angles(n, edges):\n    return [0.25 * n, len(edges)]\n"
        cases = [
            {"id": "v", "params": {"n": 4, "edges": [[0, 1], [1, 2]]}, "visible": True},
            {"id": "h", "params": {"n": 2, "edges": [[0, 1]]}},
        ]
        body = self.post_code({"code": code, "framework": "qiskit", "mode": "challenge", "cases": cases,
                               "entry": "values", "function": "angles"}).json()
        v, h = body["circuits"]
        self.assertEqual(v["values"], [1.0, 2.0])
        self.assertEqual(h["values"], [0.5, 1.0])
        self.assertIsNone(v["qasm"])
        self.assertIsNone(h["error"])

    def test_values_that_are_not_numbers_give_an_error(self):
        code = "def angles(n):\n    return 'ab'\n"
        body = self.post_code({"code": code, "framework": "qiskit", "mode": "challenge", "entry": "values",
                               "function": "angles", "cases": [{"id": "v", "params": {"n": 1}, "visible": True}]}).json()
        c = body["circuits"][0]
        self.assertIsNone(c["values"])
        self.assertIn("TypeError", c["error"])


class HiddenCasesTest(AppTestCase):
    """Hidden cases run in their own process; nothing from them reaches the visible output."""

    CASES = [
        {"id": "visible", "params": {"secret": 111}, "visible": True},
        {"id": "hidden-1", "params": {"secret": 424242}},
        {"id": "hidden-2", "params": {"secret": 737373}},
    ]

    def challenge(self, code, cases=None, **extra):
        body = {"code": code, "framework": "qiskit", "mode": "challenge", "cases": cases or self.CASES, **extra}
        r = self.post_code(body)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_printing_cases_shows_only_the_visible_case(self):
        code = (
            "import __main__, sys\n"
            "print('CASES', __main__.CASES)\n"
            "print('CASES-ERR', __main__.CASES, file=sys.stderr)\n"
            "def build(secret):\n"
            "    print('params', secret)\n"
            "    raise ValueError('secret is %d' % secret)\n"
        )
        body = self.challenge(code)
        blob = body["stdout"] + body["stderr"]
        self.assertIn("111", blob)
        self.assertIn("'visible'", blob)
        for word in ("424242", "737373", "hidden-1", "hidden-2"):
            self.assertNotIn(word, blob)
        visible, h1, h2 = body["circuits"]
        self.assertEqual(visible["error"], "ValueError: secret is 111")
        self.assertEqual(h1["error"], "ValueError")
        self.assertEqual(h2["error"], "ValueError")
        self.assertNotIn("424242", json.dumps(body))
        self.assertNotIn("737373", json.dumps(body))

    def test_hidden_failure_leaves_the_visible_result_alone(self):
        code = (
            "from qiskit import QuantumCircuit\n"
            "def build(secret):\n"
            "    if secret > 1000:\n"
            "        raise RuntimeError('boom %d' % secret)\n"
            "    return QuantumCircuit(1)\n"
        )
        body = self.challenge(code)
        self.assertTrue(body["ok"])
        self.assertIsNone(body["error"])
        visible, h1, h2 = body["circuits"]
        self.assertIsNotNone(visible["qasm"])
        self.assertEqual((h1["qasm"], h1["error"]), (None, "RuntimeError"))
        self.assertEqual((h2["qasm"], h2["error"]), (None, "RuntimeError"))

    def test_circuits_come_back_in_request_order(self):
        cases = [
            {"id": "h-a", "params": {"secret": 1}},
            {"id": "v", "params": {"secret": 2}, "visible": True},
            {"id": "h-b", "params": {"secret": 3}},
        ]
        code = "from qiskit import QuantumCircuit\ndef build(secret):\n    return QuantumCircuit(secret)\n"
        body = self.challenge(code, cases)
        self.assertEqual([c["caseId"] for c in body["circuits"]], ["h-a", "v", "h-b"])
        self.assertEqual([c["qasm"].count("qreg q[") for c in body["circuits"]], [1, 1, 1])
        self.assertIn("qreg q[1]", body["circuits"][0]["qasm"])
        self.assertIn("qreg q[2]", body["circuits"][1]["qasm"])
        self.assertIn("qreg q[3]", body["circuits"][2]["qasm"])

    def test_hidden_and_visible_are_separate_processes(self):
        seen = []
        real = executor.run_python

        def spy(*a, **kw):
            seen.append(kw.get("rw_paths"))
            return real(*a, **kw)

        code = "from qiskit import QuantumCircuit\ndef build(secret):\n    return QuantumCircuit(1)\n"
        with mock.patch.object(executor, "run_python", spy):
            self.challenge(code)
        self.assertEqual(len(seen), 2)
        self.assertNotEqual(seen[0], seen[1])

    def test_only_visible_case_means_one_process(self):
        seen = []
        real = executor.run_python

        def spy(*a, **kw):
            seen.append(1)
            return real(*a, **kw)

        code = "from qiskit import QuantumCircuit\ndef build(secret):\n    return QuantumCircuit(1)\n"
        with mock.patch.object(executor, "run_python", spy):
            self.challenge(code, self.CASES[:1])
        self.assertEqual(len(seen), 1)

    def test_hidden_process_output_is_dropped(self):
        code = (
            "import sys\n"
            "def build(secret):\n"
            "    if secret != 111:\n"
            "        print('HIDDEN-STDOUT', secret)\n"
            "        print('HIDDEN-STDERR', secret, file=sys.stderr)\n"
            "    from qiskit import QuantumCircuit\n"
            "    return QuantumCircuit(1)\n"
        )
        body = self.challenge(code)
        self.assertNotIn("HIDDEN", body["stdout"] + body["stderr"])

    def test_hidden_timeout_is_reported_as_timeout_only(self):
        code = (
            "from qiskit import QuantumCircuit\n"
            "def build(secret):\n"
            "    if secret != 111:\n"
            "        while True:\n"
            "            pass\n"
            "    return QuantumCircuit(1)\n"
        )
        with mock.patch.object(executor.harness, "CASE_SECONDS", 1):
            body = self.challenge(code)
        self.assertTrue(body["ok"], body)
        self.assertFalse(body["timedOut"])
        visible, h1, h2 = body["circuits"]
        self.assertIsNotNone(visible["qasm"])
        for c in (h1, h2):
            self.assertEqual(c["error"], "timeout")
            self.assertTrue(c["timedOut"])
            self.assertIsNone(c["qasm"])

    def test_hidden_process_that_dies_reports_a_class_name_or_timeout(self):
        code = (
            "import os\n"
            "from qiskit import QuantumCircuit\n"
            "def build(secret):\n"
            "    if secret != 111:\n"
            "        os._exit(9)\n"
            "    return QuantumCircuit(1)\n"
        )
        body = self.challenge(code)
        _, h1, h2 = body["circuits"]
        for c in (h1, h2):
            self.assertRegex(c["error"], r"^[A-Za-z_][A-Za-z0-9_]*$")

    def test_hidden_process_failing_at_import_gives_the_class_name(self):
        code = (
            "import __main__\n"
            "if len(__main__.CASES) > 1 or __main__.CASES[0]['id'] != 'visible':\n"
            "    raise KeyError('424242')\n"
            "from qiskit import QuantumCircuit\n"
            "def build(secret):\n    return QuantumCircuit(1)\n"
        )
        body = self.challenge(code)
        self.assertTrue(body["ok"], body)
        self.assertIsNotNone(body["circuits"][0]["qasm"])
        self.assertEqual([c["error"] for c in body["circuits"][1:]], ["KeyError", "KeyError"])
        self.assertNotIn("424242", json.dumps(body))

    def test_values_entry_hides_hidden_errors_too(self):
        code = "def angles(secret):\n    if secret != 111:\n        raise ArithmeticError(secret)\n    return [1.0]\n"
        body = self.challenge(code, entry="values", function="angles")
        visible, h1, h2 = body["circuits"]
        self.assertEqual(visible["values"], [1.0])
        self.assertEqual(h1["error"], "ArithmeticError")
        self.assertNotIn("424242", json.dumps(body))


    def test_cases_required_and_bounded(self):
        base = {"code": BELL_BUILD, "framework": "qiskit", "mode": "challenge"}
        self.assertError(self.post_code(base), 400, "INVALID_REQUEST")
        self.assertError(self.post_code({**base, "cases": []}), 400, "INVALID_REQUEST")
        many = [{"id": f"c{i}", "params": {}} for i in range(11)]
        self.assertError(self.post_code({**base, "cases": many}), 400, "INVALID_REQUEST")
        dup = [{"id": "a", "params": {}}, {"id": "a", "params": {}}]
        self.assertError(self.post_code({**base, "cases": dup}), 400, "INVALID_REQUEST")


class CollectResultsTest(unittest.TestCase):
    """The results file is untrusted: the server validates it and never crashes on it."""

    RUN_OK = {"timed_out": False, "exit_code": 0, "error": None}
    CASES = [{"id": "a", "params": {}}, {"id": "b", "params": {}}]

    def collect(self, content, run=None):
        import tempfile

        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "_results.json")
            if content is not None:
                with open(path, "w") as f:
                    f.write(content)
            return executor._collect_results(path, self.CASES, run or self.RUN_OK)

    def test_valid_results(self):
        data = json.dumps([{"caseId": "a", "qasm": "Q", "error": None},
                           {"caseId": "b", "qasm": None, "error": "ValueError: x"}])
        a, b = self.collect(data)
        self.assertEqual((a["qasm"], a["error"]), ("Q", None))
        self.assertEqual((b["qasm"], b["error"]), (None, "ValueError: x"))

    def test_missing_file_gives_reason_per_case(self):
        out = self.collect(None, run={"timed_out": True, "exit_code": None, "error": None})
        self.assertEqual([c["caseId"] for c in out], ["a", "b"])
        for c in out:
            self.assertIsNone(c["qasm"])
            self.assertIn("timed out", c["error"])

    def test_garbage_shapes(self):
        for content in ["not json", "{}", "[1, 2]", "null", '[{"caseId": 5}]',
                        '[{"caseId": "a", "qasm": 7, "error": {"x": 1}}]']:
            with self.subTest(content=content):
                out = self.collect(content)
                self.assertEqual(len(out), 2)
                for c in out:
                    self.assertIsNone(c["qasm"])
                    self.assertIsInstance(c["error"], str)

    def test_unknown_case_ids_are_ignored_and_oversize_qasm_dropped(self):
        big = "x" * 200001
        data = json.dumps([{"caseId": "zzz", "qasm": "Q", "error": None},
                           {"caseId": "a", "qasm": big, "error": None}])
        a, b = self.collect(data)
        self.assertIsNone(a["qasm"])
        self.assertTrue(a["error"])
        self.assertIsNone(b["qasm"])

    def test_file_over_one_mb_is_ignored(self):
        out = self.collect(" " * (1024 * 1024 + 10))
        self.assertTrue(all(c["qasm"] is None and c["error"] for c in out))

    def test_symlink_and_directory_are_refused(self):
        import tempfile

        with tempfile.TemporaryDirectory() as d:
            target = os.path.join(d, "real.json")
            with open(target, "w") as f:
                f.write(json.dumps([{"caseId": "a", "qasm": "Q", "error": None}]))
            link = os.path.join(d, "_results.json")
            os.symlink(target, link)
            out = executor._collect_results(link, self.CASES, self.RUN_OK)
            self.assertIsNone(out[0]["qasm"])
            out = executor._collect_results(d, self.CASES, self.RUN_OK)
            self.assertIsNone(out[0]["qasm"])

    def test_values_are_cleaned(self):
        data = json.dumps([{"caseId": "a", "values": [1, 2.5], "error": None},
                           {"caseId": "b", "values": [1, "x"], "error": None}])
        a, b = self.collect(data)
        self.assertEqual(a["values"], [1.0, 2.5])
        self.assertIsNone(b["values"])
        self.assertTrue(b["error"])

    def test_bad_value_lists_are_dropped(self):
        for values in ([], list(range(17)), [True], [None], [[1]], "12", 5, {"a": 1}):
            with self.subTest(values=values):
                out = self.collect(json.dumps([{"caseId": "a", "values": values, "error": None}]))
                self.assertIsNone(out[0]["values"])
                self.assertTrue(out[0]["error"])

    def test_timed_out_flag_wins_over_a_result(self):
        out = self.collect(json.dumps([{"caseId": "a", "qasm": "Q", "error": None, "timedOut": True}]))
        self.assertEqual((out[0]["qasm"], out[0]["error"], out[0]["timedOut"]), (None, "timeout", True))

    def test_hidden_errors_are_reduced_to_class_names(self):
        data = json.dumps([{"caseId": "a", "qasm": None, "error": "ValueError: secret 5"},
                           {"caseId": "b", "qasm": None, "error": "KeyError"}])
        a, b = self.collect_hidden(data)
        self.assertEqual(a["error"], "Exception")
        self.assertEqual(b["error"], "KeyError")

    def collect_hidden(self, content, run=None):
        import tempfile

        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "_results.json")
            if content is not None:
                with open(path, "w") as f:
                    f.write(content)
            return executor._collect_results(path, self.CASES, run or self.RUN_OK, hidden=True)

    def test_hidden_missing_results_use_timeout_or_class_name(self):
        out = self.collect_hidden(None, run={"timed_out": True, "exit_code": None, "error": None})
        self.assertEqual([c["error"] for c in out], ["timeout", "timeout"])
        self.assertTrue(all(c["timedOut"] for c in out))
        run = {"timed_out": False, "exit_code": 1, "error": {"type": "KeyError", "message": "424242", "line": 3}}
        out = self.collect_hidden(None, run=run)
        self.assertEqual([c["error"] for c in out], ["KeyError", "KeyError"])
        out = self.collect_hidden(None, run={"timed_out": False, "exit_code": 152, "error": None})
        self.assertEqual([c["error"] for c in out], ["timeout", "timeout"])
        out = self.collect_hidden(None, run={"timed_out": False, "exit_code": 1, "error": None})
        self.assertEqual([c["error"] for c in out], ["Exception", "Exception"])

    def test_a_forged_error_type_cannot_carry_text_to_node(self):
        run = {"timed_out": False, "exit_code": 1, "error": {"type": "bad type: secret 5", "message": "", "line": None}}
        out = self.collect_hidden(None, run=run)
        self.assertEqual([c["error"] for c in out], ["Exception", "Exception"])


class SecretIsolationTest(AppTestCase):
    """The learner must not see EXECUTOR_TOKEN or QBRAID_API_KEY.

    A real child process holds the secrets in its initial environment (that is what
    /proc/<pid>/environ exposes), imports executor so prctl runs, and serves one
    run-code request through TestClient.
    """

    LEARNER = r'''
import os, json
out = {"env_keys": sorted(os.environ), "environ_dump": dict(os.environ)}
ppid = os.getppid()
try:
    with open("/proc/%d/environ" % ppid, "rb") as f:
        out["proc"] = "READ:" + f.read().decode("utf-8", "replace")
except OSError as e:
    out["proc"] = "BLOCKED:" + type(e).__name__
print("RESULT=" + json.dumps(out))
'''

    def test_learner_cannot_read_secrets(self):
        child = (
            "import json, sys\n"
            "from fastapi.testclient import TestClient\n"
            "import executor\n"
            "c = TestClient(executor.app)\n"
            "r = c.post('/v1/run-code', headers={'X-Executor-Token': 'tok-secret-xyz'},\n"
            "           json={'code': json.loads(sys.argv[1]), 'framework': 'qiskit'})\n"
            "print(json.dumps(r.json()))\n"
        )
        env = {
            "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
            "EXECUTOR_TOKEN": "tok-secret-xyz",
            "QBRAID_API_KEY": "qb-secret-key-999",
            "PYTHONDONTWRITEBYTECODE": "1",
            "PYTHONPATH": EXECUTOR_DIR,
        }
        proc = subprocess.run(
            [sys.executable, "-c", child, json.dumps(self.LEARNER)],
            env=env, cwd=EXECUTOR_DIR, capture_output=True, text=True, timeout=90,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr[-2000:])
        resp = json.loads(proc.stdout.strip().splitlines()[-1])
        self.assertTrue(resp["ok"], resp)
        line = [ln for ln in resp["stdout"].splitlines() if ln.startswith("RESULT=")][0]
        seen = json.loads(line[len("RESULT="):])
        self.assertNotIn("EXECUTOR_TOKEN", seen["env_keys"])
        self.assertNotIn("QBRAID_API_KEY", seen["env_keys"])
        self.assertTrue(seen["proc"].startswith("BLOCKED:"), seen["proc"][:80])
        blob = resp["stdout"] + resp["stderr"]
        self.assertNotIn("tok-secret-xyz", blob)
        self.assertNotIn("qb-secret-key-999", blob)

    def test_env_inside_in_process_run_has_no_secrets(self):
        os.environ["QBRAID_API_KEY"] = "qb-secret-key-999"
        try:
            code = "import os\nprint(sorted(os.environ))\nprint(os.environ.get('EXECUTOR_TOKEN'))"
            body = self.post_code({"code": code, "framework": "qiskit"}).json()
        finally:
            os.environ.pop("QBRAID_API_KEY", None)
        self.assertNotIn("EXECUTOR_TOKEN'", body["stdout"].split("\n")[0])
        self.assertNotIn("QBRAID_API_KEY", body["stdout"])
        self.assertNotIn(TOKEN, body["stdout"])
        self.assertTrue(body["stdout"].rstrip().endswith("None"))


if __name__ == "__main__":
    unittest.main()
