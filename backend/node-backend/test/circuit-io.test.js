const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createRouter } = require("../lib/router");
const { routes } = require("../routes/circuit-io");

async function setup() {
  const router = createRouter(routes, { authenticate: async () => null, store: null, supabase: null, executor: null });
  const server = http.createServer(async (req, res) => {
    if (!(await router(req, res))) { res.writeHead(418); res.end("unhandled"); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, body, raw) => {
    const res = await fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: raw !== undefined ? raw : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { call, close: () => new Promise((r) => server.close(r)) };
}

const BELL = { cols: [["H"], ["•", "X"], ["Measure", "Measure"]] };

test("both routes are public and use the public rate", () => {
  for (const r of routes) {
    assert.equal(r.method, "POST");
    assert.equal(r.auth, "none");
    assert.equal(r.rate, 60);
  }
  assert.deepEqual(routes.map((r) => r.path).sort(), ["/api/circuit/export", "/api/circuit/import"]);
});

test("export: Bell circuit gives qasm, three code snippets, measuredWires", async (t) => {
  const s = await setup();
  t.after(s.close);
  const r = await s.call("/api/circuit/export", { circuit: BELL });
  assert.equal(r.status, 200);
  assert.equal(r.body.qubits, 2);
  assert.match(r.body.qasm, /^OPENQASM 2\.0;/);
  assert.match(r.body.qasm, /h q\[0\];\ncx q\[0\],q\[1\];/);
  assert.match(r.body.qasm, /creg c\[2\];/);
  assert.match(r.body.qasm, /measure q\[0\] -> c\[0\];/);
  assert.deepEqual(r.body.measuredWires, [0, 1]);
  assert.deepEqual(r.body.warnings, []);
  assert.deepEqual(Object.keys(r.body.code).sort(), ["cirq", "pennylane", "qiskit"]);
  assert.match(r.body.code.qiskit, /QuantumCircuit/);
  assert.match(r.body.code.cirq, /cirq/);
  assert.match(r.body.code.pennylane, /qml\./);
});

test("export: qubits widens the register", async (t) => {
  const s = await setup();
  t.after(s.close);
  const r = await s.call("/api/circuit/export", { circuit: { cols: [["H"]] }, qubits: 3 });
  assert.equal(r.status, 200);
  assert.equal(r.body.qubits, 3);
  assert.match(r.body.qasm, /qreg q\[3\];/);
  assert.deepEqual(r.body.measuredWires, []);
});

test("export: unsupported gate is 422 with col and wire", async (t) => {
  const s = await setup();
  t.after(s.close);
  const r = await s.call("/api/circuit/export", { circuit: { cols: [["H"], [1, "inc2"]] } });
  assert.equal(r.status, 422);
  assert.equal(r.body.code, "UNSUPPORTED_GATE");
  assert.equal(r.body.col, 1);
  assert.equal(typeof r.body.wire, "number");
});

test("export: engine errors pass through, bad bodies are 400", async (t) => {
  const s = await setup();
  t.after(s.close);
  const unknown = await s.call("/api/circuit/export", { circuit: { cols: [["Nope"]] } });
  assert.equal(unknown.status, 422);
  assert.equal(unknown.body.code, "UNKNOWN_GATE");
  const tooMany = await s.call("/api/circuit/export", { circuit: { cols: [] }, qubits: 11 });
  assert.equal(tooMany.status, 422);
  assert.equal(tooMany.body.code, "TOO_MANY_QUBITS");
  const missing = await s.call("/api/circuit/export", {});
  assert.equal(missing.status, 400);
  assert.equal(missing.body.code, "INVALID_REQUEST");
  const notJson = await s.call("/api/circuit/export", undefined, "{nope");
  assert.equal(notJson.status, 400);
  assert.equal(notJson.body.code, "INVALID_JSON");
});

const QASM = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\ncreg c[2];\nh q[0];\ncx q[0],q[1];\nmeasure q -> c;\n';

test("import: Bell qasm gives the Quirk circuit", async (t) => {
  const s = await setup();
  t.after(s.close);
  const r = await s.call("/api/circuit/import", { qasm: QASM });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.circuit, BELL);
  assert.equal(r.body.qubits, 2);
  assert.deepEqual(r.body.warnings, []);
});

test("import: error codes carry the line", async (t) => {
  const s = await setup();
  t.after(s.close);
  const bad = await s.call("/api/circuit/import", { qasm: "garbage" });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.code, "INVALID_QASM");
  assert.equal(bad.body.line, 1);
  const unsupported = await s.call("/api/circuit/import", {
    qasm: 'OPENQASM 2.0;\nqreg q[1];\nreset q[0];\n',
  });
  assert.equal(unsupported.status, 422);
  assert.equal(unsupported.body.code, "UNSUPPORTED_QASM");
  assert.equal(unsupported.body.line, 3);
  const big = await s.call("/api/circuit/import", { qasm: 'OPENQASM 2.0;\nqreg q[11];\n' });
  assert.equal(big.status, 422);
  assert.equal(big.body.code, "TOO_MANY_QUBITS");
});

test("import: qasm must be a string within 200000 bytes", async (t) => {
  const s = await setup();
  t.after(s.close);
  for (const body of [{}, { qasm: 5 }, { qasm: "" }, { qasm: "x".repeat(200001) }, []]) {
    const r = await s.call("/api/circuit/import", body);
    assert.equal(r.status, 400, JSON.stringify(body).slice(0, 40));
    assert.equal(r.body.code, "INVALID_REQUEST");
  }
});

test("export then import round trips the circuit", async (t) => {
  const s = await setup();
  t.after(s.close);
  const circuit = { cols: [["H"], ["•", "X"], [1, { id: "Rzft", arg: "pi/4" }]] };
  const ex = await s.call("/api/circuit/export", { circuit });
  assert.equal(ex.status, 200);
  const im = await s.call("/api/circuit/import", { qasm: ex.body.qasm });
  assert.equal(im.status, 200);
  assert.equal(im.body.qubits, 2);
  const again = await s.call("/api/circuit/export", { circuit: im.body.circuit, qubits: im.body.qubits });
  assert.equal(again.body.qasm, ex.body.qasm);
});
