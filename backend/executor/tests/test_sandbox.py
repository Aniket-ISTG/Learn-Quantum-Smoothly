import os
import shutil
import sys
import tempfile
import time
import unittest
from unittest import mock

import sandbox
from sandbox import _bwrap_path, parse_error, run_python

ALLOWED_ENV = [
    "HOME", "LANG", "MKL_NUM_THREADS", "MPLBACKEND", "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS", "PATH", "PYTHONDONTWRITEBYTECODE",
]


def pid_state(pid):
    """Return None if gone, 'Z' if zombie, else the state letter."""
    try:
        with open(f"/proc/{pid}/stat") as f:
            return f.read().rsplit(")", 1)[1].split()[0]
    except (FileNotFoundError, ProcessLookupError):
        return None


class RunPythonTests(unittest.TestCase):
    def test_print_captured(self):
        r = run_python("print('hello')")
        self.assertEqual(r["exit_code"], 0)
        self.assertEqual(r["stdout"].strip(), "hello")
        self.assertFalse(r["timed_out"])
        self.assertFalse(r["truncated"])
        self.assertIsNone(r["error"])
        self.assertIsInstance(r["duration_ms"], int)

    def test_exception_fills_stderr_and_error(self):
        r = run_python('raise ValueError("x")')
        self.assertNotEqual(r["exit_code"], 0)
        self.assertIn("ValueError: x", r["stderr"])
        self.assertEqual(r["error"], {"type": "ValueError", "message": "x", "line": 1})

    def test_syntax_error_type_and_line(self):
        r = run_python("a = 1\nb = (\n")
        self.assertNotEqual(r["exit_code"], 0)
        self.assertIsNotNone(r["error"])
        self.assertEqual(r["error"]["type"], "SyntaxError")
        self.assertIsInstance(r["error"]["line"], int)

    def test_syntax_error_line_number(self):
        r = run_python("x = 1\ny = 2\nz = = 3\n")
        self.assertEqual(r["error"]["type"], "SyntaxError")
        self.assertEqual(r["error"]["line"], 3)

    def test_cpu_loop_killed(self):
        t = time.time()
        r = run_python("while True: pass", limits={"cpu": 1, "wall": 3})
        self.assertLess(time.time() - t, 5)
        self.assertNotEqual(r["exit_code"], 0)

    def test_wall_timeout(self):
        t = time.time()
        r = run_python("import time\ntime.sleep(30)", limits={"cpu": 5, "wall": 1})
        self.assertLess(time.time() - t, 5)
        self.assertTrue(r["timed_out"])

    def test_output_truncated(self):
        r = run_python(
            "for i in range(100000): print('x' * 50)",
            limits={"output_bytes": 4096},
        )
        self.assertTrue(r["truncated"])
        self.assertLessEqual(len(r["stdout"].encode()), 4096)

    def test_memory_limit(self):
        r = run_python("b = bytearray(3 * 2**30)\nprint('ok')", limits={"mem": 256})
        self.assertNotEqual(r["exit_code"], 0)
        self.assertNotIn("ok", r["stdout"])

    def test_env_is_fixed_list(self):
        os.environ["SECRET_TEST"] = "leak"
        try:
            r = run_python("import os\nprint(','.join(sorted(os.environ)))")
        finally:
            del os.environ["SECRET_TEST"]
        self.assertEqual(r["exit_code"], 0, r["stderr"])
        self.assertEqual(r["stdout"].strip().split(","), ALLOWED_ENV)
        self.assertNotIn("SECRET_TEST", r["stdout"])

    def test_grandchild_killed_after_timeout(self):
        # Host pids differ from in-namespace pids, so detect survival by a marker.
        marker = tempfile.mktemp(prefix="lqs-marker-")
        child = "import time\ntime.sleep(2)\nopen(%r, 'w').write('x')\n" % marker
        code = (
            "import subprocess, sys, time\n"
            "subprocess.Popen([sys.executable, '-c', %r])\n"
            "time.sleep(30)\n" % child
        )
        r = run_python(code, limits={"cpu": 5, "wall": 1})
        self.assertTrue(r["timed_out"])
        time.sleep(3)
        self.assertFalse(os.path.exists(marker))

    @unittest.skipUnless(_bwrap_path(), "bwrap not usable here")
    def test_setsid_grandchild_gone_and_tmp_private(self):
        marker = tempfile.mktemp(prefix="lqs-marker-")
        other = tempfile.mkdtemp(prefix="lqs-run-other-")
        self.addCleanup(shutil.rmtree, other, True)
        child = (
            "import os, time\nos.setsid()\ntime.sleep(2)\n"
            "open(%r, 'w').write('x')\n" % marker
        )
        code = (
            "import os, subprocess, sys\n"
            "subprocess.Popen([sys.executable, '-c', %r])\n"
            "print(os.path.exists(%r))\n" % (child, other)
        )
        r = run_python(code)
        self.assertEqual(r["stdout"].strip(), "False")
        time.sleep(3)
        self.assertFalse(os.path.exists(marker))

    @unittest.skipUnless(_bwrap_path(), "bwrap not usable here")
    def test_other_runs_workdir_invisible_and_no_net(self):
        other = tempfile.mkdtemp(prefix="lqs-run-other-")
        self.addCleanup(shutil.rmtree, other, True)
        open(os.path.join(other, "main.py"), "w").write("secret")
        code = (
            "import glob, socket\n"
            "print(len(glob.glob('/tmp/lqs-run-other-*/main.py')))\n"
            "try:\n    socket.create_connection(('127.0.0.1', 9), 1)\n"
            "except OSError as e:\n    print('net-blocked')\n"
        )
        r = run_python(code)
        self.assertEqual(r["stdout"].split()[0], "0", r["stderr"])
        if sandbox._NET:
            self.assertIn("net-blocked", r["stdout"])

    def test_nproc_limit_set(self):
        r = run_python("import resource\nprint(resource.getrlimit(resource.RLIMIT_NPROC)[0])",
                       limits={"nproc": 77})
        self.assertEqual(r["stdout"].strip(), "77", r["stderr"])

    def test_file_size_limit(self):
        code = "open('big.bin', 'wb').write(b'0' * (2 * 1024 * 1024))\nprint('ok')"
        r = run_python(code)
        self.assertNotEqual(r["exit_code"], 0)
        self.assertNotIn("ok", r["stdout"])

    def test_extra_files(self):
        r = run_python("print(open('data.txt').read())", files={"data.txt": "7"})
        self.assertEqual(r["stdout"].strip(), "7")


