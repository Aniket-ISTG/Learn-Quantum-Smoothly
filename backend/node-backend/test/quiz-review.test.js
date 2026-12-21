const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createRouter } = require("../lib/router");
const { createMemoryStore } = require("../lib/store-memory");
const { createLearningMemory } = require("../lib/stores/learning-memory");
const { QUIZZES } = require("../content/quizzes");
const quizRoutes = require("../routes/quizzes").routes;

const TOKENS = {
  tok_a: { id: "u-ann", role: "learner" },
  tok_b: { id: "u-bob", role: "learner" },
  tok_c: { id: "u-cat", role: "learner" },
  tok_d: { id: "u-dan", role: "learner" },
};
const DAY_MS = 86400000;

async function setup(deps = {}) {
  const store = Object.assign(createMemoryStore({ profiles: Object.values(TOKENS) }), createLearningMemory());
  const authenticate = async (req) => TOKENS[(req.headers.authorization || "").replace("Bearer ", "")] || null;
  const router = createRouter(quizRoutes, { authenticate, store, supabase: null, executor: null, ...deps });
  const server = http.createServer(async (req, res) => {
    if (!(await router(req, res))) { res.writeHead(418); res.end("unhandled"); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const attempt = async (tok, quiz, answers) => {
    const res = await fetch(`${base}/api/quizzes/${quiz.id}/attempts`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
      body: JSON.stringify({ answers }),
    });
    return { status: res.status, body: await res.json() };
  };
  return { store, attempt, close: () => new Promise((r) => server.close(r)) };
}

const quiz = QUIZZES[0];
const correctAnswers = () => Object.fromEntries(quiz.questions.map((q) => [q.id, q.answer]));

test("a wrong answer schedules its concepts at box 1, due in 1 day", async (t) => {
  const s = await setup();
  t.after(s.close);
  const answers = correctAnswers();
  delete answers[quiz.questions[0].id];
  const before = Date.now();
  const r = await s.attempt("tok_a", quiz, answers);
  assert.equal(r.status, 200);
  const wrong = quiz.questions[0].concepts;
  for (const c of wrong) assert.ok(r.body.missedConcepts.includes(c));
  for (const c of wrong) {
    const u = r.body.review.find((x) => x.conceptId === c);
    assert.equal(u.box, 1);
    const due = new Date(u.dueAt).getTime();
    assert.ok(Math.abs(due - (before + DAY_MS)) < 60000);
  }
  assert.deepEqual(r.body.results[0].concepts, wrong);
  const states = await s.store.listReviewStates("u-ann");
  for (const c of wrong) assert.equal(states.find((x) => x.conceptId === c).box, 1);
});

test("an all-correct first attempt schedules nothing", async (t) => {
  const s = await setup();
  t.after(s.close);
  const r = await s.attempt("tok_b", quiz, correctAnswers());
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.missedConcepts, []);
  assert.ok(r.body.review.every((u) => u.box === 0 && u.dueAt === null));
  assert.ok((await s.store.listReviewStates("u-bob")).every((x) => x.dueAt === null));
});

test("events are appended per (question, concept) with source quiz and the attempt id", async (t) => {
  const s = await setup();
  t.after(s.close);
  const r = await s.attempt("tok_c", quiz, correctAnswers());
  const events = await s.store.listEventsBySource("u-cat", r.body.attemptId);
  const expected = quiz.questions.reduce((n, q) => n + new Set(q.concepts).size, 0);
  assert.equal(events.length, expected);
  assert.ok(events.every((e) => e.source === "quiz" && e.sourceId === r.body.attemptId));
  assert.ok(events.every((e) => e.questionKey.startsWith(`${quiz.id}/`)));
});

test("a review failure never fails a saved attempt", async (t) => {
  const s = await setup();
  t.after(s.close);
  s.store.saveReview = async () => { throw new Error("db down"); };
  const orig = console.error;
  console.error = () => {};
  t.after(() => { console.error = orig; });
  const r = await s.attempt("tok_d", quiz, correctAnswers());
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.review, []);
  assert.equal((await s.store.listQuizAttempts("u-dan")).length, 1);
});
