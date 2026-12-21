const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createRouter } = require("../lib/router");
const { createMemoryStore } = require("../lib/store-memory");
const { createLearningMemory } = require("../lib/stores/learning-memory");
const { recordAnswers } = require("../lib/review");
const { dayKey } = require("../lib/streak");
const companionRoutes = require("../routes/companion").routes;

const TOKENS = {
  tok_a: { id: "u-ann", email: "ann@example.com", displayName: "Ann", role: "learner" },
  tok_b: { id: "u-bob", email: "bob@example.com", displayName: "Bob", role: "learner" },
};
const HOUR = 3600000;

async function setup() {
  const store = Object.assign(createMemoryStore({ profiles: Object.values(TOKENS) }), createLearningMemory());
  const authenticate = async (req) => TOKENS[(req.headers.authorization || "").replace("Bearer ", "")] || null;
  const router = createRouter(companionRoutes, { authenticate, store, supabase: null, executor: null });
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

test("routes need a token", async (t) => {
  const s = await setup();
  t.after(s.close);
  for (const [m, p, b] of [["GET", "/api/me/settings"], ["PUT", "/api/me/settings", {}], ["GET", "/api/companion/state"]]) {
    const r = await s.call(m, p, null, b);
    assert.equal(r.status, 401, `${m} ${p}`);
  }
});

test("a new user gets zeros, nulls and defaults", async (t) => {
  const s = await setup();
  t.after(s.close);
  const r = await s.call("GET", "/api/companion/state", "tok_a");
  assert.equal(r.status, 200);
  const b = r.body;
  assert.deepEqual(b.user, { displayName: "Ann" });
  assert.deepEqual(b.settings, { goal: null, dailyGoal: 2, timezone: "UTC", ketQuiet: false, updatedAt: null });
  assert.deepEqual(b.streak, { current: 0, best: 0, previous: 0, todayDone: false, brokenYesterday: false, lastActiveDay: null });
  assert.deepEqual(b.dailyGoal, { target: 2, done: 0, met: false });
  assert.deepEqual(b.reviews, { dueCount: 0, nextDueAt: null, due: [] });
  assert.deepEqual(b.weakConcepts, []);
  assert.equal(b.lastActivity, null);
  assert.equal(b.studyPlan, null);
  assert.ok(!Number.isNaN(Date.parse(b.generatedAt)));
});

test("settings: defaults, validation, round trip", async (t) => {
  const s = await setup();
  t.after(s.close);
  const d = await s.call("GET", "/api/me/settings", "tok_a");
  assert.equal(d.status, 200);
  assert.equal(d.body.settings.ketQuiet, false);

  const bad = [
    [], "x", {}, { dailyGoal: 0 }, { dailyGoal: 11 }, { dailyGoal: 1.5 }, { dailyGoal: "2" },
    { timezone: "Mars/Base" }, { timezone: "" }, { timezone: 5 }, { ketQuiet: "yes" }, { goal: 5 }, { goal: "x".repeat(501) },
  ];
  for (const body of bad) {
    const r = await s.call("PUT", "/api/me/settings", "tok_a", body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.body.code, "INVALID_REQUEST");
  }

  const ok = await s.call("PUT", "/api/me/settings", "tok_a", {
    ketQuiet: true, dailyGoal: 3, timezone: "Asia/Kolkata", goal: "Understand Grover",
  });
  assert.equal(ok.status, 200);
  assert.deepEqual({ ...ok.body.settings, updatedAt: null }, {
    goal: "Understand Grover", dailyGoal: 3, timezone: "Asia/Kolkata", ketQuiet: true, updatedAt: null,
  });
  assert.ok(ok.body.settings.updatedAt);

  const again = await s.call("GET", "/api/me/settings", "tok_a");
  assert.equal(again.body.settings.ketQuiet, true);
  const state = await s.call("GET", "/api/companion/state", "tok_a");
  assert.equal(state.body.settings.ketQuiet, true);
  assert.equal(state.body.dailyGoal.target, 3);

  const cleared = await s.call("PUT", "/api/me/settings", "tok_a", { goal: null });
  assert.equal(cleared.body.settings.goal, null);
  assert.equal(cleared.body.settings.ketQuiet, true);

  const other = await s.call("GET", "/api/me/settings", "tok_b");
  assert.equal(other.body.settings.ketQuiet, false);
});

test("a quiz missed yesterday is a due review today and a weak concept with its lesson", async (t) => {
  const s = await setup();
  t.after(s.close);
  const yesterday = new Date(Date.now() - 25 * HOUR);
  const attempt = await s.store.insertQuizAttempt({
    userId: "u-ann", quizId: "qubits", moduleId: "qubits", score: 0, correct: 0, total: 1, answers: {}, createdAt: yesterday.toISOString(),
  });
  await recordAnswers(s.store, "u-ann", {
    answers: [{ key: "qubits/q1", concepts: ["qubit-state"], correct: false }],
    source: "quiz", sourceId: attempt.id, now: yesterday,
  });

  const r = await s.call("GET", "/api/companion/state", "tok_a");
  assert.equal(r.status, 200);
  assert.equal(r.body.reviews.dueCount, 1);
  assert.equal(r.body.reviews.due.length, 1);
  const item = r.body.reviews.due[0];
  assert.equal(item.conceptId, "qubit-state");
  assert.equal(item.lessonId, "qubits/bits-and-qubits");
  assert.equal(item.box, 1);
  assert.equal(r.body.weakConcepts.length, 1);
  const weak = r.body.weakConcepts[0];
  assert.equal(weak.conceptId, "qubit-state");
  assert.equal(weak.lessonId, "qubits/bits-and-qubits");
  assert.equal(weak.lapses, 1);
  assert.equal(weak.lastWrongAt, yesterday.toISOString());
  assert.equal(r.body.lastActivity.type, "quiz");
  assert.equal(r.body.lastActivity.id, "qubits");
  assert.equal(r.body.lastActivity.moduleId, "qubits");
  assert.equal(typeof r.body.lastActivity.title, "string");
  assert.equal(r.body.lastActivity.at, yesterday.toISOString());
  assert.equal(r.body.streak.lastActiveDay, dayKey(yesterday, "UTC"));

  const bob = await s.call("GET", "/api/companion/state", "tok_b");
  assert.equal(bob.body.reviews.dueCount, 0);
  assert.deepEqual(bob.body.weakConcepts, []);
});

test("the daily goal counts units in the learner's timezone", async (t) => {
  const s = await setup();
  t.after(s.close);
  const now = Date.now();
  const at = new Date(now - 13 * HOUR).toISOString();
  const quiz = (createdAt) => ({ userId: "u-ann", quizId: "qubits", moduleId: "qubits", score: 1, correct: 1, total: 1, answers: {}, createdAt });
  await s.store.insertQuizAttempt(quiz(at));
  await s.store.insertQuizAttempt(quiz(new Date(now).toISOString()));
  await s.store.insertSubmission({ userId: "u-ann", challengeId: "prepare-minus", moduleId: "qubits", kind: "circuit", passed: false, score: 0, cases: [], graderVersion: "t", createdAt: at });
  await s.store.insertSubmission({ userId: "u-ann", challengeId: "prepare-minus", moduleId: "qubits", kind: "circuit", passed: true, score: 1, cases: [], graderVersion: "t", createdAt: at });

  for (const timezone of ["UTC", "Pacific/Kiritimati", "Etc/GMT+12", "Asia/Kolkata"]) {
    const put = await s.call("PUT", "/api/me/settings", "tok_a", { timezone, dailyGoal: 2 });
    assert.equal(put.status, 200);
    const today = dayKey(now, timezone);
    const expected = 1 + (dayKey(at, timezone) === today ? 2 : 0); // the now-attempt, plus the old attempt and the passed submission
    const r = await s.call("GET", "/api/companion/state", "tok_a");
    assert.equal(r.body.dailyGoal.done, expected, timezone);
    assert.equal(r.body.dailyGoal.met, expected >= 2, timezone);
    assert.equal(r.body.streak.todayDone, true);
    assert.equal(r.body.streak.lastActiveDay, today);
  }
});

test("practice sets and the latest study plan feed the state", async (t) => {
  const s = await setup();
  t.after(s.close);
  const set = await s.store.createPracticeSet({ userId: "u-ann", source: "review", conceptIds: ["qubit-state"], items: [{ key: "qubits/q1" }] });
  await s.store.completePracticeSet("u-ann", set.id, { score: 1, results: [] });
  const today = dayKey(Date.now(), "UTC");
  const item = { id: "d1-i1", kind: "lesson", ref: "qubits/bits-and-qubits", title: "Bits and qubits", conceptIds: ["qubit-state"], minutes: 10, why: "start", done: false };
  await s.store.insertStudyPlan({
    userId: "u-ann", weekStart: today, goal: null, summary: "s", source: "rules",
    days: [{ date: "2000-01-01", items: [{ ...item, id: "d0-i1" }] }, { date: today, items: [item] }],
  });
  const r = await s.call("GET", "/api/companion/state", "tok_a");
  assert.equal(r.body.lastActivity.type, "practice");
  assert.equal(r.body.lastActivity.id, set.id);
  assert.equal(r.body.lastActivity.moduleId, null);
  assert.equal(r.body.dailyGoal.done, 1);
  assert.equal(r.body.studyPlan.weekStart, today);
  assert.deepEqual(r.body.studyPlan.today.map((i) => i.id), ["d1-i1"]);
});
