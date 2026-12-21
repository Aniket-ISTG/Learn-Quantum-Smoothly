/**
 * Run API: python/notebook code, circuits and OpenQASM on the executor, backend comparison, backend list.
 * Shapes: .ccgu/contracts.md "Run and circuit I/O"; rules: .ccgu/plan/backend.md "API rules" (Run).
 * @typedef {import("../lib/types").Route} Route
 */
const crypto = require("node:crypto");
const { HttpError, CODES } = require("../lib/http");
const { FRAMEWORKS, BACKEND_IDS, LIMITS } = require("../lib/types");
const { toQasm } = require("../circuit/qasm-export");
const { fromQasm } = require("../circuit/qasm-import");

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const invalid = (msg) => new HttpError(CODES.INVALID_REQUEST, msg);

// ---- validation ----------------------------------------------------------

function parseShots(v) {
  if (v === undefined) return LIMITS.defaultShots;
  if (!Number.isInteger(v) || v < 1 || v > LIMITS.maxShots) throw invalid(`"shots" must be an integer from 1 to ${LIMITS.maxShots}.`);
  return v;
}

function parseSeed(v) {
  if (v === undefined) return undefined;
  if (!Number.isInteger(v)) throw invalid('"seed" must be an integer.');
  return v;
}

function parseDeviceId(v) {
  if (v === undefined) return undefined;
  if (typeof v !== "string" || v.length < 1 || v.length > 200) throw invalid('"deviceId" must be a string of 1 to 200 characters.');
  return v;
}

function parseBackend(v) {
  if (v === undefined) return "aer";
  if (!BACKEND_IDS.includes(v)) throw invalid(`"backend" must be one of ${BACKEND_IDS.join(", ")}.`);
  return v;
}

function parseFramework(v) {
  if (!FRAMEWORKS.includes(v)) throw invalid(`"framework" must be one of ${FRAMEWORKS.join(", ")}.`);
  return v;
}

/** @returns {{kind: string, [k: string]: any}} normalized source */
function parseSource(source, allowedKinds) {
  if (!isObject(source)) throw invalid('"source" must be an object.');
  const kind = source.kind;
  if (!allowedKinds.includes(kind)) throw invalid(`"source.kind" must be one of ${allowedKinds.join(", ")}.`);
  if (kind === "python") {
    const framework = parseFramework(source.framework);
    const { code } = source;
    if (typeof code !== "string" || code.length === 0 || Buffer.byteLength(code, "utf8") > LIMITS.maxCodeBytes) {
      throw invalid(`"source.code" must be 1 to ${LIMITS.maxCodeBytes} bytes.`);
    }
    return { kind, framework, code };
  }
  if (kind === "notebook") {
    const framework = parseFramework(source.framework);
    const { cells } = source;
    if (!Array.isArray(cells) || cells.length < 1 || cells.length > LIMITS.maxNotebookCells || cells.some((c) => typeof c !== "string")) {
      throw invalid(`"source.cells" must be 1 to ${LIMITS.maxNotebookCells} strings.`);
    }
    return { kind, framework, cells };
  }
  if (kind === "circuit") {
    if (!isObject(source.circuit)) throw invalid('"source.circuit" must be an object.');
    return { kind, circuit: source.circuit, qubits: source.qubits };
  }
  // qasm
  const { qasm } = source;
  if (typeof qasm !== "string" || qasm.length === 0 || Buffer.byteLength(qasm, "utf8") > LIMITS.maxQasmBytes) {
    throw invalid(`"source.qasm" must be 1 to ${LIMITS.maxQasmBytes} bytes.`);
  }
  return { kind, qasm };
}

// ---- notebook join -------------------------------------------------------

const countNewlines = (s) => (s.match(/\n/g) || []).length;

/** Join cells with `\n# %% [cell i]\n`; offsets are the 1-based script line where each cell starts. */
function joinNotebook(cells) {
  let script = cells[0];
  const cellOffsets = [1];
  for (let i = 1; i < cells.length; i++) {
    script += `\n# %% [cell ${i}]\n`;
    cellOffsets.push(countNewlines(script) + 1);
    script += cells[i];
  }
  if (script.length === 0) throw invalid("The notebook has no code.");
  if (Buffer.byteLength(script, "utf8") > LIMITS.maxCodeBytes) {
    throw invalid(`The notebook is larger than ${LIMITS.maxCodeBytes} bytes.`);
  }
  return { script, cellOffsets };
}

// ---- executor requirement and result shaping ------------------------------

function requireExecutor(ctx) {
  const ex = ctx.deps && ctx.deps.executor;
  if (!ex) throw new HttpError(CODES.EXECUTOR_NOT_CONFIGURED, "The code executor is not configured.");
  return ex;
}

