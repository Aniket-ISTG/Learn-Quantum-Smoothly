const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createRouter } = require("../lib/router");
const { createExecutorClient } = require("../lib/executor-client");
const { routes } = require("../routes/run");

const TOKEN = "exec-secret";
let userSeq = 0;

/** Fake executor on port 0. `handlers` maps "METHOD /path" to (body, headers) => {status, body}. */
async function fakeExecutor(handlers = {}) {
  const calls = [];
  const state = { healthFailures: 0, healthCalls: 0 };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      const body = text ? JSON.parse(text) : undefined;
      const key = `${req.method} ${req.url}`;
      calls.push({ key, headers: req.headers, body });
      let out;
      if (key === "GET /health") {
        state.healthCalls++;
        out = state.healthFailures-- > 0 ? { status: 503, body: { error: "waking", code: "NOT_CONFIGURED" } }
          : { status: 200, body: { status: "ok", version: "2" } };
      } else if (handlers[key]) {
        out = handlers[key](body, req.headers);
      } else {
        out = { status: 404, body: { error: "no handler", code: "INVALID_REQUEST" } };
      }
      res.writeHead(out.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(out.body));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    calls,
    state,
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
  };
}

function appFor(env, { freshUserPerCall = false, ...extraDeps } = {}) {
  const user = { id: `u-${++userSeq}`, email: "a@example.com", displayName: "A", role: "learner" };
  const authenticate = async (req) => {
    if (req.headers.authorization !== "Bearer good") return null;
    return freshUserPerCall ? { ...user, id: `u-${++userSeq}` } : user;
  };
  const executor = env === null ? null : createExecutorClient(env);
  const router = createRouter(routes, { authenticate, store: null, supabase: null, executor, ...extraDeps });
  const server = http.createServer(async (req, res) => {
    if (!(await router(req, res))) { res.writeHead(418); res.end("unhandled"); }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => {
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (method, path, body, auth = "good") => {
      const res = await fetch(base + path, {
        method,
        headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, body: await res.json() };
    };
    resolve({ call, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) });
  }));
}

const fastEnv = (url, extra = {}) => ({
  EXECUTION_SERVICE_URL: url,
  EXECUTOR_TOKEN: TOKEN,
  EXECUTION_POLL_MS: "10",
  EXECUTION_WAKE_TIMEOUT_MS: "400",
  ...extra,
});

const codeOk = (over = {}) => ({
  status: 200,
  body: { ok: true, exitCode: 0, stdout: "hi\n", stderr: "", truncated: false, timedOut: false, durationMs: 12, error: null, circuits: [], ...over },
});

const qasmOk = (over = {}) => ({
  status: 200,
  body: {
    backend: "aer", deviceId: null, qubits: 2, shots: 1024, seed: 7,
    probabilities: [0.5, 0, 0, 0.5], counts: { "00": 500, "11": 524 }, countsSource: "simulator",
    durationMs: 5, versions: { qiskit: "1.0" }, ...over,
  },
});

const BELL = { cols: [["H"], ["•", "X"]] };

test("401 without a user on every run route that needs one", async (t) => {
  const ex = await fakeExecutor();
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  for (const [m, p, b] of [
    ["POST", "/api/run", { source: { kind: "qasm", qasm: "x" } }],
    ["POST", "/api/run/compare", { source: { kind: "qasm", qasm: "x" }, backends: ["aer"] }],
  ]) {
    const r = await app.call(m, p, b, null);
    assert.equal(r.status, 401, p);
    assert.equal(r.body.code, "UNAUTHORIZED");
    const bad = await app.call(m, p, b, "bad-token");
    assert.equal(bad.status, 401);
  }
  assert.equal(ex.calls.length, 0);
});

test("route table: auth, rates, paths", () => {
  const by = Object.fromEntries(routes.map((r) => [`${r.method} ${r.path}`, r]));
  assert.equal(by["POST /api/run"].auth, "user");
  assert.equal(by["POST /api/run"].rate, 20);
  assert.equal(by["POST /api/run/compare"].auth, "user");
  assert.equal(by["POST /api/run/compare"].rate, 20);
  assert.equal(by["GET /api/run/backends"].auth, "none");
});

