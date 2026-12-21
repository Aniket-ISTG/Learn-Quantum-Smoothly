"""qBraid adapter: free simulators only. No qbraid or pydantic import at module load."""
import threading
import time

from contract import ExecError

_CACHE_SECONDS = 600
_WAIT_TIMEOUT = 60
_POLL = 2
_DEFAULT_CAP = 50


def _num(value):
    """Return a float for a price or cost value, or None when it cannot be read."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    for attr in ("cost", "estimated_cost", "total", "credits", "amount"):
        inner = getattr(value, attr, None)
        if isinstance(inner, (int, float)) and not isinstance(inner, bool):
            return float(inner)
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _is_free(device):
    if getattr(device, "deviceType", None) != "SIMULATOR":
        return False
    pricing = getattr(device, "pricing", None)
    if pricing is None:
        return False
    for field in ("perTask", "perShot", "perMinute"):
        value = _num(getattr(pricing, field, None))
        if value is None or value != 0:
            return False
    return True


class QbraidAdapter:
    def __init__(self, env, provider_factory=None, clock=time.time):
        self._key = (env.get("QBRAID_API_KEY") or "").strip()
        try:
            self._cap = int(env.get("QBRAID_DAILY_JOB_CAP") or _DEFAULT_CAP)
        except ValueError:
            self._cap = _DEFAULT_CAP
        self._factory = provider_factory
        self._clock = clock
        self._provider = None
        self._devices = None
        self._devices_at = 0.0
        self._day = None
        self._used = 0
        self._lock = threading.Lock()

    # -- helpers ---------------------------------------------------------
    def _scrub(self, text):
        text = str(text)
        return text.replace(self._key, "***") if self._key else text

    def _get_provider(self):
        if self._provider is None:
            if self._factory is not None:
                self._provider = self._factory(self._key)
            else:
                from qbraid import QbraidProvider  # lazy
                self._provider = QbraidProvider(api_key=self._key)
        return self._provider

    def _free_devices(self):
        now = self._clock()
        if self._devices is None or now - self._devices_at > _CACHE_SECONDS:
            try:
                devices = list(self._get_provider().get_devices())
            except ExecError:
                raise
            except Exception as e:
                raise ExecError("BACKEND_ERROR", "qBraid error: " + type(e).__name__)
            self._devices = [d for d in devices if _is_free(d)]
            self._devices_at = now
        return self._devices

    # -- public ----------------------------------------------------------
    def info(self):
        base = {"id": "qbraid", "label": "qBraid simulators", "framework": "qbraid",
                "available": False, "reason": None, "devices": []}
        if not self._key:
            base["reason"] = "QBRAID_API_KEY is not set"
            return base
        try:
            devices = self._free_devices()
        except ExecError as e:
            base["reason"] = e.message
            return base
        if not devices:
            base["reason"] = "no free qBraid simulators found"
            return base
        base["available"] = True
        base["devices"] = [{"id": str(d.id), "name": str(getattr(d, "name", None) or d.id)}
                           for d in devices]
        return base

    def _reserve(self):
        """Check the day's cap and take a slot in one critical section. Returns the day."""
        with self._lock:
            day = int(self._clock() // 86400)
            if day != self._day:
                self._day, self._used = day, 0
            if self._used >= self._cap:
                raise ExecError("QUOTA_EXCEEDED", "qBraid daily job cap reached")
            self._used += 1
            return day

    def _release(self, day):
        with self._lock:
            if day == self._day and self._used > 0:
                self._used -= 1

    def run(self, qasm, shots, device_id):
        if not self._key:
            raise ExecError("BACKEND_UNAVAILABLE", "qBraid is not configured")
        device = next((d for d in self._free_devices() if str(d.id) == device_id), None)
        if device is None:
            raise ExecError("DEVICE_NOT_ALLOWED", "device is not a free qBraid simulator")
        try:
            cost = _num(device.client.estimate_cost(device.id, shots))
        except Exception as e:
            raise ExecError("DEVICE_NOT_ALLOWED",
                            "could not confirm zero cost: " + type(e).__name__)
        if cost is None or cost != 0:
            raise ExecError("DEVICE_NOT_ALLOWED", "device cost estimate is not zero")
        day = self._reserve()
        started = self._clock()
        job = None
        try:
            try:
                job = device.run(qasm, shots=shots)
            except BaseException:
                self._release(day)
                raise
            job.wait_for_final_state(timeout=_WAIT_TIMEOUT, poll_interval=_POLL)
            counts = dict(job.result().data.get_counts())
        except ExecError:
            raise
        except Exception as e:
            if type(e).__name__ in ("JobStateError", "TimeoutError"):
                try:
                    if job is not None:
                        job.cancel()
                except Exception:
                    pass
                raise ExecError("TIMEOUT", "qBraid job timed out")
            raise ExecError("BACKEND_ERROR", "qBraid error: " + type(e).__name__)
        counts = {str(k): int(v) for k, v in counts.items()}
        qubits = max((len(k) for k in counts), default=0)
        return {
            "backend": "qbraid", "deviceId": device_id, "qubits": qubits, "shots": shots,
            "seed": 0, "probabilities": None, "counts": counts, "countsSource": "qbraid",
            "durationMs": int((self._clock() - started) * 1000),
            "versions": {},
        }