/** Daily qBraid job cap: one slot per qbraid run or compare entry. No store, no check. */
async function reserveQbraidSlot(ctx) {
  const store = ctx.deps && ctx.deps.store;
  if (!store || typeof store.bumpQbraidUsage !== "function") return;
  const cap = Number(process.env.QBRAID_DAILY_JOB_CAP);
  const limit = Number.isFinite(cap) && cap > 0 ? cap : 50;
  const day = new Date().toISOString().slice(0, 10);
  if (!(await store.bumpQbraidUsage(day, limit))) {
    throw new HttpError(CODES.QUOTA_EXCEEDED, "The daily qBraid job limit has been reached. Try again tomorrow.");
  }
}

const asString = (v) => (typeof v === "string" ? v : "");

function codeResult(source, raw, cellOffsets) {
  const exitCode = Number.isInteger(raw.exitCode) ? raw.exitCode : null;
  const timedOut = raw.timedOut === true;
  let error = null;
  if (isObject(raw.error)) {
    error = {
      type: asString(raw.error.type),
      message: asString(raw.error.message),
      line: Number.isInteger(raw.error.line) ? raw.error.line : null,
    };
  }
  return {
    kind: source.kind,
    framework: source.framework,
    ok: exitCode === 0 && !timedOut,
    exitCode,
    stdout: asString(raw.stdout),
    stderr: asString(raw.stderr),
    truncated: raw.truncated === true,
    timedOut,
    durationMs: Number.isFinite(raw.durationMs) ? raw.durationMs : 0,
    error,
    cellOffsets,
  };
}

/** Marginal of n-bit counts over `wires` (ascending); key = those wires, highest leftmost. */
function marginalCounts(counts, wires) {
  if (wires.length === 0) return { ...counts };
  const out = {};
  for (const [key, count] of Object.entries(counts)) {
    const n = key.length;
    let k = "";
    for (let i = wires.length - 1; i >= 0; i--) k += key[n - 1 - wires[i]] ?? "0";
    out[k] = (out[k] || 0) + count;
  }
  return out;
}

/** circuit|qasm source -> measure-free QASM plus measured wires. Errors pass through. */
function prepareCircuit(source) {
  let circuit;
  let qubits;
  if (source.kind === "qasm") {
    const imported = fromQasm(source.qasm);
    circuit = imported.circuit;
    qubits = imported.qubits;
  } else {
    circuit = source.circuit;
    qubits = source.qubits;
  }
  const exported = toQasm({ circuit, ...(qubits !== undefined ? { qubits } : {}) }, { measurements: false });
  return { qasm: exported.qasm, qubits: exported.qubits, measuredWires: exported.measuredWires };
}

async function runPrepared(executor, prepared, { backend, shots, seed, deviceId }) {
  const req = { qasm: prepared.qasm, backend, shots };
  if (seed !== undefined) req.seed = seed;
  if (backend === "qbraid" && deviceId !== undefined) req.deviceId = deviceId;
  const raw = await executor.runQasm(req);
  if (!isObject(raw.counts)) {
    console.error("Executor run-qasm response has no counts.");
    throw new HttpError(CODES.EXECUTOR_ERROR, "The executor returned an unexpected error.");
  }
  const probabilities = Array.isArray(raw.probabilities) ? raw.probabilities : null;
  return {
    kind: "circuit",
    backend: raw.backend ?? backend,
    deviceId: typeof raw.deviceId === "string" ? raw.deviceId : null,
    qubits: Number.isInteger(raw.qubits) ? raw.qubits : prepared.qubits,
    shots: Number.isInteger(raw.shots) ? raw.shots : shots,
    seed: Number.isInteger(raw.seed) ? raw.seed : seed ?? 0,
    probabilities,
    counts: raw.counts,
    countsSource: raw.countsSource,
    measuredWires: prepared.measuredWires,
    measurementCounts: marginalCounts(raw.counts, prepared.measuredWires),
    qasm: prepared.qasm,
    durationMs: Number.isFinite(raw.durationMs) ? raw.durationMs : 0,
    versions: isObject(raw.versions) ? raw.versions : {},
  };
}

function tvd(p, q) {
  const n = Math.max(p.length, q.length);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs((p[i] || 0) - (q[i] || 0));
  return sum / 2;
}

function errorBodyOf(err) {
  if (err instanceof HttpError) return { error: err.message, code: err.code, ...err.extra };
  console.error("Unexpected compare error:", err);
  return { error: "Internal server error.", code: CODES.INTERNAL };
}

// ---- backends fallback ------------------------------------------------------

const BACKEND_LABELS = Object.freeze({
  aer: ["Qiskit Aer", "qiskit"],
  pennylane: ["PennyLane default.qubit", "pennylane"],
  cirq: ["Cirq simulator", "cirq"],
  qbraid: ["qBraid free simulators", "qbraid"],
});

