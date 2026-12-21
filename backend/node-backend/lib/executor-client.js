/**
 * HTTP client for the executor service (backend/executor), node-backend side only.
 * Env is read at call time. Replaces server.js executeRemotePython, which dropped the
 * executor's `error` (stderr) field.
 *
 * Env: EXECUTION_SERVICE_URL, EXECUTOR_TOKEN, QBRAID_EXECUTION_URL (qbraid runs, default = the first URL),
 * EXECUTION_WAKE_TIMEOUT_MS (default 120000), EXECUTION_POLL_MS (default 3000),
 * EXECUTION_BACKENDS_TIMEOUT_MS (default 5000, tests only), EXECUTION_REQUEST_TIMEOUT_MS (default 60000, tests only).
 * @typedef {import("./types").Executor} Executor
 */
const { HttpError, CODES } = require("./http");

const REQUEST_TIMEOUT_MS = 60000;
const DEFAULT_WAKE_TIMEOUT_MS = 120000;
const DEFAULT_POLL_MS = 3000;
const DEFAULT_BACKENDS_TIMEOUT_MS = 5000;

/** Executor error code -> [node code, pass the executor message through]. Anything else is EXECUTOR_ERROR. */
const CODE_MAP = Object.freeze({
  INVALID_QASM: [CODES.INVALID_QASM, true],
  TOO_MANY_QUBITS: [CODES.TOO_MANY_QUBITS, true],
  DEVICE_NOT_ALLOWED: [CODES.DEVICE_NOT_ALLOWED, true],
  BACKEND_UNAVAILABLE: [CODES.BACKEND_UNAVAILABLE, true],
  BUSY: [CODES.EXECUTOR_BUSY, false],
  QUOTA_EXCEEDED: [CODES.QUOTA_EXCEEDED, true],
  TIMEOUT: [CODES.TIMEOUT, false],
  BACKEND_ERROR: [CODES.BACKEND_ERROR, false],
  CODE_DISABLED: [CODES.EXECUTOR_UNAVAILABLE, false],
});

