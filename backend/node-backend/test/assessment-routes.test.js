const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { createRouter } = require("../lib/router");
const { createMemoryStore } = require("../lib/store-memory");
const { GRADER_VERSION, MODULE_IDS } = require("../lib/types");
const { QUIZZES } = require("../content/quizzes");
const { CHALLENGES } = require("../content/challenges");
const quizRoutes = require("../routes/quizzes").routes;
const challengeRoutes = require("../routes/challenges").routes;

const TOKENS = {
  tok_a: { id: "u-ann", role: "learner" },
  tok_b: { id: "u-bob", role: "learner" },
  tok_rate: { id: "u-rate", role: "learner" },
};
const FORBIDDEN_KEYS = ["answer", "explanation", "solution", "expected", "tolerance"];

function keysDeep(v, out = new Set()) {
  if (Array.isArray(v)) v.forEach((x) => keysDeep(x, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { out.add(k); keysDeep(x, out); }
  return out;
}

async function setup(deps = {}) {
  const store = createMemoryStore({ profiles: Object.values(TOKENS) });
  const authenticate = async (req) => TOKENS[(req.headers.authorization || "").replace("Bearer ", "")] || null;
  const router = createRouter([...quizRoutes, ...challengeRoutes], { authenticate, store, supabase: null, executor: null, ...deps });
  const server = http.createServer(async (req, res) => {
    if (!(await router(req, res))) { res.writeHead(418); res.end("unhandled"); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, tok, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(tok ? { Authorization: `Bearer ${tok}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { store, call, close: () => new Promise((r) => server.close(r)) };
}

function correctAnswers(quiz) {
  return Object.fromEntries(quiz.questions.map((q) => [q.id, q.answer]));
}

test("quiz list and detail leak no answer material", async (t) => {
  const s = await setup();
  t.after(s.close);
  const list = await s.call("GET", "/api/quizzes");
  assert.equal(list.status, 200);
  assert.equal(list.body.quizzes.length, QUIZZES.length);
  assert.deepEqual(list.body.quizzes.map((q) => q.id), MODULE_IDS.filter((m) => QUIZZES.some((q) => q.id === m)));
  assert.equal(list.body.quizzes[0].questionCount, 5);
  for (const q of QUIZZES) {
    const d = await s.call("GET", `/api/quizzes/${q.id}`);
    assert.equal(d.status, 200);
    assert.equal(d.body.quiz.questions.length, q.questions.length);
    const keys = keysDeep(d.body);
    for (const k of FORBIDDEN_KEYS) assert.ok(!keys.has(k), `${q.id} leaks ${k}`);
  }
  for (const k of FORBIDDEN_KEYS) assert.ok(!keysDeep(list.body).has(k));
});

test("unknown quiz and challenge ids are 404", async (t) => {
  const s = await setup();
  t.after(s.close);
  assert.equal((await s.call("GET", "/api/quizzes/nope")).status, 404);
  assert.equal((await s.call("GET", "/api/challenges/nope")).status, 404);
  assert.equal((await s.call("POST", "/api/quizzes/nope/attempts", "tok_a", { answers: {} })).status, 404);
  assert.equal((await s.call("POST", "/api/challenges/nope/submissions", "tok_a", { kind: "circuit", circuit: { cols: [] } })).status, 404);
});

test("quiz attempt needs a user, grades, and stores under the caller only", async (t) => {
  const s = await setup();
  t.after(s.close);
  const quiz = QUIZZES[0];
  const anon = await s.call("POST", `/api/quizzes/${quiz.id}/attempts`, null, { answers: {} });
  assert.equal(anon.status, 401);
  assert.equal((await s.store.listQuizAttempts("u-ann")).length, 0);

  const r = await s.call("POST", `/api/quizzes/${quiz.id}/attempts`, "tok_a", { answers: correctAnswers(quiz) });
  assert.equal(r.status, 200);
  assert.equal(r.body.score, 1);
  assert.equal(r.body.correct, r.body.total);
  assert.ok(r.body.attemptId);
  assert.ok(r.body.results.every((x) => x.correct && typeof x.explanation === "string"));
  assert.ok(!keysDeep(r.body).has("answer"));

  const mine = await s.store.listQuizAttempts("u-ann");
  assert.equal(mine.length, 1);
  assert.equal(mine[0].id, r.body.attemptId);
  assert.equal(mine[0].quizId, quiz.id);
  assert.equal(mine[0].moduleId, quiz.moduleId);
  assert.equal(mine[0].graderVersion, GRADER_VERSION);
  assert.equal((await s.store.listQuizAttempts("u-bob")).length, 0);

  const bad = await s.call("POST", `/api/quizzes/${quiz.id}/attempts`, "tok_a", { answers: { q1: 12345678, q2: "zzz" } });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.code, "INVALID_REQUEST");
  assert.equal((await s.store.listQuizAttempts("u-ann")).length, 1);
});

test("quiz attempt without a store is 503", async (t) => {
  const s = await setup({ store: null });
  t.after(s.close);
  const r = await s.call("POST", `/api/quizzes/${QUIZZES[0].id}/attempts`, "tok_a", { answers: {} });
  assert.equal(r.status, 503);
  assert.equal(r.body.code, "DATA_NOT_CONFIGURED");
});

test("challenge list and detail leak no hidden material", async (t) => {
  const s = await setup();
  t.after(s.close);
  const list = await s.call("GET", "/api/challenges");
  assert.equal(list.status, 200);
  assert.equal(list.body.challenges.length, CHALLENGES.length);
  for (const k of FORBIDDEN_KEYS) assert.ok(!keysDeep(list.body).has(k));
  for (const ch of CHALLENGES) {
    const d = await s.call("GET", `/api/challenges/${ch.id}`);
    assert.equal(d.status, 200);
    const keys = keysDeep(d.body);
    for (const k of FORBIDDEN_KEYS) assert.ok(!keys.has(k), `${ch.id} leaks ${k}`);
    assert.ok(!keys.has("cases"));
    const vis = ch.cases.find((c) => c.visible);
    assert.deepEqual(d.body.challenge.visibleParams, vis.params);
    const text = JSON.stringify(d.body);
    for (const c of ch.cases.filter((x) => !x.visible)) {
      if (JSON.stringify(c.params) !== JSON.stringify(vis.params)) assert.ok(!text.includes(JSON.stringify(c.params)), `${ch.id} leaks ${c.id}`);
    }
  }
});

test("circuit submission needs a user, is graded and stored under the caller only", async (t) => {
  const s = await setup();
  t.after(s.close);
  const ch = CHALLENGES.find((c) => c.id === "bell-phi-plus");
  const vis = ch.cases.find((c) => c.visible);
  const solution = ch.solution(vis.params);
  const body = { kind: "circuit", circuit: solution };

  assert.equal((await s.call("POST", `/api/challenges/${ch.id}/submissions`, null, body)).status, 401);
  assert.equal((await s.store.listSubmissions("u-ann")).length, 0);

  const ok = await s.call("POST", `/api/challenges/${ch.id}/submissions`, "tok_a", body);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.passed, true);
  assert.equal(ok.body.score, 1);
  assert.ok(ok.body.submissionId);
  assert.equal(ok.body.run, null);
  assert.equal(ok.body.cases.length, 1);

  const bad = await s.call("POST", `/api/challenges/${ch.id}/submissions`, "tok_a", { kind: "circuit", circuit: { cols: [] } });
  assert.equal(bad.status, 200);
  assert.equal(bad.body.passed, false);
  assert.ok(!keysDeep(bad.body).has("expected"));

  const mine = await s.store.listSubmissions("u-ann");
  assert.equal(mine.length, 2);
  const row = mine.find((r) => r.id === ok.body.submissionId);
  assert.equal(row.userId, "u-ann");
  assert.equal(row.challengeId, ch.id);
  assert.equal(row.moduleId, ch.moduleId);
  assert.equal(row.kind, "circuit");
  assert.equal(row.passed, true);
  assert.equal(row.graderVersion, GRADER_VERSION);
  assert.deepEqual(row.versions, { engine: "node-circuit" });
  assert.equal(row.sourceHash, crypto.createHash("sha256").update(JSON.stringify(solution)).digest("hex"));
  assert.equal((await s.store.listSubmissions("u-bob")).length, 0);

  const invalid = await s.call("POST", `/api/challenges/${ch.id}/submissions`, "tok_a", { kind: "nope" });
  assert.equal(invalid.status, 400);
  assert.equal((await s.store.listSubmissions("u-ann")).length, 2);
});

test("code submission uses the executor and stores a source hash", async (t) => {
  const calls = [];
  const executor = {
    runCode: async (req) => {
      calls.push(req);
      return { ok: false, exitCode: 1, stdout: "", stderr: "boom", truncated: false, timedOut: false, durationMs: 5, error: { type: "NameError", message: "x", line: 1 }, circuits: [] };
    },
  };
  const s = await setup({ executor });
  t.after(s.close);
  const ch = CHALLENGES.find((c) => c.kinds.includes("code"));
  const code = "def build(**p):\n    return x\n";
  const r = await s.call("POST", `/api/challenges/${ch.id}/submissions`, "tok_b", { kind: "code", framework: "qiskit", code });
  assert.equal(r.status, 200);
  assert.equal(r.body.passed, false);
  assert.equal(r.body.cases[0].reason, "runtime_error");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].mode, "challenge");
  const [row] = await s.store.listSubmissions("u-bob");
  assert.equal(row.kind, "code");
  assert.equal(row.framework, "qiskit");
  assert.equal(row.sourceHash, crypto.createHash("sha256").update(code).digest("hex"));
  assert.equal(row.userId, "u-bob");
});

test("the 11th submission in a minute is 429", async (t) => {
  const s = await setup();
  t.after(s.close);
  const body = { kind: "circuit", circuit: { cols: [] } };
  for (let i = 0; i < 10; i++) {
    const r = await s.call("POST", "/api/challenges/bell-phi-plus/submissions", "tok_rate", body);
    assert.equal(r.status, 200, `submission ${i + 1}`);
  }
  const r = await s.call("POST", "/api/challenges/bell-phi-plus/submissions", "tok_rate", body);
  assert.equal(r.status, 429);
  assert.equal(r.body.code, "RATE_LIMITED");
  assert.ok(r.body.retryAfterS >= 1);
});