test("python run: token header sent, wake health call, result shape", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-code": () => codeOk() });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const r = await app.call("POST", "/api/run", { source: { kind: "python", framework: "qiskit", code: "print('hi')" } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {
    kind: "python", framework: "qiskit", ok: true, exitCode: 0, stdout: "hi\n", stderr: "",
    truncated: false, timedOut: false, durationMs: 12, error: null, cellOffsets: null,
  });
  const run = ex.calls.find((c) => c.key === "POST /v1/run-code");
  assert.equal(run.headers["x-executor-token"], TOKEN);
  assert.deepEqual(run.body, { code: "print('hi')", framework: "qiskit", mode: "script" });
  assert.ok(ex.calls.some((c) => c.key === "GET /health"));
});

test("python run: executor stderr and error reach the response (dropped-stderr regression)", async (t) => {
  const error = { type: "NameError", message: "name 'x' is not defined", line: 3 };
  const stderr = "Traceback (most recent call last):\n  File \"main.py\", line 3, in <module>\nNameError: name 'x' is not defined\n";
  const ex = await fakeExecutor({
    "POST /v1/run-code": () => codeOk({ ok: false, exitCode: 1, stdout: "partial", stderr, error }),
  });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const r = await app.call("POST", "/api/run", { source: { kind: "python", framework: "cirq", code: "x" } });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, false);
  assert.equal(r.body.exitCode, 1);
  assert.equal(r.body.stderr, stderr);
  assert.equal(r.body.stdout, "partial");
  assert.deepEqual(r.body.error, error);
});

test("python run: ok is false when timed out even with exitCode 0", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-code": () => codeOk({ timedOut: true, exitCode: 0 }) });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const r = await app.call("POST", "/api/run", { source: { kind: "python", framework: "pennylane", code: "x" } });
  assert.equal(r.body.ok, false);
  assert.equal(r.body.timedOut, true);
});

test("notebook run: cells joined with markers, cellOffsets are 1-based start lines", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-code": () => codeOk() });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const cells = ["a = 1\nb = 2", "print(a)", "x = 1\ny = 2\nz = 3"];
  const r = await app.call("POST", "/api/run", { source: { kind: "notebook", framework: "qiskit", cells } });
  assert.equal(r.status, 200);
  assert.equal(r.body.kind, "notebook");
  const sent = ex.calls.find((c) => c.key === "POST /v1/run-code").body;
  assert.equal(sent.mode, "script");
  assert.equal(sent.code, "a = 1\nb = 2\n# %% [cell 1]\nprint(a)\n# %% [cell 2]\nx = 1\ny = 2\nz = 3");
  assert.deepEqual(r.body.cellOffsets, [1, 4, 6]);
  const lines = sent.code.split("\n");
  assert.equal(lines[r.body.cellOffsets[1] - 1], "print(a)");
  assert.equal(lines[r.body.cellOffsets[2] - 1], "x = 1");
});

test("run: request validation is 400 INVALID_REQUEST and never reaches the executor", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-code": () => codeOk(), "POST /v1/run-qasm": () => qasmOk() });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const py = { kind: "python", framework: "qiskit", code: "x" };
  const bad = [
    {},
    { source: 5 },
    { source: { kind: "ruby" } },
    { source: { ...py, framework: "tensorflow" } },
    { source: { ...py, code: "" } },
    { source: { ...py, code: "x".repeat(100001) } },
    { source: { kind: "notebook", framework: "qiskit", cells: [] } },
    { source: { kind: "notebook", framework: "qiskit", cells: Array(51).fill("x") } },
    { source: { kind: "notebook", framework: "qiskit", cells: [1] } },
    { source: { kind: "qasm", qasm: "x".repeat(200001) } },
    { source: { kind: "qasm", qasm: 4 } },
    { source: py, shots: 0 },
    { source: py, shots: 8193 },
    { source: py, shots: 1.5 },
    { source: py, seed: 1.5 },
    { source: py, backend: "ibm" },
    { source: py, deviceId: 5 },
  ];
  for (const body of bad) {
    const r = await app.call("POST", "/api/run", body);
    assert.equal(r.status, 400, JSON.stringify(body).slice(0, 60));
    assert.equal(r.body.code, "INVALID_REQUEST");
  }
  assert.equal(ex.calls.length, 0);
});

