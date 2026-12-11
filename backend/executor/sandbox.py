"""Sandboxed Python runner (stdlib only).

Learner code runs in a child process with rlimits set by a re-exec launcher,
an environment built from scratch, and its own process group.
"""

import json
import logging
import os
import shutil
import re
import signal
import subprocess
import sys
import tempfile
import time

log = logging.getLogger("sandbox")

LAUNCH_SOURCE = '''\
import json, os, resource, sys

lim = json.loads(sys.argv[1])
entry = sys.argv[2]


def _set(which, soft, hard=None):
    hard = soft if hard is None else hard
    try:
        resource.setrlimit(which, (soft, hard))
    except (ValueError, OSError):
        pass


_set(resource.RLIMIT_CPU, lim["cpu"], lim["cpu"] + 1)
_set(resource.RLIMIT_AS, lim["mem"] * 1024 * 1024)
_set(resource.RLIMIT_FSIZE, 1024 * 1024)
_set(resource.RLIMIT_NOFILE, 64)
_set(resource.RLIMIT_NPROC, lim.get("nproc", 256))
_set(resource.RLIMIT_CORE, 0)
os.environ.pop("PWD", None)  # bwrap sets it; env must be the fixed list
os.execv(sys.executable, [sys.executable, "-I", entry])
'''

SAFE_PATH = "/usr/local/bin:/usr/bin:/bin"


def _env_int(name, default):
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def _default_limits():
    return {
        "cpu": _env_int("EXEC_CPU_SECONDS", 10),
        "wall": _env_int("EXEC_WALL_SECONDS", 20),
        "mem": _env_int("EXEC_MEM_MB", 2048),
        "output_bytes": _env_int("EXEC_OUTPUT_BYTES", 65536),
        "nproc": _env_int("EXEC_NPROC", 256),
    }


def _build_env(workdir):
    return {
        "PATH": SAFE_PATH,
        "HOME": workdir,
        "LANG": "C.UTF-8",
        "MPLBACKEND": "Agg",
        "OMP_NUM_THREADS": "1",
        "OPENBLAS_NUM_THREADS": "1",
        "MKL_NUM_THREADS": "1",
        "PYTHONDONTWRITEBYTECODE": "1",
    }


def _read_capped(path, cap):
    """Return (text, truncated); text is at most cap bytes when encoded."""
    try:
        with open(path, "rb") as f:
            raw = f.read(cap + 1)
    except OSError:
        return "", False
    truncated = len(raw) > cap
    text = raw[:cap].decode("utf-8", errors="replace")
    enc = text.encode("utf-8")
    if len(enc) > cap:
        text = enc[:cap].decode("utf-8", errors="ignore")
    return text, truncated


_BWRAP = None  # cached probe: path to a working bwrap, "" when unusable
_NET = False  # True when bwrap can also unshare the network namespace


def _probe(exe, extra):
    try:
        return subprocess.run(
            [exe, "--unshare-pid"] + extra + ["--ro-bind", "/", "/", "true"],
            stdin=subprocess.DEVNULL, capture_output=True, timeout=10,
        ).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def _bwrap_path():
    """Path of a bwrap that can create a PID namespace here, else None.

    Probed once. Raises RuntimeError (also on later calls) when
    EXEC_REQUIRE_ISOLATION=1 and bwrap is unusable.
    """
    global _BWRAP, _NET
    if _BWRAP is None:
        _BWRAP = ""
        exe = shutil.which("bwrap")
        if exe and _probe(exe, []):
            _BWRAP = exe
            _NET = _probe(exe, ["--unshare-net"])
            if not _NET:
                log.warning(
                    "bwrap cannot unshare the network namespace here: learner "
                    "code keeps network access (PID/tmp isolation is active)"
                )
        else:
            log.warning(
                "bwrap unavailable: learner code is NOT isolated; a process "
                "that calls setsid() can outlive its run and, sharing uid and "
                "/tmp with other runs, read their code and overwrite their "
                "results. Install bubblewrap and allow user namespaces."
            )
    if not _BWRAP and os.environ.get("EXEC_REQUIRE_ISOLATION") == "1":
        raise RuntimeError("EXEC_REQUIRE_ISOLATION=1 but bwrap is unusable")
    return _BWRAP or None


