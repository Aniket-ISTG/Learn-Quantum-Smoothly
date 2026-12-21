const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createRouter } = require("../lib/router");
const { createMemoryStore } = require("../lib/store-memory");
const progressRoutes = require("../routes/progress").routes;
const classRoutes = require("../routes/classes").routes;
const { summarizeClass } = require("../lib/analytics");

const TOKENS = {
  tok_a: { id: "u-ann", email: "ann@example.com", displayName: "Ann", role: "learner" },
  tok_b: { id: "u-bob", email: "bob@example.com", displayName: "Bob", role: "learner" },
  tok_c: { id: "u-cat", email: "cat@example.com", displayName: "Cat", role: "learner" },
  tok_i1: { id: "i-one", email: "one@example.com", displayName: "Inst One", role: "instructor" },
  tok_i2: { id: "i-two", email: "two@example.com", displayName: "Inst Two", role: "instructor" },
};

async function setup() {
  const store = createMemoryStore({ profiles: Object.values(TOKENS) });
  const authenticate = async (req) => TOKENS[(req.headers.authorization || "").replace("Bearer ", "")] || null;
  const router = createRouter([...progressRoutes, ...classRoutes], { authenticate, store, supabase: null, executor: null });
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

test("all routes need a token", async (t) => {
  const s = await setup();
  t.after(s.close);
  for (const [m, p, b] of [
    ["GET", "/api/me"], ["GET", "/api/progress"], ["POST", "/api/progress/lesson", {}], ["GET", "/api/analytics/me"],
    ["GET", "/api/classes"], ["POST", "/api/classes", {}], ["POST", "/api/classes/join", {}],
    ["GET", "/api/classes/x/analytics"], ["DELETE", "/api/classes/x/members/y"],
  ]) {
    const r = await s.call(m, p, null, b);
    assert.equal(r.status, 401, `${m} ${p}`);
    assert.equal(r.body.code, "UNAUTHORIZED");
  }
});

test("GET /api/me returns the caller only", async (t) => {
  const s = await setup();
  t.after(s.close);
  const r = await s.call("GET", "/api/me", "tok_a");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { user: { id: "u-ann", email: "ann@example.com", displayName: "Ann", role: "learner" } });
  const i = await s.call("GET", "/api/me", "tok_i1");
  assert.equal(i.body.user.role, "instructor");
});

test("POST /api/progress/lesson: validation", async (t) => {
  const s = await setup();
  t.after(s.close);
  const bad = [
    {},
    { lessonId: "qubits/intro" },
    { lessonId: "qubits/intro", status: "done" },
    { lessonId: "nope/intro", status: "started" },
    { lessonId: "qubits/Intro", status: "started" },
    { lessonId: "qubits/", status: "started" },
    { lessonId: "qubits/a/b", status: "started" },
    { lessonId: "../etc", status: "started" },
    { lessonId: 5, status: "started" },
    { lessonId: "qubits/" + "a".repeat(120), status: "started" },
    { lessonId: "qubits/intro", status: "started", timeSpentS: -1 },
    { lessonId: "qubits/intro", status: "started", timeSpentS: 86401 },
    { lessonId: "qubits/intro", status: "started", timeSpentS: "5" },
    { lessonId: "qubits/intro", status: "started", timeSpentS: null },
    [],
    "x",
  ];
  for (const b of bad) {
    const r = await s.call("POST", "/api/progress/lesson", "tok_a", b);
    assert.equal(r.status, 400, JSON.stringify(b));
    assert.equal(r.body.code, "INVALID_REQUEST");
  }
  assert.deepEqual((await s.call("GET", "/api/progress", "tok_a")).body, { lessons: [] });
});