test("circuit run: measure-free QASM sent, measurementCounts marginalised to measured wires", async (t) => {
  const ex = await fakeExecutor({
    "POST /v1/run-qasm": () => qasmOk({
      qubits: 3, probabilities: [0, 0, 0, 0, 0, 0, 0, 1],
      counts: { "101": 3, "010": 5, "100": 7 },
    }),
  });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const circuit = { cols: [["H"], [1, "H"], [1, 1, "X"], ["Measure", 1, "Measure"]] };
  const r = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit }, shots: 15, seed: 7 });
  assert.equal(r.status, 200);
  const sent = ex.calls.find((c) => c.key === "POST /v1/run-qasm").body;
  assert.equal(sent.backend, "aer");
  assert.equal(sent.shots, 15);
  assert.equal(sent.seed, 7);
  assert.ok(!/measure|creg/.test(sent.qasm), "executor QASM must be measure-free");
  assert.match(sent.qasm, /qreg q\[3\];/);
  assert.equal(r.body.kind, "circuit");
  assert.equal(r.body.qasm, sent.qasm);
  assert.deepEqual(r.body.measuredWires, [0, 2]);
  // key = wire 2 then wire 0
  assert.deepEqual(r.body.measurementCounts, { "11": 3, "00": 5, "10": 7 });
  assert.deepEqual(r.body.counts, { "101": 3, "010": 5, "100": 7 });
  assert.equal(r.body.qubits, 3);
  assert.equal(r.body.countsSource, "simulator");
  assert.equal(r.body.backend, "aer");
  assert.equal(r.body.deviceId, null);
  assert.equal(r.body.seed, 7);
  assert.deepEqual(r.body.versions, { qiskit: "1.0" });
});

test("circuit run: marginal merges keys that collapse onto the same measured bits", async (t) => {
  const ex = await fakeExecutor({
    "POST /v1/run-qasm": () => qasmOk({ counts: { "00": 10, "01": 20, "10": 30, "11": 40 } }),
  });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const circuit = { cols: [["H"], ["•", "X"], [1, "Measure"]] };
  const r = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit } });
  assert.deepEqual(r.body.measuredWires, [1]);
  assert.deepEqual(r.body.measurementCounts, { "0": 30, "1": 70 });
});

test("circuit run: no Measure gate means measurementCounts equals counts; defaults sent", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-qasm": () => qasmOk() });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const r = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit: BELL } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.measuredWires, []);
  assert.deepEqual(r.body.measurementCounts, r.body.counts);
  const sent = ex.calls.find((c) => c.key === "POST /v1/run-qasm").body;
  assert.equal(sent.shots, 1024);
  assert.equal(sent.backend, "aer");
  assert.ok(!("seed" in sent) || sent.seed === undefined);
  assert.ok(!("deviceId" in sent) || sent.deviceId === undefined);
});

test("circuit run: engine and export errors pass through before the executor is called", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-qasm": () => qasmOk() });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const unknown = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit: { cols: [["Nope"]] } } });
  assert.equal(unknown.status, 422);
  assert.equal(unknown.body.code, "UNKNOWN_GATE");
  const unsupported = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit: { cols: [["H"], [1, "inc2"]] } } });
  assert.equal(unsupported.status, 422);
  assert.equal(unsupported.body.code, "UNSUPPORTED_GATE");
  assert.equal(unsupported.body.col, 1);
  const tooMany = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit: { cols: [] }, qubits: 11 } });
  assert.equal(tooMany.body.code, "TOO_MANY_QUBITS");
  assert.equal(ex.calls.length, 0);
});

