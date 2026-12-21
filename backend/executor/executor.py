"""Executor app: sandboxed code runs, local simulators and qBraid (node-backend only).

Every /v1 call needs the X-Executor-Token header. Errors are {error, code} with the
status from contract.ERROR_STATUS. Learner code never sees this process's environment.
"""

import hmac
import json
import math
import os
import re
import shutil
import stat
import tempfile
import threading
import time
from importlib import metadata
from concurrent.futures import ThreadPoolExecutor

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

import harness
from backends import _load, local_backends, run_qasm
from contract import LIMITS, MAX_VALUES, ExecError
from qbraid_adapter import QbraidAdapter
from sandbox import _bwrap_path, run_python
from schemas import (
    BackendsResponse,
    RunCodeRequest,
    RunCodeResponse,
    RunQasmRequest,
    RunQasmResponse,
)

VERSION = "2"
RESULTS_MAX_BYTES = 1024 * 1024
_FALSE_WORDS = {"0", "false", "no", "off"}


def _disable_core_and_proc_reads():
    """prctl(PR_SET_DUMPABLE, 0): a same-uid child cannot read /proc/<pid>/environ.

    Linux only; any failure is ignored (macOS, restricted containers).
    """
    try:
        import ctypes

        libc = ctypes.CDLL(None, use_errno=True)
        libc.prctl(4, 0, 0, 0, 0)  # PR_SET_DUMPABLE = 4
    except Exception:
        pass


_disable_core_and_proc_reads()
_bwrap_path()  # probe isolation once at startup: logs the fallback WARNING or raises


def _env_int(name, default):
    try:
        value = int(os.environ.get(name, default))
    except ValueError:
        return default
    return value if value > 0 else default


_MAX_CONCURRENCY = _env_int("EXEC_MAX_CONCURRENCY", 2)
_local_sem = threading.BoundedSemaphore(_MAX_CONCURRENCY)  # run-code and local run-qasm
_qbraid_sem = threading.BoundedSemaphore(2)

# Simulations run on threads that never exit. Qiskit's Rust OpenQASM 2 parser segfaulted
# (qasm2.loads in a fresh thread after an earlier thread that used it had exited), and
# anyio's request threads come and go. Reused ThreadPoolExecutor threads stay alive.
_SIM_POOL = ThreadPoolExecutor(max_workers=_MAX_CONCURRENCY + 2, thread_name_prefix="lqs-sim")


def _in_sim_thread(fn, *args):
    return _SIM_POOL.submit(fn, *args).result()

_qbraid = None
_qbraid_lock = threading.Lock()

app = FastAPI(title="LQS executor", docs_url=None, redoc_url=None, openapi_url=None)


def _error_response(code, message, status=None):
    err = ExecError(code, message, status)
    return JSONResponse(err.to_body(), status_code=err.status)


def get_qbraid():
    """The one QbraidAdapter, built on first use from the process environment."""
    global _qbraid
    with _qbraid_lock:
        if _qbraid is None:
            _qbraid = QbraidAdapter(dict(os.environ))
        return _qbraid


def _code_enabled():
    return os.environ.get("EXECUTOR_ALLOW_CODE", "1").strip().lower() not in _FALSE_WORDS


# -- auth ---------------------------------------------------------------------------