test("progress: started, completed, never back, time adds; rows are own only", async (t) => {
  const s = await setup();
  t.after(s.close);
  const a1 = await s.call("POST", "/api/progress/lesson", "tok_a", { lessonId: "qubits/intro", status: "started", timeSpentS: 30 });
  assert.equal(a1.status, 200);
  assert.equal(a1.body.lesson.status, "started");
  assert.equal(a1.body.lesson.moduleId, "qubits");
  assert.equal(a1.body.lesson.timeSpentS, 30);
  const a2 = await s.call("POST", "/api/progress/lesson", "tok_a", { lessonId: "qubits/intro", status: "completed", timeSpentS: 20 });
  assert.equal(a2.body.lesson.status, "completed");
  assert.equal(a2.body.lesson.timeSpentS, 50);
  assert.ok(a2.body.lesson.completedAt);
  const a3 = await s.call("POST", "/api/progress/lesson", "tok_a", { lessonId: "qubits/intro", status: "started" });
  assert.equal(a3.body.lesson.status, "completed");
  assert.equal(a3.body.lesson.timeSpentS, 50);
  await s.call("POST", "/api/progress/lesson", "tok_b", { lessonId: "gates/intro", status: "started" });

  const la = (await s.call("GET", "/api/progress", "tok_a")).body.lessons;
  assert.deepEqual(la.map((l) => l.lessonId), ["qubits/intro"]);
  const lb = (await s.call("GET", "/api/progress", "tok_b")).body.lessons;
  assert.deepEqual(lb.map((l) => l.lessonId), ["gates/intro"]);
  // a body userId is ignored: it cannot write another learner's row
  await s.call("POST", "/api/progress/lesson", "tok_a", { lessonId: "grover/x", status: "started", userId: "u-bob" });
  assert.ok(!(await s.store.listLessonProgress("u-bob")).some((l) => l.lessonId === "grover/x"));
});

test("GET /api/analytics/me reflects only the caller's rows", async (t) => {
  const s = await setup();
  t.after(s.close);
  await s.call("POST", "/api/progress/lesson", "tok_a", { lessonId: "qubits/intro", status: "completed", timeSpentS: 60 });
  await s.store.insertQuizAttempt({ userId: "u-ann", quizId: "qubits", moduleId: "qubits", score: 0.9, correct: 4, total: 5, answers: {} });
  await s.store.insertQuizAttempt({ userId: "u-bob", quizId: "gates", moduleId: "gates", score: 0.2, correct: 1, total: 5, answers: {} });
  const r = await s.call("GET", "/api/analytics/me", "tok_a");
  assert.equal(r.status, 200);
  assert.equal(r.body.modules.length, 12);
  assert.equal(r.body.modules[0].status, "mastered");
  assert.equal(r.body.modules[1].status, "not-started");
  assert.equal(r.body.totals.timeSpentS, 60);
  assert.equal(r.body.totals.quizAverage, 0.9);
  assert.equal(r.body.nextModule, "gates");
  assert.deepEqual(r.body.weakModules, []);
  assert.equal(r.body.streakDays, 1);
  assert.ok(r.body.recent.every((a) => a.id !== "gates"));
});