test("qasm run: imported then run; qasm errors carry line", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-qasm": () => qasmOk({ backend: "cirq" }) });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const qasm = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\ncreg c[2];\nh q[0];\ncx q[0],q[1];\nmeasure q[1] -> c[1];\n';
  const r = await app.call("POST", "/api/run", { source: { kind: "qasm", qasm }, backend: "cirq" });
  assert.equal(r.status, 200);
  assert.equal(r.body.kind, "circuit");
  assert.deepEqual(r.body.measuredWires, [1]);
  assert.equal(r.body.qubits, 2);
  const sent = ex.calls.find((c) => c.key === "POST /v1/run-qasm").body;
  assert.equal(sent.backend, "cirq");
  assert.ok(!/measure|creg/.test(sent.qasm));
  const bad = await app.call("POST", "/api/run", { source: { kind: "qasm", qasm: "garbage" } });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.code, "INVALID_QASM");
  assert.equal(bad.body.line, 1);
});

test("qbraid run: deviceId is forwarded and QBRAID_EXECUTION_URL is used", async (t) => {
  const primary = await fakeExecutor({ "POST /v1/run-qasm": () => qasmOk() });
  const qb = await fakeExecutor({
    "POST /v1/run-qasm": () => qasmOk({ backend: "qbraid", deviceId: "qbraid_sim", probabilities: null, countsSource: "qbraid" }),
  });
  const app = await appFor(fastEnv(primary.url, { QBRAID_EXECUTION_URL: qb.url }));
  t.after(async () => { await app.close(); await primary.close(); await qb.close(); });
  const r = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit: BELL }, backend: "qbraid", deviceId: "qbraid_sim" });
  assert.equal(r.status, 200);
  assert.equal(r.body.backend, "qbraid");
  assert.equal(r.body.deviceId, "qbraid_sim");
  assert.equal(r.body.probabilities, null);
  assert.equal(r.body.countsSource, "qbraid");
  assert.equal(primary.calls.filter((c) => c.key === "POST /v1/run-qasm").length, 0);
  const sent = qb.calls.find((c) => c.key === "POST /v1/run-qasm");
  assert.equal(sent.body.deviceId, "qbraid_sim");
  assert.equal(sent.headers["x-executor-token"], TOKEN);
});

test("executor errors map to the plan codes", async (t) => {
  const cases = [
    [429, "BUSY", 429, "EXECUTOR_BUSY"],
    [429, "QUOTA_EXCEEDED", 429, "QUOTA_EXCEEDED"],
    [504, "TIMEOUT", 504, "TIMEOUT"],
    [409, "BACKEND_UNAVAILABLE", 409, "BACKEND_UNAVAILABLE"],
    [422, "INVALID_QASM", 422, "INVALID_QASM"],
    [422, "TOO_MANY_QUBITS", 422, "TOO_MANY_QUBITS"],
    [422, "DEVICE_NOT_ALLOWED", 422, "DEVICE_NOT_ALLOWED"],
    [502, "BACKEND_ERROR", 502, "BACKEND_ERROR"],
    [403, "CODE_DISABLED", 503, "EXECUTOR_UNAVAILABLE"],
    [401, "UNAUTHORIZED", 502, "EXECUTOR_ERROR"],
    [503, "NOT_CONFIGURED", 502, "EXECUTOR_ERROR"],
    [400, "INVALID_REQUEST", 502, "EXECUTOR_ERROR"],
    [500, "SOMETHING_NEW", 502, "EXECUTOR_ERROR"],
  ];
  let current;
  const ex = await fakeExecutor({
    "POST /v1/run-qasm": () => ({ status: current[0], body: { error: `executor said ${current[1]} /secret/path`, code: current[1] } }),
    "POST /v1/run-code": () => ({ status: current[0], body: { error: `executor said ${current[1]}`, code: current[1] } }),
  });
  const app = await appFor(fastEnv(ex.url), { freshUserPerCall: true });
  t.after(async () => { await app.close(); await ex.close(); });
  const origError = console.error;
  console.error = () => {};
  t.after(() => { console.error = origError; });
  for (const c of cases) {
    current = c;
    for (const source of [{ kind: "circuit", circuit: BELL }, { kind: "python", framework: "qiskit", code: "x" }]) {
      const r = await app.call("POST", "/api/run", { source });
      assert.equal(r.status, c[2], `${c[1]} ${source.kind}`);
      assert.equal(r.body.code, c[3], `${c[1]} ${source.kind}`);
    }
  }
});

