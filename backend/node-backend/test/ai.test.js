const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createRouter } = require("../lib/router");
const { createMemoryStore } = require("../lib/store-memory");
const { recommend } = require("../ai/recommend");
const { debugHelp } = require("../ai/debug");
const { validateCircuit } = require("../ai/circuit-analysis");
const aiRoutes = require("../routes/ai").routes;

const analytics = {
  modules: [],
  totals: { lessonsCompleted: 3, quizAverage: 0.6, challengesPassed: 1 },
  weakModules: ["gates", "grover"],
  nextModule: "qubits",
  recent: [],
  streakDays: 2,
};

test("recommend drops unknown modules, nulls mismatched lessonId, caps at 5", async () => {
  const items = [
    { moduleId: "nope", lessonId: null, title: "x", reason: "r", priority: "high", action: "a" },
    { moduleId: "gates", lessonId: "grover/amplitude-amplification", title: "G", reason: "r", priority: "high", action: "a" },
    { moduleId: "grover", lessonId: "grover/amplitude-amplification", title: "Gr", reason: "r", priority: "weird", action: "a" },
    ...Array.from({ length: 8 }, () => ({ moduleId: "qft", title: "Q", reason: "r", priority: "low", action: "a" })),
  ];
  const out = await recommend(analytics, {}, async () => ({ summary: "S", recommendations: items }));
  assert.equal(out.source, "ai");
  assert.equal(out.recommendations.length, 5);
  assert.ok(out.recommendations.every((r) => r.moduleId !== "nope"));
  assert.equal(out.recommendations[0].moduleId, "gates");
  assert.equal(out.recommendations[0].lessonId, null);
  assert.equal(out.recommendations[1].lessonId, "grover/amplitude-amplification");
  assert.equal(out.recommendations[1].priority, "medium");
  assert.deepEqual(out.basedOn.weakModules, ["gates", "grover"]);
  assert.equal(out.basedOn.quizAverage, 0.6);
});

test("recommend falls back to rules when generator throws or returns nothing usable", async () => {
  for (const gen of [async () => { throw new Error("boom"); }, async () => ({ recommendations: [{ moduleId: "zzz" }] })]) {
    const out = await recommend(analytics, {}, gen);
    assert.equal(out.source, "rules");
    assert.deepEqual(out.recommendations.map((r) => r.moduleId), ["gates", "grover", "qubits"]);
    assert.equal(out.recommendations[0].priority, "high");
    assert.equal(out.recommendations[0].title, "Retake the Quantum Gates quiz");
    assert.equal(out.recommendations[2].priority, "medium");
  }
});

test("recommend prompt carries no email or user id", async () => {
  let seen = "";
  await recommend({ ...analytics, email: "a@b.c", userId: "u-1" }, { note: "hi" }, async (s, p) => { seen = s + p; return {}; });
  assert.ok(!seen.includes("a@b.c") && !seen.includes("u-1"));
});

test("debug fallbacks", async () => {
  const fail = async () => { throw new Error("x"); };
  const mnf = await debugHelp({ code: "import foo", framework: "qiskit", run: { stderr: "Traceback\nModuleNotFoundError: No module named 'foo'" } }, fail);
  assert.equal(mnf.source, "rules");
  assert.match(mnf.likelyCause + mnf.summary, /qiskit-aer/);
  const syn = await debugHelp({
    code: "x=(", framework: "qiskit",
    run: { stderr: 'File "/tmp/a/main.py", line 7\n    x=(\nSyntaxError: invalid syntax' },
  }, fail);
  assert.equal(syn.line, 7);
  assert.match(syn.summary + syn.likelyCause, /line 7/);
  const to = await debugHelp({ code: "while 1: pass", framework: "cirq", run: { stderr: "", timedOut: true } }, fail);
  assert.match(to.likelyCause, /loop|shots/);
  assert.ok(Array.isArray(to.fixes) && Array.isArray(to.concepts));
});

test("debug uses the model when it answers", async () => {
  const out = await debugHelp({ code: "c", framework: "qiskit", run: { stderr: "e" } }, async () => ({
    summary: "S", likelyCause: "L", line: 3, fixes: [{ description: "d", code: "print(1)" }, { nope: 1 }], concepts: ["a", 4],
  }));
  assert.equal(out.source, "ai");
  assert.equal(out.line, 3);
  assert.deepEqual(out.concepts, ["a"]);
  assert.equal(out.fixes[0].code, "print(1)");
});

test("validateCircuit with cols", () => {
  const bad = validateCircuit({ cols: [["Nope"]] });
  assert.equal(bad.length, 1);
  assert.equal(bad[0].severity, "high");
  assert.deepEqual(validateCircuit({ cols: [["H"]] }), []);
  assert.equal(validateCircuit({ qubits: 2, moments: [[{ type: "H", target: 5 }]] }).length, 1);
});

async function setup(generateJson) {
  const tokens = { t: { id: "u1", email: "a@b.c", displayName: "A", role: "learner" } };
  const store = createMemoryStore({ profiles: Object.values(tokens) });
  const authenticate = async (req) => tokens[(req.headers.authorization || "").replace("Bearer ", "")] || null;
  const router = createRouter(aiRoutes, { authenticate, store, supabase: null, executor: null, generateJson });
  const server = http.createServer(async (req, res) => { if (!(await router(req, res))) { res.writeHead(418); res.end(); } });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, body, tok = "t") => {
    const res = await fetch(base + path, { method: "POST", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  return { post, close: () => new Promise((r) => server.close(r)) };
}

test("routes: recommendations and debug never 500 on AI failure", async (t) => {
  const s = await setup(async () => { throw new Error("down"); });
  t.after(s.close);
  const r = await s.post("/api/ai/recommendations", {});
  assert.equal(r.status, 200);
  assert.equal(r.body.source, "rules");
  assert.equal((await s.post("/api/ai/recommendations", {}, "bad")).status, 401);
  assert.equal((await s.post("/api/ai/recommendations", { note: "x".repeat(1001) })).status, 400);
  const d = await s.post("/api/ai/debug", { code: "x", framework: "qiskit", run: { stderr: "SyntaxError: bad", timedOut: false } });
  assert.equal(d.status, 200);
  assert.equal(d.body.source, "rules");
  assert.equal((await s.post("/api/ai/debug", { code: "x", framework: "nope", run: { stderr: "" } })).status, 400);
  assert.equal((await s.post("/api/ai/debug", { code: "x", framework: "qiskit" })).status, 400);
});

test("routes: no generateJson configured falls back to rules", async (t) => {
  const s = await setup(undefined);
  t.after(s.close);
  const r = await s.post("/api/ai/recommendations", {});
  assert.equal(r.status, 200);
  assert.equal(r.body.source, "rules");
});
