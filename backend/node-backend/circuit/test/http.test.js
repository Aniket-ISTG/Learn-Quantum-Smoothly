const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");

const root = path.join(__dirname, "..", "..");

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
  child = spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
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

const post = (body) =>
  fetch(`${base}/api/circuit/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });

test("200 Bell with CORS header", async () => {
  const res = await post(JSON.stringify({ circuit: { cols: [["H"], ["•", "X"]] } }));
  assert.equal(res.status, 200);
  assert.ok(res.headers.get("access-control-allow-origin"));
  const body = await res.json();
  assert.equal(body.qubits, 2);
  assert.ok(Math.abs(body.probabilities[3] - 0.5) < 1e-9);
});

test("400 INVALID_JSON", async () => {
  const res = await post("{not json");
  assert.equal(res.status, 400);
  assert.equal((await res.json()).code, "INVALID_JSON");
});

test("422 UNKNOWN_GATE", async () => {
  const res = await post(JSON.stringify({ circuit: { cols: [["Nope"]] } }));
  assert.equal(res.status, 422);
  assert.equal((await res.json()).code, "UNKNOWN_GATE");
});