test("executor error detail is hidden for EXECUTOR_ERROR", async (t) => {
  const ex = await fakeExecutor({
    "POST /v1/run-qasm": () => ({ status: 500, body: { error: "boom at /srv/secret/path.py", code: "WHATEVER" } }),
  });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const origError = console.error;
  console.error = () => {};
  t.after(() => { console.error = origError; });
  const r = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit: BELL } });
  assert.equal(r.body.code, "EXECUTOR_ERROR");
  assert.ok(!JSON.stringify(r.body).includes("/srv/secret"));
});

test("unset executor URL is 503 EXECUTOR_NOT_CONFIGURED; null executor too", async (t) => {
  const unset = await appFor({});
  const none = await appFor(null);
  t.after(async () => { await unset.close(); await none.close(); });
  for (const app of [unset, none]) {
    for (const source of [{ kind: "circuit", circuit: BELL }, { kind: "python", framework: "qiskit", code: "x" }]) {
      const r = await app.call("POST", "/api/run", { source });
      assert.equal(r.status, 503);
      assert.equal(r.body.code, "EXECUTOR_NOT_CONFIGURED");
    }
    const cmp = await app.call("POST", "/api/run/compare", { source: { kind: "circuit", circuit: BELL }, backends: ["aer"] });
    assert.equal(cmp.status, 503);
    assert.equal(cmp.body.code, "EXECUTOR_NOT_CONFIGURED");
  }
});

test("wake-up: polls /health until the executor is up", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-code": () => codeOk() });
  ex.state.healthFailures = 3;
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const r = await app.call("POST", "/api/run", { source: { kind: "python", framework: "qiskit", code: "x" } });
  assert.equal(r.status, 200);
  assert.equal(ex.state.healthCalls, 4);
});

test("wake-up: executor that never wakes is 503 EXECUTOR_UNAVAILABLE after the timeout", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-code": () => codeOk() });
  ex.state.healthFailures = 1e9;
  const app = await appFor(fastEnv(ex.url, { EXECUTION_WAKE_TIMEOUT_MS: "150" }));
  t.after(async () => { await app.close(); await ex.close(); });
  const t0 = Date.now();
  const r = await app.call("POST", "/api/run", { source: { kind: "python", framework: "qiskit", code: "x" } });
  assert.equal(r.status, 503);
  assert.equal(r.body.code, "EXECUTOR_UNAVAILABLE");
  assert.ok(Date.now() - t0 < 3000);
  assert.equal(ex.calls.filter((c) => c.key === "POST /v1/run-code").length, 0);
});

test("executor that is down is 503 EXECUTOR_UNAVAILABLE", async (t) => {
  const ex = await fakeExecutor();
  const url = ex.url;
  await ex.close();
  const app = await appFor(fastEnv(url, { EXECUTION_WAKE_TIMEOUT_MS: "100" }));
  t.after(app.close);
  const r = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit: BELL } });
  assert.equal(r.status, 503);
  assert.equal(r.body.code, "EXECUTOR_UNAVAILABLE");
});