function unavailableBackends(reason) {
  return BACKEND_IDS.map((id) => ({
    id,
    label: BACKEND_LABELS[id][0],
    framework: BACKEND_LABELS[id][1],
    available: false,
    reason,
    devices: [],
  }));
}

// ---- routes -----------------------------------------------------------------

/** @type {Route[]} */
const routes = [
  {
    method: "POST",
    path: "/api/run",
    auth: "user",
    rate: LIMITS.rates.run,
    handler: async (ctx) => {
      const body = ctx.body;
      if (!isObject(body)) throw invalid("Body must be a JSON object.");
      const source = parseSource(body.source, ["python", "notebook", "circuit", "qasm"]);
      const shots = parseShots(body.shots);
      const seed = parseSeed(body.seed);
      const deviceId = parseDeviceId(body.deviceId);
      const backend = parseBackend(body.backend);

      if (source.kind === "python" || source.kind === "notebook") {
        const { script, cellOffsets } = source.kind === "notebook" ? joinNotebook(source.cells) : { script: source.code, cellOffsets: null };
        const executor = requireExecutor(ctx);
        const raw = await executor.runCode({ code: script, framework: source.framework, mode: "script" });
        return { status: 200, body: codeResult(source, raw, cellOffsets) };
      }

      const prepared = prepareCircuit(source);
      const executor = requireExecutor(ctx);
      if (backend === "qbraid") await reserveQbraidSlot(ctx);
      const result = await runPrepared(executor, prepared, { backend, shots, seed, deviceId });
      return { status: 200, body: result };
    },
  },
  {
    method: "POST",
    path: "/api/run/compare",
    auth: "user",
    rate: LIMITS.rates.run,
    handler: async (ctx) => {
      const body = ctx.body;
      if (!isObject(body)) throw invalid("Body must be a JSON object.");
      const source = parseSource(body.source, ["circuit", "qasm"]);
      const { backends } = body;
      if (
        !Array.isArray(backends) || backends.length < 1 || backends.length > 4 ||
        backends.some((b) => !BACKEND_IDS.includes(b)) || new Set(backends).size !== backends.length
      ) {
        throw invalid('"backends" must be 1 to 4 unique backend ids.');
      }
      const shots = parseShots(body.shots);
      const deviceId = parseDeviceId(body.deviceId);
      // One shared seed so sampled counts are comparable across backends.
      const seed = parseSeed(body.seed) ?? crypto.randomInt(2 ** 31);

      const prepared = prepareCircuit(source);
      const executor = requireExecutor(ctx);

      if (backends.includes("qbraid")) await reserveQbraidSlot(ctx);

      const results = [];
      let unavailable = null;
      for (const backend of backends) {
        if (unavailable) {
          results.push({ backend, ok: false, error: unavailable });
          continue;
        }
        try {
          const result = await runPrepared(executor, prepared, { backend, shots, seed, deviceId });
          results.push({ backend, ok: true, result });
        } catch (err) {
          if (err instanceof HttpError && err.code === CODES.EXECUTOR_NOT_CONFIGURED) throw err;
          const error = errorBodyOf(err);
          if (error.code === CODES.EXECUTOR_UNAVAILABLE) unavailable = error;
          results.push({ backend, ok: false, error });
        }
      }

      const exact = results.filter((r) => r.ok && Array.isArray(r.result.probabilities));
      const pairs = [];
      for (let i = 0; i < exact.length; i++) {
        for (let j = i + 1; j < exact.length; j++) {
          pairs.push({ a: exact[i].backend, b: exact[j].backend, tvd: tvd(exact[i].result.probabilities, exact[j].result.probabilities) });
        }
      }
      const maxTvd = pairs.length ? Math.max(...pairs.map((p) => p.tvd)) : null;
      return { status: 200, body: { qubits: prepared.qubits, results, agreement: { pairs, maxTvd } } };
    },
  },
  {
    method: "GET",
    path: "/api/run/backends",
    auth: "none",
    rate: LIMITS.rates.public,
    handler: async (ctx) => {
      const executor = ctx.deps && ctx.deps.executor;
      let info = { configured: false, reachable: false, backends: [] };
      if (executor) {
        try {
          info = await executor.backends();
        } catch (err) {
          console.error("Executor backends lookup failed:", err && err.message);
          info = { configured: true, reachable: false, backends: [] };
        }
      }
      const { configured, reachable } = info;
      if (!configured) {
        return { status: 200, body: { executor: { configured, reachable: false }, backends: unavailableBackends("The code executor is not configured.") } };
      }
      if (!reachable) {
        return { status: 200, body: { executor: { configured, reachable: false }, backends: unavailableBackends("The code executor is unreachable.") } };
      }
      return { status: 200, body: { executor: { configured, reachable }, backends: info.backends } };
    },
  },
];

module.exports = { routes };