@app.middleware("http")
async def guard_v1(request: Request, call_next):
    """Token first (before body validation), then the run-code kill switch."""
    path = request.url.path
    if path == "/v1" or path.startswith("/v1/"):
        expected = os.environ.get("EXECUTOR_TOKEN", "")
        if not expected:
            return _error_response("NOT_CONFIGURED", "The executor has no EXECUTOR_TOKEN configured")
        given = request.headers.get("x-executor-token", "")
        if not hmac.compare_digest(given.encode("utf-8", "replace"), expected.encode("utf-8")):
            return _error_response("UNAUTHORIZED", "Missing or invalid executor token")
        if path == "/v1/run-code" and not _code_enabled():
            return _error_response("CODE_DISABLED", "Code execution is disabled on this executor")
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def on_validation_error(request: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    where = ".".join(str(p) for p in first.get("loc", ()) if p != "body")
    reason = str(first.get("msg", "invalid request"))[:200]
    return _error_response("INVALID_REQUEST", f"{where}: {reason}" if where else reason)


@app.exception_handler(ExecError)
async def on_exec_error(request: Request, exc: ExecError):
    return JSONResponse(exc.to_body(), status_code=exc.status)


# -- routes -------------------------------------------------------------------------


@app.get("/health")
def health():
    return {"status": "ok", "version": VERSION}


@app.get("/v1/backends")
def backends():
    items = local_backends() + [get_qbraid().info()]
    return BackendsResponse(backends=items).model_dump()


class _Slot:
    """Non-blocking semaphore slot: 429 BUSY when full."""

    def __init__(self, sem):
        self.sem = sem

    def __enter__(self):
        if not self.sem.acquire(blocking=False):
            raise ExecError("BUSY", "The executor is busy; try again shortly")
        return self

    def __exit__(self, *exc):
        self.sem.release()
        return False


@app.post("/v1/run-qasm")
def post_run_qasm(req: RunQasmRequest):
    if req.backend == "qbraid":
        return _run_qbraid(req)
    info = next((b for b in local_backends() if b["id"] == req.backend), None)
    if info is None or not info["available"]:
        reason = (info or {}).get("reason") or "unknown backend"
        raise ExecError("BACKEND_UNAVAILABLE", f"{req.backend} is not available: {reason}")
    with _Slot(_local_sem):
        result = _in_sim_thread(run_qasm, req.qasm, req.backend, req.shots, req.seed)
    return RunQasmResponse(**result).model_dump()


_QREG = re.compile(r"\bqreg\s+([A-Za-z_]\w*)\s*\[\s*(\d+)\s*\]")


def _with_measurements(qasm):
    """Append a creg and one measure per qubit; hardware and simulators count only measured bits."""
    lines = []
    offset = 0
    for name, size in _QREG.findall(qasm):
        for i in range(int(size)):
            lines.append(f"measure {name}[{i}] -> lqs_meas[{offset + i}];")
        offset += int(size)
    return qasm.rstrip("\n") + f"\ncreg lqs_meas[{offset}];\n" + "\n".join(lines) + "\n"


def _run_qbraid(req):
    if not req.deviceId:
        raise ExecError("INVALID_REQUEST", "deviceId is required for the qbraid backend")
    circ = _in_sim_thread(_load, req.qasm)  # same measure-free and size rules as the local backends
    with _Slot(_qbraid_sem):
        started = time.perf_counter()
        result = get_qbraid().run(_with_measurements(req.qasm), req.shots, req.deviceId)
    result = dict(result)
    result["qubits"] = circ.num_qubits
    result["durationMs"] = result.get("durationMs") or int((time.perf_counter() - started) * 1000)
    if req.seed is not None:
        result["seed"] = req.seed
    return RunQasmResponse(**result).model_dump()


_VERSION_PACKAGES = ("qiskit", "qiskit-aer", "cirq-core", "pennylane", "numpy")
_versions = None


def package_versions():
    """Installed versions of the packages that grade a submission; absent packages are left out."""
    global _versions
    if _versions is None:
        found = {}
        for name in _VERSION_PACKAGES:
            try:
                found[name] = metadata.version(name)
            except metadata.PackageNotFoundError:
                pass
        _versions = found
    return dict(_versions)


def _code_response(run, circuits=None):
    ok = run["exit_code"] == 0 and not run["timed_out"]
    return RunCodeResponse(
        ok=ok,
        exitCode=run["exit_code"],
        stdout=run["stdout"],
        stderr=run["stderr"],
        truncated=run["truncated"],
        timedOut=run["timed_out"],
        durationMs=run["duration_ms"],
        error=run["error"],
        circuits=circuits or [],
        versions=package_versions(),
    ).model_dump()


@app.post("/v1/run-code")
def post_run_code(req: RunCodeRequest):
    if req.mode == "challenge":
        if not req.cases:
            raise ExecError("INVALID_REQUEST", "challenge mode needs cases")
        ids = [c.id for c in req.cases]
        if len(set(ids)) != len(ids):
            raise ExecError("INVALID_REQUEST", "case ids must be unique")
        if sum(1 for c in req.cases if c.visible) > 1:
            raise ExecError("INVALID_REQUEST", "challenge mode takes exactly one visible case")
    with _Slot(_local_sem):
        if req.mode == "script":
            return _code_response(run_python(req.code))
        return _run_challenge(req)


def _case_dict(case, visible):
    return {
        "id": case.id,
        "params": case.params,
        "visible": visible,
        "qubits": case.qubits,
        "oracle": [op.model_dump() for op in case.oracle] if case.oracle is not None else None,
    }


def _run_cases(req, cases, hidden):
    """One sandbox process over `cases`; returns (run, circuits)."""
    out_dir = tempfile.mkdtemp(prefix="lqs-out-")
    try:
        results_path = os.path.join(out_dir, "_results.json")
        source = harness.render(
            cases, results_path, req.framework, req.entry, req.function, case_seconds=harness.CASE_SECONDS
        )
        # The harness is the entry point; the learner's code is main.py beside it.
        run = run_python(source, files={"main.py": req.code}, entry="_harness.py", rw_paths=[out_dir])
        return run, _collect_results(results_path, cases, run, hidden=hidden)
    finally:
        shutil.rmtree(out_dir, ignore_errors=True)


def _run_challenge(req):
    """The visible case runs in one process, every hidden case in a second one.

    Only the visible process's stdout, stderr and error text are returned; a hidden case's error
    is an exception class name or "timeout". A request with no visible case is the run-03 shape:
    one process, every case treated as visible.
    """
    visible = [c for c in req.cases if c.visible]
    if not visible:
        run, circuits = _run_cases(req, [_case_dict(c, True) for c in req.cases], hidden=False)
        return _code_response(run, circuits)
    hidden = [c for c in req.cases if not c.visible]
    run, shown = _run_cases(req, [_case_dict(c, True) for c in visible], hidden=False)
    by_id = {c["caseId"]: c for c in shown}
    if hidden:
        _, rest = _run_cases(req, [_case_dict(c, False) for c in hidden], hidden=True)
        by_id.update({c["caseId"]: c for c in rest})
    return _code_response(run, [by_id[c.id] for c in req.cases])


# -- challenge results --------------------------------------------------------------


def _read_small_file(path):
    """Read a regular file of at most RESULTS_MAX_BYTES; None when missing, odd or too big."""
    try:
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
    except OSError:
        return None
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_size > RESULTS_MAX_BYTES:
            return None
        with os.fdopen(fd, "rb", closefd=False) as f:
            return f.read(RESULTS_MAX_BYTES + 1)
    finally:
        os.close(fd)


_CLASS_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
_SIGXCPU_EXIT = 128 + 24  # run_python reports a signal as 128 + signal


def _no_result_reason(run):
    if run["timed_out"]:
        return "The program timed out before building the circuit"
    if run["exit_code"] not in (0, None):
        err = run.get("error")
        if err:
            return f"The program failed before building the circuit: {err['type']}"
        return "The program failed before building the circuit"
    return "The program produced no result"


def _hidden_reason(run):
    """What a hidden case with no result may say: "timeout" or an exception class name."""
    if run["timed_out"] or run["exit_code"] == _SIGXCPU_EXIT:
        return "timeout"
    err = run.get("error")
    if err and _CLASS_NAME.match(str(err.get("type", ""))):
        return err["type"]
    return "Exception"


def _clean_values(raw):
    """1..MAX_VALUES finite numbers as floats, else None."""
    if not isinstance(raw, list) or not 1 <= len(raw) <= MAX_VALUES:
        return None
    out = []
    for x in raw:
        if isinstance(x, bool) or not isinstance(x, (int, float)):
            return None
        f = float(x)
        if not math.isfinite(f):
            return None
        out.append(f)
    return out


def _collect_results(path, cases, run, hidden=False):
    """One {caseId, qasm, values, error, timedOut} per requested case, validated; never trusts the file.

    For a hidden process the error is reduced here as well: "timeout" or a class-name-shaped word.
    """
    raw = _read_small_file(path)
    parsed = None
    if raw is not None and len(raw) <= RESULTS_MAX_BYTES:
        try:
            parsed = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            parsed = None
    by_id = {}
    if isinstance(parsed, list):
        for item in parsed:
            if isinstance(item, dict) and isinstance(item.get("caseId"), str):
                by_id.setdefault(item["caseId"], item)
    fallback = _hidden_reason(run) if hidden else _no_result_reason(run)
    circuits = []
    for case in cases:
        item = by_id.get(case["id"])
        qasm = item.get("qasm") if item else None
        values = _clean_values(item.get("values")) if item else None
        error = item.get("error") if item else None
        timed_out = bool(item.get("timedOut") is True) if item else False
        if not isinstance(qasm, str) or len(qasm.encode("utf-8")) > LIMITS["maxQasmBytes"]:
            qasm = None
        if not isinstance(error, str):
            error = None
        if timed_out:
            qasm = values = None
            error = "timeout"
        if qasm is None and values is None and error is None:
            error = fallback
            timed_out = fallback == "timeout" or bool(run["timed_out"])
        if qasm is not None or values is not None:
            error = None
        if hidden and error is not None:
            error = error if _CLASS_NAME.match(error) else "Exception"
        circuits.append({
            "caseId": case["id"],
            "qasm": qasm,
            "values": values,
            "error": error[:500] if error else None,
            "timedOut": timed_out,
        })
    return circuits
