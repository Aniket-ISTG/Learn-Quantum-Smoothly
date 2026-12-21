import unittest
from types import SimpleNamespace as NS

from contract import ExecError
from qbraid_adapter import QbraidAdapter

KEY = "sk-secret-key-123"


class JobStateError(Exception):
    pass


class FakeJob:
    def __init__(self, counts, timeout=False, raise_exc=None):
        self._counts, self._timeout, self._raise = counts, timeout, raise_exc
        self.cancelled = False
        self.wait_args = None

    def wait_for_final_state(self, timeout=None, poll_interval=5):
        self.wait_args = (timeout, poll_interval)
        if self._timeout:
            raise JobStateError("timeout")

    def cancel(self):
        self.cancelled = True

    def result(self):
        return NS(data=NS(get_counts=lambda: self._counts))


class FakeClient:
    def __init__(self, cost):
        self.cost = cost

    def estimate_cost(self, device_id, shots=None):
        return self.cost


class FakeDevice:
    def __init__(self, id, kind="SIMULATOR", pricing="free", cost=0, job=None, run_exc=None):
        self.id, self.name, self.deviceType = id, id + "-name", kind
        if pricing == "free":
            self.pricing = NS(perTask=0, perShot=0, perMinute=0)
        else:
            self.pricing = pricing
        self.client = FakeClient(cost)
        self.job = job or FakeJob({"01": 5, "00": 5})
        self.run_exc = run_exc
        self.runs = 0

    def run(self, qasm, shots=None):
        self.runs += 1
        if self.run_exc:
            raise self.run_exc
        return self.job


class FakeProvider:
    def __init__(self, devices):
        self.devices = devices
        self.calls = 0

    def get_devices(self):
        self.calls += 1
        return self.devices


def adapter(devices, env=None, **kw):
    env = {"QBRAID_API_KEY": KEY} if env is None else env
    prov = FakeProvider(devices)
    return QbraidAdapter(env, provider_factory=lambda key: prov, **kw), prov


class TestInfo(unittest.TestCase):
    def test_no_key_unavailable(self):
        a, _ = adapter([FakeDevice("a")], env={})
        info = a.info()
        self.assertFalse(info["available"])
        self.assertTrue(info["reason"])
        self.assertEqual(info["id"], "qbraid")
        self.assertEqual(info["devices"], [])

    def test_lists_only_free_simulators(self):
        devs = [
            FakeDevice("free"),
            FakeDevice("qpu", kind="QPU"),
            FakeDevice("paid", pricing=NS(perTask=0, perShot=0.01, perMinute=0)),
            FakeDevice("paid2", pricing=NS(perTask=0.5, perShot=0, perMinute=0)),
            FakeDevice("paid3", pricing=NS(perTask=0, perShot=0, perMinute=3)),
            FakeDevice("nopricing", pricing=None),
        ]
        a, _ = adapter(devs)
        info = a.info()
        self.assertTrue(info["available"])
        self.assertIsNone(info["reason"])
        self.assertEqual(info["devices"], [{"id": "free", "name": "free-name"}])

    def test_no_free_devices_unavailable(self):
        a, _ = adapter([FakeDevice("x", pricing=None)])
        info = a.info()
        self.assertFalse(info["available"])
        self.assertTrue(info["reason"])

    def test_list_is_cached(self):
        a, prov = adapter([FakeDevice("a")])
        a.info()
        a.info()
        self.assertEqual(prov.calls, 1)

    def test_sdk_error_in_info_hides_key(self):
        class Bad:
            def get_devices(self):
                raise RuntimeError("auth failed for " + KEY)
        a = QbraidAdapter({"QBRAID_API_KEY": KEY}, provider_factory=lambda k: Bad())
        info = a.info()
        self.assertFalse(info["available"])
        self.assertNotIn(KEY, str(info))


