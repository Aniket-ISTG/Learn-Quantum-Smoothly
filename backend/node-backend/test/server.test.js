const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");

const root = path.join(__dirname, "..");

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

let child;
let base;

test.before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  const env = { ...process.env, PORT: String(port), LQS_SKIP_ENV_FILE: "1" };
  for (const k of [
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "EXECUTION_SERVICE_URL",
    "QBRAID_EXECUTION_URL",
    "EXECUTOR_TOKEN",
  ]) {
    delete env[k];
  }
  child = spawn(process.execPath, ["server.js"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("server did not start")), 10000);
    child.once("exit", (c) => reject(new Error(`server exited early (${c})`)));
    child.stdout.on("data", (d) => {
      if (d.toString().includes("running on port")) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
});

test.after(() => {
  if (child) child.kill();
});

const post = (p, body) =>
  fetch(`${base}${p}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const bell = { cols: [["H"], ["•", "X"]] };

test("quizzes list has 12", async () => {
  const res = await fetch(`${base}/api/quizzes`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).quizzes.length, 12);
});

test("export of Bell is 200", async () => {
  const res = await post("/api/circuit/export", { circuit: bell });
  assert.equal(res.status, 200);
  assert.match((await res.json()).qasm, /OPENQASM/);
});

test("POST /api/run is 503 DATA_NOT_CONFIGURED", async () => {
  const res = await post("/api/run", { source: { kind: "qasm", qasm: "OPENQASM 2.0;" } });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, "DATA_NOT_CONFIGURED");
});

test("backends shows configured false", async () => {
  const res = await fetch(`${base}/api/run/backends`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).executor.configured, false);
});

test("simulate still 200", async () => {
  const res = await post("/api/circuit/simulate", { circuit: bell });
  assert.equal(res.status, 200);
});

test("health reports dataConfigured false", async () => {
  const res = await fetch(`${base}/health`);
  const body = await res.json();
  assert.equal(body.dataConfigured, false);
});

test("unknown route is 404", async () => {
  const res = await fetch(`${base}/api/nope`);
  assert.equal(res.status, 404);
});