const FIXED_MESSAGES = Object.freeze({
  EXECUTOR_BUSY: "The executor is busy. Try again shortly.",
  TIMEOUT: "The executor took too long to answer.",
  BACKEND_ERROR: "The simulator backend failed to run the circuit.",
  EXECUTOR_UNAVAILABLE: "Code execution is currently unavailable.",
  EXECUTOR_ERROR: "The executor returned an unexpected error.",
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function intEnv(env, key, fallback) {
  const n = Number(env[key]);
  return Number.isFinite(n) && n >= 0 && env[key] !== "" && env[key] != null ? n : fallback;
}

const trimUrl = (u) => String(u || "").trim().replace(/\/+$/, "");

/** Map an executor error response to an HttpError. Detail is logged, never echoed for generic errors. */
function mapExecutorError(status, body) {
  const execCode = body && typeof body.code === "string" ? body.code : null;
  const mapped = execCode && Object.prototype.hasOwnProperty.call(CODE_MAP, execCode) ? CODE_MAP[execCode] : null;
  if (!mapped) {
    console.error("Executor error:", status, execCode, body && body.error);
    return new HttpError(CODES.EXECUTOR_ERROR, FIXED_MESSAGES.EXECUTOR_ERROR);
  }
  const [code, passMessage] = mapped;
  const message = passMessage && body && typeof body.error === "string" && body.error ? body.error : FIXED_MESSAGES[code] || code;
  if (code === CODES.BACKEND_ERROR) console.error("Executor backend error:", body && body.error);
  return new HttpError(code, message);
}

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {Executor}
 */
function createExecutorClient(env = process.env) {
  const baseUrl = () => trimUrl(env.EXECUTION_SERVICE_URL);
  const qbraidUrl = () => trimUrl(env.QBRAID_EXECUTION_URL) || baseUrl();
  const headers = () => {
    const h = { "Content-Type": "application/json" };
    if (env.EXECUTOR_TOKEN) h["X-Executor-Token"] = env.EXECUTOR_TOKEN;
    return h;
  };

  function requireUrl(url) {
    if (!url) throw new HttpError(CODES.EXECUTOR_NOT_CONFIGURED, "The code executor is not configured.");
    return url;
  }

  /**
   * fetch with a hard timeout covering headers and body; network failure -> EXECUTOR_UNAVAILABLE,
   * timeout -> TIMEOUT. `read(res)` runs inside the timed section so a stalled body is cut off too.
   */
  async function timedFetch(url, init, timeoutMs, read) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: ctl.signal });
      return read ? await read(res) : res;
    } catch (err) {
      if (ctl.signal.aborted) throw new HttpError(CODES.TIMEOUT, FIXED_MESSAGES.TIMEOUT);
      console.error("Executor unreachable:", err && err.message);
      throw new HttpError(CODES.EXECUTOR_UNAVAILABLE, "The code executor is unreachable.");
    } finally {
      clearTimeout(timer);
    }
  }

  /** Poll /health every EXECUTION_POLL_MS up to EXECUTION_WAKE_TIMEOUT_MS (Render wake-up). */
  async function wake(url) {
    const limit = intEnv(env, "EXECUTION_WAKE_TIMEOUT_MS", DEFAULT_WAKE_TIMEOUT_MS);
    const poll = Math.max(1, intEnv(env, "EXECUTION_POLL_MS", DEFAULT_POLL_MS));
    const deadline = Date.now() + limit;
    for (;;) {
      const left = deadline - Date.now();
      try {
        const res = await timedFetch(`${url}/health`, { method: "GET" }, Math.max(1, Math.min(left, 10000)));
        if (res.ok) return;
      } catch (err) {
        if (!(err instanceof HttpError)) throw err;
      }
      if (Date.now() + poll >= deadline) break;
      await sleep(poll);
    }
    throw new HttpError(CODES.EXECUTOR_UNAVAILABLE, "The code executor did not wake up in time. Try again in a minute.");
  }

  async function post(url, path, payload) {
    requireUrl(url);
    await wake(url);
    const { res, body } = await timedFetch(
      `${url}${path}`,
      { method: "POST", headers: headers(), body: JSON.stringify(payload) },
      intEnv(env, "EXECUTION_REQUEST_TIMEOUT_MS", REQUEST_TIMEOUT_MS),
      async (r) => {
        let parsed = null;
        try {
          parsed = await r.json();
        } catch (err) {
          if (err && err.name === "AbortError") throw err;
          parsed = null;
        }
        return { res: r, body: parsed };
      }
    );
    if (!res.ok) throw mapExecutorError(res.status, body);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      console.error("Executor returned a non-object body for", path);
      throw new HttpError(CODES.EXECUTOR_ERROR, FIXED_MESSAGES.EXECUTOR_ERROR);
    }
    return body;
  }

  /** One /v1/backends call. Returns the list or null on any failure. No wake-up wait. */
  async function fetchBackends(url) {
    try {
      const body = await timedFetch(
        `${url}/v1/backends`,
        { method: "GET", headers: headers() },
        intEnv(env, "EXECUTION_BACKENDS_TIMEOUT_MS", DEFAULT_BACKENDS_TIMEOUT_MS),
        async (res) => (res.ok ? res.json() : null)
      );
      return body && Array.isArray(body.backends) ? body.backends : null;
    } catch {
      return null;
    }
  }

  return {
    /** @param {object} req {code, framework, mode, cases?} */
    runCode: (req) => post(baseUrl(), "/v1/run-code", req),

    /** @param {object} req {qasm, backend, shots, seed?, deviceId?}; qbraid goes to QBRAID_EXECUTION_URL */
    runQasm: (req) => post(req && req.backend === "qbraid" ? qbraidUrl() : baseUrl(), "/v1/run-qasm", req),

    async backends() {
      const url = baseUrl();
      if (!url) return { configured: false, reachable: false, backends: [] };
      const list = await fetchBackends(url);
      if (!list) return { configured: true, reachable: false, backends: [] };
      let backends = list;
      const qb = qbraidUrl();
      if (qb !== url) {
        const other = await fetchBackends(qb);
        const entry = other && other.find((b) => b && b.id === "qbraid");
        if (entry) backends = backends.map((b) => (b && b.id === "qbraid" ? entry : b));
      }
      return { configured: true, reachable: true, backends };
    },
  };
}

module.exports = { createExecutorClient, mapExecutorError };
