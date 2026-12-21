const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { createRouter } = require("../lib/router");
const { createMemoryStore } = require("../lib/store-memory");
const { createLearningMemory } = require("../lib/stores/learning-memory");
const { GRADER_VERSION, MODULE_IDS } = require("../lib/types");
const { QUIZZES } = require("../content/quizzes");
const { CHALLENGES } = require("../content/challenges");
const quizRoutes = require("../routes/quizzes").routes;
const challengeRoutes = require("../routes/challenges").routes;

const TOKENS = {
  tok_a: { id: "u-ann", role: "learner" },
  tok_b: { id: "u-bob", role: "learner" },
  tok_rate: { id: "u-rate", role: "learner" },
  tok_rev1: { id: "u-rev1", role: "learner" },
  tok_rev2: { id: "u-rev2", role: "learner" },
  tok_rev3: { id: "u-rev3", role: "learner" },
  tok_fw: { id: "u-fw", role: "learner" },
};
const FORBIDDEN_KEYS = ["answer", "explanation", "solution", "expected", "tolerance"];

function keysDeep(v, out = new Set()) {
  if (Array.isArray(v)) v.forEach((x) => keysDeep(x, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { out.add(k); keysDeep(x, out); }
  return out;
}

async function setup(deps = {}) {
  const store = Object.assign(createMemoryStore({ profiles: Object.values(TOKENS) }), createLearningMemory());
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
    const pubKeys = ch.oracle ? ch.oracle.publicParams || [] : Object.keys(vis.params);
    assert.deepEqual(Object.keys(d.body.challenge.visibleParams).sort(), pubKeys.filter((k) => k in vis.params).sort());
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

// ---------- run 04: multi-framework, versions, oracle variants, review hook ----------

const submit = (s, id, tok, body) => s.call("POST", `/api/challenges/${id}/submissions`, tok, body);
const chById = (id) => CHALLENGES.find((c) => c.id === id);

test("list and detail carry concepts, frameworks, entry, codeByFramework and lockedColumns", async (t) => {
  const s = await setup();
  t.after(s.close);
  const list = await s.call("GET", "/api/challenges");
  for (const row of list.body.challenges) {
    const ch = chById(row.id);
    assert.deepEqual(row.concepts, ch.concepts);
    assert.deepEqual(row.frameworks, ch.frameworks);
    assert.equal(row.checkType, ch.checkType);
  }
  assert.ok(list.body.challenges.some((c) => c.checkType === "expected_cut"));
  assert.ok(list.body.challenges.some((c) => c.checkType === "energy"));
  const dj = (await s.call("GET", "/api/challenges/dj-mask")).body.challenge;
  assert.equal(dj.entry, "build");
  assert.deepEqual(Object.keys(dj.starter.codeByFramework).sort(), ["cirq", "pennylane", "qiskit"]);
  assert.equal(dj.starter.code, dj.starter.codeByFramework.qiskit);
  assert.deepEqual(dj.lockedColumns, { from: 0, to: dj.starter.circuit.cols.length });
  const qaoa = (await s.call("GET", "/api/challenges/qaoa-maxcut")).body.challenge;
  assert.equal(qaoa.entry, "values");
  assert.equal(qaoa.lockedColumns, null);
  assert.equal(qaoa.starter.circuit, null);
  const text = JSON.stringify([dj, qaoa]);
  for (const k of ["circuitVariants", "oracle", "ops", "function"]) assert.ok(!text.includes(`"${k}"`), k);
  assert.ok(!text.includes("edges\":[[0,1],[1,2],[2,0]]"));
});

test("code submissions store the framework and the executor's real versions (b05-A3)", async (t) => {
  const versions = { qiskit: "2.6.3", "qiskit-aer": "0.18.4", "cirq-core": "1.7.0", pennylane: "0.45.1", numpy: "2.4.6" };
  const calls = [];
  const executor = {
    runCode: async (req) => {
      calls.push(req);
      return { ok: true, exitCode: 0, stdout: "", stderr: "", truncated: false, timedOut: false, durationMs: 4, error: null, versions, circuits: req.cases.map((c) => ({ caseId: c.id, values: [0, 0] })) };
    },
  };
  const s = await setup({ executor });
  t.after(s.close);
  const r = await submit(s, "qaoa-maxcut", "tok_fw", { kind: "code", framework: "pennylane", code: "def angles(n, edges):\n    return [0, 0]\n" });
  assert.equal(r.status, 200);
  assert.equal(r.body.passed, false);
  assert.ok(r.body.cases.every((c) => c.reason === "wrong_value"));
  assert.ok(!("versions" in r.body));
  assert.equal(calls[0].framework, "pennylane");
  assert.equal(calls[0].entry, "values");
  const [row] = await s.store.listSubmissions("u-fw");
  assert.equal(row.framework, "pennylane");
  assert.deepEqual(row.submission.framework, "pennylane");
  assert.deepEqual(row.versions, versions);

  const bad = await submit(s, "qaoa-maxcut", "tok_fw", { kind: "code", framework: "julia", code: "x" });
  assert.equal(bad.status, 400);
  assert.equal(calls.length, 1);
  const circuit = await submit(s, "qaoa-maxcut", "tok_fw", { kind: "circuit", circuit: { cols: [] } });
  assert.equal(circuit.status, 400);
});

test("oracle challenge over HTTP: the visible-only answer is rejected, the real one passes", async (t) => {
  const s = await setup();
  t.after(s.close);
  const ch = chById("grover-2q");
  const sol = ch.solution(ch.cases.find((c) => c.visible).params);
  const ok = await submit(s, ch.id, "tok_a", { kind: "circuit", circuit: sol });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.passed, true);
  assert.equal(ok.body.cases.length, 1 + ch.circuitVariants.length);
  const wired = await submit(s, ch.id, "tok_a", { kind: "circuit", circuit: { cols: [[1, "X"]], init: [0, 0] } });
  assert.equal(wired.body.passed, false);
  assert.equal(wired.body.cases[0].reason, "oracle_modified");
  const [bad, good] = await s.store.listSubmissions("u-ann");
  assert.equal(bad.passed, false);
  assert.equal(good.passed, true);
});

test("a non-array circuit init is graded invalid_circuit, not a 500 (b05-A1)", async (t) => {
  const s = await setup();
  t.after(s.close);
  const r = await submit(s, "bell-phi-plus", "tok_a", { kind: "circuit", circuit: { cols: [["H"]], init: "zz" } });
  assert.equal(r.status, 200);
  assert.equal(r.body.cases[0].reason, "invalid_circuit");
});

test("a saved submission feeds spaced review with source challenge", async (t) => {
  const s = await setup();
  t.after(s.close);
  const ch = chById("bell-phi-plus");
  const solution = ch.solution(ch.cases.find((c) => c.visible).params);

  const fail = await submit(s, ch.id, "tok_rev1", { kind: "circuit", circuit: { cols: [], init: [0, 0] } });
  assert.equal(fail.body.passed, false);
  let events = await s.store.listReviewEvents("u-rev1");
  assert.equal(events.length, ch.concepts.length);
  for (const e of events) {
    assert.equal(e.source, "challenge");
    assert.equal(e.sourceId, fail.body.submissionId);
    assert.equal(e.correct, false);
    assert.equal(e.questionKey, `${ch.moduleId}/${ch.id}`);
    assert.ok(ch.concepts.includes(e.conceptId));
  }
  let states = await s.store.listReviewStates("u-rev1");
  assert.deepEqual(states.map((x) => x.conceptId).sort(), [...ch.concepts].sort());
  assert.ok(states.every((x) => x.box === 1 && x.lapses === 1 && x.dueAt));

  const pass = await submit(s, ch.id, "tok_rev1", { kind: "circuit", circuit: solution });
  assert.equal(pass.body.passed, true);
  events = (await s.store.listReviewEvents("u-rev1")).filter((e) => e.sourceId === pass.body.submissionId);
  assert.ok(events.length > 0 && events.every((e) => e.correct && e.boxBefore === 1 && e.boxAfter === 2));
  states = await s.store.listReviewStates("u-rev1");
  assert.ok(states.every((x) => x.box === 2));
  assert.equal((await s.store.listReviewEvents("u-bob")).length, 0);

  // a 400 is not a saved submission: nothing is recorded
  const before = (await s.store.listReviewEvents("u-rev1")).length;
  assert.equal((await submit(s, ch.id, "tok_rev1", { kind: "nope" })).status, 400);
  assert.equal((await s.store.listReviewEvents("u-rev1")).length, before);
});

test("a review failure never fails a saved submission", async (t) => {
  const s = await setup();
  t.after(s.close);
  s.store.saveReview = async () => { throw new Error("db down"); };
  const orig = console.error;
  console.error = () => {};
  t.after(() => { console.error = orig; });
  const r = await submit(s, "bell-phi-plus", "tok_rev2", { kind: "circuit", circuit: { cols: [] } });
  assert.equal(r.status, 200);
  assert.equal((await s.store.listSubmissions("u-rev2")).length, 1);
});

test("a store without learning methods still saves submissions", async (t) => {
  const s = await setup({ store: createMemoryStore({ profiles: Object.values(TOKENS) }) });
  t.after(s.close);
  const r = await submit(s, "bell-phi-plus", "tok_rev3", { kind: "circuit", circuit: { cols: [] } });
  assert.equal(r.status, 200);
});