test("compare: agreement from exact probabilities, qbraid excluded", async (t) => {
  const probs = {
    aer: [0.5, 0, 0, 0.5],
    cirq: [0.5, 0, 0, 0.5],
    pennylane: [0.4, 0.1, 0, 0.5],
    qbraid: null,
  };
  const seeds = [];
  const ex = await fakeExecutor({
    "POST /v1/run-qasm": (body) => {
      seeds.push(body.seed);
      return qasmOk({
        backend: body.backend, probabilities: probs[body.backend],
        countsSource: body.backend === "qbraid" ? "qbraid" : "simulator",
        deviceId: body.backend === "qbraid" ? body.deviceId : null,
      });
    },
  });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const r = await app.call("POST", "/api/run/compare", {
    source: { kind: "circuit", circuit: BELL }, backends: ["aer", "cirq", "pennylane", "qbraid"], deviceId: "sim",
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.qubits, 2);
  assert.deepEqual(r.body.results.map((x) => [x.backend, x.ok]), [["aer", true], ["cirq", true], ["pennylane", true], ["qbraid", true]]);
  assert.equal(r.body.results[0].result.kind, "circuit");
  const pairs = r.body.agreement.pairs;
  assert.deepEqual(pairs.map((p) => `${p.a}-${p.b}`), ["aer-cirq", "aer-pennylane", "cirq-pennylane"]);
  assert.ok(Math.abs(pairs[0].tvd) < 1e-12);
  assert.ok(Math.abs(pairs[1].tvd - 0.1) < 1e-12);
  assert.ok(Math.abs(pairs[2].tvd - 0.1) < 1e-12);
  assert.ok(Math.abs(r.body.agreement.maxTvd - 0.1) < 1e-12);
  assert.equal(seeds.length, 4);
  assert.ok(seeds.every((s) => s === seeds[0] && Number.isInteger(s)), "one shared seed");
});

test("compare: one failing backend does not fail the request; no pairs gives null maxTvd", async (t) => {
  const ex = await fakeExecutor({
    "POST /v1/run-qasm": (body) => (body.backend === "cirq"
      ? { status: 409, body: { error: "cirq not installed", code: "BACKEND_UNAVAILABLE" } }
      : qasmOk({ backend: body.backend })),
  });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const r = await app.call("POST", "/api/run/compare", { source: { kind: "circuit", circuit: BELL }, backends: ["aer", "cirq"], seed: 3 });
  assert.equal(r.status, 200);
  assert.equal(r.body.results[0].ok, true);
  assert.equal(r.body.results[1].ok, false);
  assert.equal(r.body.results[1].backend, "cirq");
  assert.equal(r.body.results[1].error.code, "BACKEND_UNAVAILABLE");
  assert.equal(typeof r.body.results[1].error.error, "string");
  assert.deepEqual(r.body.agreement, { pairs: [], maxTvd: null });
  assert.ok(ex.calls.filter((c) => c.key === "POST /v1/run-qasm").every((c) => c.body.seed === 3));
});

test("compare: validation", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-qasm": () => qasmOk() });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const src = { kind: "circuit", circuit: BELL };
  const bad = [
    { source: src },
    { source: src, backends: [] },
    { source: src, backends: ["aer", "aer"] },
    { source: src, backends: ["aer", "cirq", "pennylane", "qbraid", "aer"] },
    { source: src, backends: ["ibm"] },
    { source: { kind: "python", framework: "qiskit", code: "x" }, backends: ["aer"] },
    { source: src, backends: "aer" },
    { source: src, backends: ["aer"], shots: 0 },
  ];
  for (const body of bad) {
    const r = await app.call("POST", "/api/run/compare", body);
    assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80));
    assert.equal(r.body.code, "INVALID_REQUEST");
  }
  assert.equal(ex.calls.length, 0);
});

test("backends: public, passes the executor list through with reachable true", async (t) => {
  const list = [
    { id: "aer", label: "Qiskit Aer", framework: "qiskit", available: true, reason: null, devices: [] },
    { id: "pennylane", label: "PennyLane", framework: "pennylane", available: true, reason: null, devices: [] },
    { id: "cirq", label: "Cirq", framework: "cirq", available: false, reason: "cirq missing", devices: [] },
    { id: "qbraid", label: "qBraid", framework: "qbraid", available: true, reason: null, devices: [{ id: "d1", name: "Sim" }] },
  ];
  const ex = await fakeExecutor({ "GET /v1/backends": () => ({ status: 200, body: { backends: list } }) });
  const app = await appFor(fastEnv(ex.url));
  t.after(async () => { await app.close(); await ex.close(); });
  const r = await app.call("GET", "/api/run/backends", undefined, null);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.executor, { configured: true, reachable: true });
  assert.deepEqual(r.body.backends, list);
  const call = ex.calls.find((c) => c.key === "GET /v1/backends");
  assert.equal(call.headers["x-executor-token"], TOKEN);
  assert.ok(!ex.calls.some((c) => c.key === "GET /health"), "no wake-up wait for backends");
});