def _isolate(bwrap, workdir, rw_paths):
    """bwrap prefix: own PID namespace (teardown kills every descendant), no
    network where allowed, and a private /tmp holding only this run's
    directory (and any rw_paths)."""
    cmd = [
        bwrap, "--unshare-pid", "--unshare-ipc", "--unshare-uts",
        "--die-with-parent", "--new-session",
        "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc",
        "--tmpfs", "/tmp",
    ]
    if _NET:
        cmd.append("--unshare-net")
    for path in [workdir] + list(rw_paths or []):
        cmd += ["--bind", path, path]
    return cmd + ["--"]


def _kill_group(pgid):
    try:
        os.killpg(pgid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass


def run_python(code, files=None, limits=None, entry="main.py", rw_paths=None):
    lim = _default_limits()
    lim.update(limits or {})
    started = time.monotonic()
    timed_out = False

    with tempfile.TemporaryDirectory(prefix="lqs-run-") as workdir:
        for name, content in {entry: code, **(files or {})}.items():
            target = os.path.join(workdir, name)
            if os.path.commonpath([workdir, os.path.abspath(target)]) != workdir:
                raise ValueError("file path escapes sandbox: %s" % name)
            os.makedirs(os.path.dirname(target), exist_ok=True)
            with open(target, "w", encoding="utf-8") as f:
                f.write(content)
        launcher = os.path.join(workdir, "_launch.py")
        with open(launcher, "w", encoding="utf-8") as f:
            f.write(LAUNCH_SOURCE)

        out_path = os.path.join(workdir, "_stdout.txt")
        err_path = os.path.join(workdir, "_stderr.txt")
        limit_json = json.dumps(
            {"cpu": int(lim["cpu"]), "mem": int(lim["mem"]), "nproc": int(lim["nproc"])}
        )
        bwrap = _bwrap_path()
        prefix = _isolate(bwrap, workdir, rw_paths) if bwrap else []
        with open(out_path, "wb") as out, open(err_path, "wb") as err:
            proc = subprocess.Popen(
                prefix + [sys.executable, "-I", launcher, limit_json, entry],
                cwd=workdir,
                env=_build_env(workdir),
                stdin=subprocess.DEVNULL,
                stdout=out,
                stderr=err,
                start_new_session=True,
            )
            pgid = proc.pid
            try:
                proc.wait(timeout=lim["wall"])
            except subprocess.TimeoutExpired:
                timed_out = True
                _kill_group(pgid)
                proc.wait()
            finally:
                _kill_group(pgid)

        cap = int(lim["output_bytes"])
        stdout, t1 = _read_capped(out_path, cap)
        stderr, t2 = _read_capped(err_path, cap)

    exit_code = proc.returncode
    if exit_code is not None and exit_code < 0:
        exit_code = 128 - exit_code  # shell convention for signals
    return {
        "exit_code": None if timed_out else exit_code,
        "stdout": stdout,
        "stderr": stderr,
        "truncated": t1 or t2,
        "timed_out": timed_out,
        "duration_ms": int((time.monotonic() - started) * 1000),
        "error": parse_error(stderr),
    }


_TYPE_LINE = re.compile(r"^([A-Za-z_][\w.]*)(?::\s?(.*))?$")
_FILE_LINE = re.compile(r'File "[^"]*main\.py", line (\d+)')


def parse_error(stderr):
    """Last `Name: message` line and last main.py line number, or None."""
    if not stderr:
        return None
    etype = message = None
    for line in reversed(stderr.splitlines()):
        m = _TYPE_LINE.match(line.rstrip())
        if m:
            etype, message = m.group(1), m.group(2) or ""
            break
    if etype is None:
        return None
    lines = _FILE_LINE.findall(stderr)
    return {
        "type": etype,
        "message": message,
        "line": int(lines[-1]) if lines else None,
    }