class TestRun(unittest.TestCase):
    def test_ok(self):
        d = FakeDevice("a")
        a, _ = adapter([d])
        r = a.run("qasm", 10, "a")
        self.assertEqual(r["backend"], "qbraid")
        self.assertEqual(r["deviceId"], "a")
        self.assertEqual(r["qubits"], 2)
        self.assertEqual(r["shots"], 10)
        self.assertIsNone(r["probabilities"])
        self.assertEqual(r["counts"], {"01": 5, "00": 5})
        self.assertEqual(r["countsSource"], "qbraid")
        self.assertEqual(d.job.wait_args, (60, 2))

    def test_no_key(self):
        a, _ = adapter([FakeDevice("a")], env={})
        with self.assertRaises(ExecError) as c:
            a.run("q", 1, "a")
        self.assertEqual(c.exception.code, "BACKEND_UNAVAILABLE")

    def test_unknown_device(self):
        a, _ = adapter([FakeDevice("a")])
        with self.assertRaises(ExecError) as c:
            a.run("q", 1, "nope")
        self.assertEqual(c.exception.code, "DEVICE_NOT_ALLOWED")

    def test_paid_or_qpu_device_refused(self):
        d = FakeDevice("qpu", kind="QPU")
        a, _ = adapter([d])
        with self.assertRaises(ExecError) as c:
            a.run("q", 1, "qpu")
        self.assertEqual(c.exception.code, "DEVICE_NOT_ALLOWED")
        self.assertEqual(d.runs, 0)

    def test_pricing_none_refused(self):
        d = FakeDevice("a", pricing=None)
        a, _ = adapter([d])
        with self.assertRaises(ExecError) as c:
            a.run("q", 1, "a")
        self.assertEqual(c.exception.code, "DEVICE_NOT_ALLOWED")
        self.assertEqual(d.runs, 0)

    def test_estimate_positive(self):
        d = FakeDevice("a", cost=0.25)
        a, _ = adapter([d])
        with self.assertRaises(ExecError) as c:
            a.run("q", 1, "a")
        self.assertEqual(c.exception.code, "DEVICE_NOT_ALLOWED")
        self.assertEqual(d.runs, 0)

    def test_estimate_unreadable_refused(self):
        d = FakeDevice("a", cost=object())
        a, _ = adapter([d])
        with self.assertRaises(ExecError) as c:
            a.run("q", 1, "a")
        self.assertEqual(c.exception.code, "DEVICE_NOT_ALLOWED")
        self.assertEqual(d.runs, 0)

    def test_daily_cap(self):
        d = FakeDevice("a")
        a, _ = adapter([d], env={"QBRAID_API_KEY": KEY, "QBRAID_DAILY_JOB_CAP": "2"})
        a.run("q", 1, "a")
        a.run("q", 1, "a")
        with self.assertRaises(ExecError) as c:
            a.run("q", 1, "a")
        self.assertEqual(c.exception.code, "QUOTA_EXCEEDED")
        self.assertEqual(d.runs, 2)

    def test_daily_cap_resets_next_utc_day(self):
        now = [1000.0]
        d = FakeDevice("a")
        a, _ = adapter([d], env={"QBRAID_API_KEY": KEY, "QBRAID_DAILY_JOB_CAP": "1"},
                       clock=lambda: now[0])
        a.run("q", 1, "a")
        with self.assertRaises(ExecError):
            a.run("q", 1, "a")
        now[0] += 86400
        a.run("q", 1, "a")

    def test_two_threads_at_cap_minus_one_run_once(self):
        import threading
        import time as _t

        class SlowDevice(FakeDevice):
            def run(self, qasm, shots=None):
                _t.sleep(0.05)  # widen the check-then-increment window
                return super().run(qasm, shots)

        d = SlowDevice("a")
        a, _ = adapter([d], env={"QBRAID_API_KEY": KEY, "QBRAID_DAILY_JOB_CAP": "2"})
        a.run("q", 1, "a")  # used = 1 = cap - 1
        results = []

        def go():
            try:
                a.run("q", 1, "a")
                results.append("ok")
            except ExecError as e:
                results.append(e.code)

        threads = [threading.Thread(target=go) for _ in range(2)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(sorted(results), ["QUOTA_EXCEEDED", "ok"])
        self.assertEqual(d.runs, 2)

    def test_slot_released_when_submission_raises(self):
        d = FakeDevice("a", run_exc=RuntimeError("boom"))
        a, _ = adapter([d], env={"QBRAID_API_KEY": KEY, "QBRAID_DAILY_JOB_CAP": "1"})
        with self.assertRaises(ExecError) as c:
            a.run("q", 1, "a")
        self.assertEqual(c.exception.code, "BACKEND_ERROR")
        d.run_exc = None
        a.run("q", 1, "a")  # slot was released, so this is allowed
        self.assertEqual(d.runs, 2)

    def test_timeout_cancels(self):
        job = FakeJob({}, timeout=True)
        a, _ = adapter([FakeDevice("a", job=job)])
        with self.assertRaises(ExecError) as c:
            a.run("q", 1, "a")
        self.assertEqual(c.exception.code, "TIMEOUT")
        self.assertTrue(job.cancelled)

    def test_sdk_exception_hides_key(self):
        d = FakeDevice("a", run_exc=RuntimeError("bad header X-API-Key: " + KEY))
        a, _ = adapter([d])
        with self.assertRaises(ExecError) as c:
            a.run("q", 1, "a")
        self.assertEqual(c.exception.code, "BACKEND_ERROR")
        self.assertNotIn(KEY, c.exception.message)
        self.assertNotIn(KEY, repr(c.exception.to_body()))
        self.assertIn("RuntimeError", c.exception.message)

    def test_import_is_light(self):
        import subprocess
        import sys
        code = ("import sys, qbraid_adapter; "
                "assert 'qbraid' not in sys.modules and 'pydantic' not in sys.modules")
        r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)


if __name__ == "__main__":
    unittest.main()