test("backends: unreachable executor gives the four ids, all available false", async (t) => {
  const ex = await fakeExecutor();
  const url = ex.url;
  await ex.close();
  const app = await appFor(fastEnv(url));
  t.after(app.close);
  const r = await app.call("GET", "/api/run/backends", undefined, null);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.executor, { configured: true, reachable: false });
  assert.deepEqual(r.body.backends.map((b) => b.id), ["aer", "pennylane", "cirq", "qbraid"]);
  for (const b of r.body.backends) {
    assert.equal(b.available, false);
    assert.equal(typeof b.reason, "string");
    assert.deepEqual(b.devices, []);
    assert.equal(typeof b.label, "string");
  }
});

test("backends: executor error status counts as unreachable; unset URL is not configured", async (t) => {
  const ex = await fakeExecutor({ "GET /v1/backends": () => ({ status: 401, body: { error: "no", code: "UNAUTHORIZED" } }) });
  const bad = await appFor(fastEnv(ex.url));
  const unset = await appFor({});
  const none = await appFor(null);
  t.after(async () => { await bad.close(); await unset.close(); await none.close(); await ex.close(); });
  const b = await bad.call("GET", "/api/run/backends", undefined, null);
  assert.deepEqual(b.body.executor, { configured: true, reachable: false });
  assert.ok(b.body.backends.every((x) => !x.available));
  for (const app of [unset, none]) {
    const r = await app.call("GET", "/api/run/backends", undefined, null);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.executor, { configured: false, reachable: false });
    assert.deepEqual(r.body.backends.map((x) => x.id), ["aer", "pennylane", "cirq", "qbraid"]);
    assert.ok(r.body.backends.every((x) => x.available === false && /not configured/i.test(x.reason)));
  }
});

test("backends: slow executor is cut off at the 5 s limit path (env override) and reported unreachable", async (t) => {
  const server = http.createServer(() => { /* never answers */ });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const app = await appFor(fastEnv(url, { EXECUTION_BACKENDS_TIMEOUT_MS: "100" }));
  t.after(async () => { await app.close(); server.closeAllConnections?.(); await new Promise((r) => server.close(r)); });
  const t0 = Date.now();
  const r = await app.call("GET", "/api/run/backends", undefined, null);
  assert.equal(r.body.executor.reachable, false);
  assert.ok(Date.now() - t0 < 3000);
});

// ---- b09.2 ---------------------------------------------------------------

test("executor body that stalls after headers is cut off at the request timeout (b04-A4)", async (t) => {
  const server = http.createServer((req, res) => {
    if (req.url === "/health") { res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"status":"ok"}'); return; }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.write('{"counts":'); // headers sent, body never finishes
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const app = await appFor(fastEnv(url, { EXECUTION_REQUEST_TIMEOUT_MS: "150" }));
  t.after(async () => { await app.close(); server.closeAllConnections?.(); await new Promise((r) => server.close(r)); });
  const t0 = Date.now();
  const r = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit: BELL } });
  assert.equal(r.status, 504);
  assert.equal(r.body.code, "TIMEOUT");
  assert.ok(Date.now() - t0 < 3000);
});