class FallbackTests(unittest.TestCase):
    """bwrap unusable: warn once, run on the plain path, or fail hard."""

    def setUp(self):
        self._saved = (sandbox._BWRAP, sandbox._NET)
        sandbox._BWRAP = None
        self.addCleanup(lambda: setattr(sandbox, "_BWRAP", self._saved[0]))
        self.addCleanup(lambda: setattr(sandbox, "_NET", self._saved[1]))

    def test_fallback_warns_once_and_runs(self):
        with mock.patch("sandbox.shutil.which", return_value=None), \
                self.assertLogs("sandbox", "WARNING") as cm:
            r = run_python("print('hi')")
            run_python("print('again')")
        self.assertEqual(r["stdout"].strip(), "hi")
        self.assertEqual(len(cm.records), 1)
        self.assertIn("NOT isolated", cm.records[0].getMessage())

    def test_require_isolation_is_hard_error(self):
        with mock.patch("sandbox.shutil.which", return_value=None), \
                mock.patch.dict(os.environ, {"EXEC_REQUIRE_ISOLATION": "1"}), \
                self.assertLogs("sandbox", "WARNING"):
            with self.assertRaises(RuntimeError):
                _bwrap_path()
            with self.assertRaises(RuntimeError):
                run_python("print(1)")


class ParseErrorTests(unittest.TestCase):
    def test_none_for_empty(self):
        self.assertIsNone(parse_error(""))

    def test_traceback(self):
        tb = (
            "Traceback (most recent call last):\n"
            '  File "/tmp/abc/main.py", line 4, in <module>\n'
            "    f()\n"
            '  File "/tmp/abc/main.py", line 2, in f\n'
            "    raise KeyError('k')\n"
            "KeyError: 'k'\n"
        )
        self.assertEqual(
            parse_error(tb), {"type": "KeyError", "message": "'k'", "line": 2}
        )

    def test_no_line(self):
        self.assertEqual(
            parse_error("MemoryError\n"),
            {"type": "MemoryError", "message": "", "line": None},
        )


if __name__ == "__main__":
    unittest.main()