test("store missing gives 503 DATA_NOT_CONFIGURED", async (t) => {
  const authenticate = async () => TOKENS.tok_a;
  const router = createRouter([...progressRoutes, ...classRoutes], { authenticate, store: null });
  const server = http.createServer(async (req, res) => { if (!(await router(req, res))) { res.writeHead(418); res.end(); } });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/api/progress`, { headers: { Authorization: "Bearer x" } });
  assert.equal(r.status, 503);
  assert.equal((await r.json()).code, "DATA_NOT_CONFIGURED");
  const me = await fetch(`${base}/api/me`, { headers: { Authorization: "Bearer x" } });
  assert.equal(me.status, 200); // /api/me needs no store
});

test("POST /api/classes: learner 403, instructor creates, name validated", async (t) => {
  const s = await setup();
  t.after(s.close);
  const l = await s.call("POST", "/api/classes", "tok_a", { name: "Mine" });
  assert.equal(l.status, 403);
  assert.equal(l.body.code, "FORBIDDEN");
  for (const b of [{}, { name: "" }, { name: "   " }, { name: "x".repeat(81) }, { name: 5 }, { name: ["a"] }]) {
    const r = await s.call("POST", "/api/classes", "tok_i1", b);
    assert.equal(r.status, 400, JSON.stringify(b));
    assert.equal(r.body.code, "INVALID_REQUEST");
  }
  const ok = await s.call("POST", "/api/classes", "tok_i1", { name: "  Physics 101  " });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.class.name, "Physics 101");
  assert.equal(ok.body.class.role, "owner");
  assert.match(ok.body.class.joinCode, /^[A-Z0-9]{8}$/);
  assert.equal(ok.body.class.memberCount, 0);
  const edge = await s.call("POST", "/api/classes", "tok_i1", { name: "x".repeat(80) });
  assert.equal(edge.status, 200);
});

test("join by code: idempotent, case-insensitive, unknown 404, member sees joinCode null", async (t) => {
  const s = await setup();
  t.after(s.close);
  const c = (await s.call("POST", "/api/classes", "tok_i1", { name: "Physics" })).body.class;

  const j1 = await s.call("POST", "/api/classes/join", "tok_a", { joinCode: c.joinCode });
  assert.equal(j1.status, 200);
  assert.equal(j1.body.class.id, c.id);
  assert.equal(j1.body.class.role, "member");
  assert.equal(j1.body.class.joinCode, null);
  assert.equal(j1.body.class.memberCount, 1);
  const j2 = await s.call("POST", "/api/classes/join", "tok_a", { joinCode: `  ${c.joinCode.toLowerCase()} ` });
  assert.equal(j2.status, 200);
  assert.equal(j2.body.class.memberCount, 1);

  const un = await s.call("POST", "/api/classes/join", "tok_a", { joinCode: "ZZZZZZZZ" });
  assert.equal(un.status, 404);
  assert.equal(un.body.code, "NOT_FOUND");
  for (const b of [{}, { joinCode: "" }, { joinCode: 5 }, { joinCode: "x".repeat(65) }]) {
    assert.equal((await s.call("POST", "/api/classes/join", "tok_a", b)).status, 400, JSON.stringify(b));
  }

  const mine = await s.call("GET", "/api/classes", "tok_a");
  assert.equal(mine.body.classes.length, 1);
  assert.equal(mine.body.classes[0].joinCode, null);
  const owner = await s.call("GET", "/api/classes", "tok_i1");
  assert.equal(owner.body.classes[0].joinCode, c.joinCode);
  assert.equal(owner.body.classes[0].memberCount, 1);
  assert.deepEqual((await s.call("GET", "/api/classes", "tok_b")).body.classes, []);
  // owner joining own class stays owner
  const self = await s.call("POST", "/api/classes/join", "tok_i1", { joinCode: c.joinCode });
  assert.equal(self.body.class.role, "owner");
  assert.equal(self.body.class.memberCount, 1);
});

async function classWithMembers(s) {
  const c = (await s.call("POST", "/api/classes", "tok_i1", { name: "Physics" })).body.class;
  await s.call("POST", "/api/classes/join", "tok_a", { joinCode: c.joinCode });
  await s.call("POST", "/api/classes/join", "tok_b", { joinCode: c.joinCode });
  await s.call("POST", "/api/progress/lesson", "tok_a", { lessonId: "qubits/intro", status: "completed", timeSpentS: 10 });
  await s.store.insertQuizAttempt({ userId: "u-ann", quizId: "qubits", moduleId: "qubits", score: 0.9, correct: 4, total: 5, answers: {} });
  await s.store.insertSubmission({ userId: "u-bob", challengeId: "qft-3", moduleId: "qft", kind: "circuit", passed: true, score: 1, cases: [], graderVersion: "t" });
  // an outsider with rows must never appear
  await s.call("POST", "/api/progress/lesson", "tok_c", { lessonId: "grover/intro", status: "completed" });
  return c;
}

test("class analytics: owner sees members and joinCode", async (t) => {
  const s = await setup();
  t.after(s.close);
  const c = await classWithMembers(s);
  const r = await s.call("GET", `/api/classes/${c.id}/analytics`, "tok_i1");
  assert.equal(r.status, 200);
  assert.equal(r.body.class.joinCode, c.joinCode);
  assert.equal(r.body.class.role, "owner");
  assert.equal(r.body.class.memberCount, 2);
  assert.deepEqual(r.body.members.map((m) => m.userId).sort(), ["u-ann", "u-bob"]);
  const ann = r.body.members.find((m) => m.userId === "u-ann");
  assert.equal(ann.displayName, "Ann");
  assert.equal(ann.lessonsCompleted, 1);
  assert.equal(ann.quizAverage, 0.9);
  assert.equal(ann.modules[0].status, "mastered");
  const bob = r.body.members.find((m) => m.userId === "u-bob");
  assert.equal(bob.challengesPassed, 1);
  assert.equal(r.body.modules.find((m) => m.moduleId === "qubits").masteredCount, 1);
  assert.equal(r.body.modules.find((m) => m.moduleId === "grover").inProgressCount, 0, "outsider rows excluded");
  const text = JSON.stringify(r.body);
  assert.ok(!text.includes("u-cat") && !text.includes("ann@example.com"), "no outsider id, no emails");
});

test("class analytics: other instructor 404, learner and member 403, unknown id 404, no auth 401", async (t) => {
  const s = await setup();
  t.after(s.close);
  const c = await classWithMembers(s);
  const other = await s.call("GET", `/api/classes/${c.id}/analytics`, "tok_i2");
  assert.equal(other.status, 404);
  assert.equal(other.body.code, "NOT_FOUND");
  assert.ok(!JSON.stringify(other.body).includes("u-ann"));
  const member = await s.call("GET", `/api/classes/${c.id}/analytics`, "tok_a");
  assert.equal(member.status, 403);
  assert.equal((await s.call("GET", `/api/classes/${c.id}/analytics`, "tok_c")).status, 403);
  assert.equal((await s.call("GET", `/api/classes/00000000-0000-4000-8000-000000000000/analytics`, "tok_i1")).status, 404);
  assert.equal((await s.call("GET", `/api/classes/not-a-uuid/analytics`, "tok_i1")).status, 404);
  assert.equal((await s.call("GET", `/api/classes/${c.id}/analytics`, null)).status, 401);
});

test("remove member: self leaves, owner removes, others denied", async (t) => {
  const s = await setup();
  t.after(s.close);
  const c = await classWithMembers(s);
  const base = `/api/classes/${c.id}/members`;

  // a learner cannot remove another member
  const deny = await s.call("DELETE", `${base}/u-bob`, "tok_a");
  assert.equal(deny.status, 403);
  assert.equal(deny.body.code, "FORBIDDEN");
  // a non-member (learner or other instructor) learns nothing
  assert.equal((await s.call("DELETE", `${base}/u-bob`, "tok_c")).status, 404);
  assert.equal((await s.call("DELETE", `${base}/u-bob`, "tok_i2")).status, 404);
  assert.equal((await s.call("DELETE", `/api/classes/00000000-0000-4000-8000-000000000000/members/u-bob`, "tok_a")).status, 404);
  assert.equal((await s.call("GET", "/api/classes", "tok_b")).body.classes.length, 1, "bob still a member");

  // self removal
  const leave = await s.call("DELETE", `${base}/u-ann`, "tok_a");
  assert.deepEqual([leave.status, leave.body], [200, { removed: true }]);
  assert.equal((await s.call("GET", "/api/classes", "tok_a")).body.classes.length, 0);
  assert.deepEqual((await s.call("DELETE", `${base}/u-ann`, "tok_a")).status, 404, "no longer a member");

  // owner removes a member; removing a non-member is removed:false
  const kick = await s.call("DELETE", `${base}/u-bob`, "tok_i1");
  assert.deepEqual([kick.status, kick.body], [200, { removed: true }]);
  const again = await s.call("DELETE", `${base}/u-bob`, "tok_i1");
  assert.deepEqual([again.status, again.body], [200, { removed: false }]);
  const owner = await s.call("GET", `/api/classes/${c.id}/analytics`, "tok_i1");
  assert.equal(owner.body.members.length, 0);
});

test("rate limit: join is 10 per minute", async (t) => {
  const s = await setup();
  t.after(s.close);
  let last;
  for (let i = 0; i < 11; i++) last = await s.call("POST", "/api/classes/join", "tok_c", { joinCode: "ZZZZZZZZ" });
  assert.equal(last.status, 429);
  assert.equal(last.body.code, "RATE_LIMITED");
  assert.ok(last.body.retryAfterS >= 1);
});

test("class analytics: 150 members use one batched store call and match per-member rows", async (t) => {
  const s = await setup();
  t.after(s.close);
  const c = await classWithMembers(s);
  const real = await s.store.getClass(c.id);
  const members = Array.from({ length: 150 }, (_, i) => ({ ...real.members[i % 2] }));
  const expectedRows = new Map();
  for (const m of real.members) {
    expectedRows.set(m.userId, {
      lessons: await s.store.listLessonProgress(m.userId),
      quizAttempts: await s.store.listQuizAttempts(m.userId),
      submissions: await s.store.listSubmissions(m.userId),
    });
  }
  const calls = { batch: 0, single: 0 };
  s.store.getClass = async () => ({ class: real.class, members });
  for (const name of ["listLessonProgress", "listQuizAttempts", "listSubmissions"]) {
    s.store[name] = async () => { calls.single++; return []; };
  }
  s.store.listActivityForUsers = async (ids) => {
    calls.batch++;
    assert.equal(ids.length, 150);
    return expectedRows;
  };
  const r = await s.call("GET", `/api/classes/${c.id}/analytics`, "tok_i1");
  assert.equal(r.status, 200);
  assert.equal(calls.batch, 1);
  assert.equal(calls.single, 0);
  const summary = { id: real.class.id, name: real.class.name, role: "owner", joinCode: real.class.joinCode, memberCount: 150, createdAt: real.class.createdAt };
  assert.deepEqual(r.body, JSON.parse(JSON.stringify(summarizeClass(summary, members, expectedRows))));
});