test("compare: after EXECUTOR_UNAVAILABLE the remaining backends fail fast without calling the executor (b04-A5)", async (t) => {
  let runs = 0;
  const ex = await fakeExecutor({
    "POST /v1/run-qasm": () => { runs++; return { status: 200, body: {} }; },
  });
  const exApp = await appFor(fastEnv(ex.url));
  // Executor stub that throws EXECUTOR_UNAVAILABLE on the first call and counts every call.
  const { HttpError, CODES } = require("../lib/http");
  let calls = 0;
  const executor = { runQasm: async () => { calls++; throw new HttpError(CODES.EXECUTOR_UNAVAILABLE, "down"); } };
  const router = createRouter(routes, { authenticate: async () => ({ id: "u-x", role: "learner" }), store: null, supabase: null, executor });
  const server = http.createServer(async (req, res) => { if (!(await router(req, res))) { res.writeHead(418); res.end(); } });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(async () => { await exApp.close(); await ex.close(); await new Promise((r) => { server.closeAllConnections?.(); server.close(r); }); });
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/run/compare`, {
    method: "POST",
    headers: { Authorization: "Bearer good", "Content-Type": "application/json" },
    body: JSON.stringify({ source: { kind: "circuit", circuit: BELL }, backends: ["aer", "pennylane", "cirq"] }),
  });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(calls, 1);
  assert.equal(runs, 0);
  assert.deepEqual(body.results.map((r) => r.ok), [false, false, false]);
  assert.ok(body.results.every((r) => r.error.code === "EXECUTOR_UNAVAILABLE"));
});

function memStore(limitUsed) {
  const days = [];
  return {
    days,
    async bumpQbraidUsage(day, limit) { days.push([day, limit]); return !limitUsed; },
  };
}

test("qbraid run: cap reached is 429 QUOTA_EXCEEDED before the executor is called (b02-A4)", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-qasm": () => qasmOk({ backend: "qbraid" }) });
  const store = memStore(true);
  const app = await appFor(fastEnv(ex.url), { store });
  t.after(async () => { await app.close(); await ex.close(); });
  const r = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit: BELL }, backend: "qbraid" });
  assert.equal(r.status, 429);
  assert.equal(r.body.code, "QUOTA_EXCEEDED");
  assert.equal(ex.calls.filter((c) => c.key === "POST /v1/run-qasm").length, 0);
  assert.match(store.days[0][0], /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(store.days[0][0], new Date().toISOString().slice(0, 10));
  assert.equal(store.days[0][1], 50);
});

test("qbraid run: under the cap runs; QBRAID_DAILY_JOB_CAP overrides; aer never touches the store", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-qasm": (b) => qasmOk({ backend: b.backend }) });
  const store = memStore(false);
  const prev = process.env.QBRAID_DAILY_JOB_CAP;
  process.env.QBRAID_DAILY_JOB_CAP = "7";
  const app = await appFor(fastEnv(ex.url), { store });
  t.after(async () => {
    if (prev === undefined) delete process.env.QBRAID_DAILY_JOB_CAP; else process.env.QBRAID_DAILY_JOB_CAP = prev;
    await app.close(); await ex.close();
  });
  const q = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit: BELL }, backend: "qbraid" });
  assert.equal(q.status, 200);
  assert.equal(store.days.length, 1);
  assert.equal(store.days[0][1], 7);
  const a = await app.call("POST", "/api/run", { source: { kind: "circuit", circuit: BELL }, backend: "aer" });
  assert.equal(a.status, 200);
  assert.equal(store.days.length, 1);
});

test("compare: qbraid entry is cap-checked once; capped is 429; without qbraid no check", async (t) => {
  const ex = await fakeExecutor({ "POST /v1/run-qasm": (b) => qasmOk({ backend: b.backend }) });
  const capped = memStore(true);
  const open = memStore(false);
  const app1 = await appFor(fastEnv(ex.url), { store: capped });
  const app2 = await appFor(fastEnv(ex.url), { store: open });
  t.after(async () => { await app1.close(); await app2.close(); await ex.close(); });
  const src = { kind: "circuit", circuit: BELL };
  const r1 = await app1.call("POST", "/api/run/compare", { source: src, backends: ["aer", "qbraid"] });
  assert.equal(r1.status, 429);
  assert.equal(r1.body.code, "QUOTA_EXCEEDED");
  assert.equal(ex.calls.filter((c) => c.key === "POST /v1/run-qasm").length, 0);
  const r2 = await app2.call("POST", "/api/run/compare", { source: src, backends: ["aer", "qbraid"] });
  assert.equal(r2.status, 200);
  assert.equal(open.days.length, 1);
  await app2.call("POST", "/api/run/compare", { source: src, backends: ["aer"] });
  assert.equal(open.days.length, 1);
});
