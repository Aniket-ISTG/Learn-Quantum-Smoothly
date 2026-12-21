const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { createRouter } = require("../lib/router");
const { createMemoryStore } = require("../lib/store-memory");
const { createLearningMemory } = require("../lib/stores/learning-memory");
const { recordAnswers } = require("../lib/review");
const { QUESTION_BANK, findQuestion } = require("../grading/quiz");
const { CONCEPTS } = require("../content/concepts");
const learningRoutes = require("../routes/learning").routes;

const TOKENS = {
  tok_a: { id: "u-ann", email: "ann@example.com", displayName: "Ann", role: "learner" },
  tok_b: { id: "u-bob", email: "bob@example.com", displayName: "Bob", role: "learner" },
};

async function setup() {
  const store = Object.assign(createMemoryStore({ profiles: Object.values(TOKENS) }), createLearningMemory());
  const authenticate = async (req) => TOKENS[(req.headers.authorization || "").replace("Bearer ", "")] || null;
  const router = createRouter(learningRoutes, { authenticate, store, supabase: null, executor: null });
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

/** A missed question whose concept is also tagged on a question from another quiz. */
function pickMissed() {
  for (const e of QUESTION_BANK) {
    for (const c of e.question.concepts) {
      const other = QUESTION_BANK.filter((x) => x.quizId !== e.quizId && x.question.concepts.includes(c));
      if (other.length) return { entry: e, conceptId: c, otherKeys: other.map((x) => x.key) };
    }
  }
  throw new Error("no cross-quiz concept in the bank");
}

async function missQuestion(store, userId, entry) {
  const attemptId = crypto.randomUUID();
  await recordAnswers(store, userId, {
    answers: [{ key: entry.key, concepts: entry.question.concepts, correct: false }],
    source: "quiz", sourceId: attemptId, now: new Date(),
  });
  return attemptId;
}

function rightAnswer(key) {
  const q = findQuestion(key).question;
  return q.type === "multi" ? [...q.answer] : q.answer;
}

const noKey = (body) => {
  const s = JSON.stringify(body);
  assert.ok(!/"answer"|"tolerance"/.test(s), "answer key leaked");
};

test("learning routes: auth", async (t) => {
  const s = await setup();
  t.after(s.close);
  for (const [m, p, b] of [
    ["GET", "/api/skill-map"], ["GET", "/api/reviews"], ["POST", "/api/practice", {}], ["GET", "/api/practice"],
    ["GET", "/api/practice/x"], ["POST", "/api/practice/x/answers", {}],
  ]) {
    const r = await s.call(m, p, null, b);
    assert.equal(r.status, 401, `${m} ${p}`);
  }
  const pub = await s.call("GET", "/api/concepts");
  assert.equal(pub.status, 200);
});

test("GET /api/concepts lists the taxonomy and lessons", async (t) => {
  const s = await setup();
  t.after(s.close);
  const r = await s.call("GET", "/api/concepts");
  assert.equal(r.body.concepts.length, CONCEPTS.length);
  assert.deepEqual(Object.keys(r.body.concepts[0]).sort(), ["id", "lessonIds", "moduleId", "prereqs", "summary", "title"]);
  assert.deepEqual(Object.keys(r.body.lessons[0]).sort(), ["id", "moduleId", "title"]);
});

test("GET /api/skill-map: a new learner has nothing started, a miss shows as weak", async (t) => {
  const s = await setup();
  t.after(s.close);
  const fresh = await s.call("GET", "/api/skill-map", "tok_a");
  assert.equal(fresh.body.concepts.length, CONCEPTS.length);
  assert.ok(fresh.body.concepts.every((n) => n.status === "not-started" && n.mastery === null && n.box === 0));
  assert.ok(fresh.body.edges.length > 0 && fresh.body.modules.length > 0);
  assert.deepEqual(Object.keys(fresh.body.modules[0]).sort(), ["moduleId", "title"]);

  const { entry, conceptId } = pickMissed();
  await missQuestion(s.store, "u-ann", entry);
  const after = await s.call("GET", "/api/skill-map", "tok_a");
  const node = after.body.concepts.find((n) => n.id === conceptId);
  assert.equal(node.status, "weak");
  assert.equal(node.box, 1);
  assert.deepEqual(node.evidence, { correct: 0, total: 1 });
  const other = await s.call("GET", "/api/skill-map", "tok_b");
  assert.equal(other.body.concepts.find((n) => n.id === conceptId).status, "not-started");
});

test("GET /api/reviews: due and upcoming", async (t) => {
  const s = await setup();
  t.after(s.close);
  const { entry, conceptId } = pickMissed();
  // Missed two days ago: due since yesterday.
  await recordAnswers(s.store, "u-ann", {
    answers: [{ key: entry.key, concepts: [conceptId], correct: false }],
    source: "quiz", sourceId: crypto.randomUUID(), now: new Date(Date.now() - 2 * 86400000),
  });
  const r = await s.call("GET", "/api/reviews", "tok_a");
  assert.equal(r.body.counts.due, 1);
  assert.equal(r.body.due[0].conceptId, conceptId);
  assert.equal(r.body.due[0].box, 1);
  assert.equal(r.body.due[0].lapses, 1);
  assert.match(r.body.due[0].lessonId, /\//);
  assert.deepEqual(r.body.upcoming, []);

  // Missed just now: due tomorrow, so upcoming.
  const s2 = await s.call("GET", "/api/reviews", "tok_b");
  assert.deepEqual(s2.body, { due: [], upcoming: [], counts: { due: 0, upcoming: 0 } });
  await missQuestion(s.store, "u-bob", entry);
  const r2 = await s.call("GET", "/api/reviews", "tok_b");
  assert.equal(r2.body.counts.due, 0);
  assert.equal(r2.body.counts.upcoming, 1);
});

test("POST /api/practice: mistakes set avoids the questions answered in the attempt", async (t) => {
  const s = await setup();
  t.after(s.close);
  const { entry, conceptId, otherKeys } = pickMissed();
  const attemptId = await missQuestion(s.store, "u-ann", entry);
  const r = await s.call("POST", "/api/practice", "tok_a", { source: "mistakes", attemptId });
  assert.equal(r.status, 200);
  const set = r.body.set;
  assert.equal(set.source, "mistakes");
  assert.ok(set.conceptIds.includes(conceptId));
  assert.ok(set.items.length >= 1 && set.items.length <= 8);
  assert.ok(set.items.every((i) => i.key !== entry.key));
  assert.ok(set.items.every((i) => otherKeys.includes(i.key) || findQuestion(i.key).question.concepts.some((c) => set.conceptIds.includes(c))));
  assert.deepEqual(Object.keys(set.items[0]).sort(), ["choices", "concepts", "key", "prompt", "questionId", "quizId", "type"]);
  assert.equal(set.completedAt, null);
  noKey(r.body);

  const got = await s.call("GET", `/api/practice/${set.id}`, "tok_a");
  assert.equal(got.status, 200);
  assert.equal(got.body.results, null);
  assert.equal(got.body.set.id, set.id);
  noKey(got.body);
  const list = await s.call("GET", "/api/practice", "tok_a");
  assert.equal(list.body.sets.length, 1);
  assert.equal(list.body.sets[0].itemCount, set.items.length);
  assert.equal(list.body.sets[0].score, null);
});

test("POST /api/practice: validation and ownership", async (t) => {
  const s = await setup();
  t.after(s.close);
  for (const body of [{}, { source: "nope" }, { source: "mistakes" }, { source: "mistakes", attemptId: "not-a-uuid" }, []]) {
    const r = await s.call("POST", "/api/practice", "tok_a", body);
    assert.equal(r.status, 400, JSON.stringify(body));
  }
  const unknown = await s.call("POST", "/api/practice", "tok_a", { source: "mistakes", attemptId: crypto.randomUUID() });
  assert.equal(unknown.status, 404);
  const { entry } = pickMissed();
  const attemptId = await missQuestion(s.store, "u-ann", entry);
  const theirs = await s.call("POST", "/api/practice", "tok_b", { source: "mistakes", attemptId });
  assert.equal(theirs.status, 404);
});

test("POST /api/practice review: null when nothing is due, a set when something is", async (t) => {
  const s = await setup();
  t.after(s.close);
  const none = await s.call("POST", "/api/practice", "tok_a", { source: "review" });
  assert.deepEqual(none.body, { set: null });
  const { entry, conceptId } = pickMissed();
  await recordAnswers(s.store, "u-ann", {
    answers: [{ key: entry.key, concepts: [conceptId], correct: false }],
    source: "quiz", sourceId: crypto.randomUUID(), now: new Date(Date.now() - 3 * 86400000),
  });
  const r = await s.call("POST", "/api/practice", "tok_a", { source: "review" });
  assert.equal(r.body.set.source, "review");
  assert.deepEqual(r.body.set.conceptIds, [conceptId]);
  assert.ok(r.body.set.items[0].concepts.includes(conceptId));
  noKey(r.body);
});

test("answers: graded, review boxes move, second submission is 409, set of another user is 404", async (t) => {
  const s = await setup();
  t.after(s.close);
  const { entry, conceptId } = pickMissed();
  const attemptId = await missQuestion(s.store, "u-ann", entry);
  const { set } = (await s.call("POST", "/api/practice", "tok_a", { source: "mistakes", attemptId })).body;

  const theirs = await s.call("POST", `/api/practice/${set.id}/answers`, "tok_b", { answers: {} });
  assert.equal(theirs.status, 404);
  assert.equal((await s.call("GET", `/api/practice/${set.id}`, "tok_b")).status, 404);

  const bad = await s.call("POST", `/api/practice/${set.id}/answers`, "tok_a", { answers: { "qubits/zzz": "a" } });
  assert.equal(bad.status, 400);
  assert.equal((await s.call("POST", `/api/practice/${set.id}/answers`, "tok_a", {})).status, 400);

  const answers = Object.fromEntries(set.items.map((i) => [i.key, rightAnswer(i.key)]));
  const done = await s.call("POST", `/api/practice/${set.id}/answers`, "tok_a", { answers });
  assert.equal(done.status, 200);
  assert.equal(done.body.score, 1);
  assert.equal(done.body.correct, set.items.length);
  assert.equal(done.body.total, set.items.length);
  assert.ok(done.body.results.every((x) => x.correct && typeof x.explanation === "string" && Array.isArray(x.concepts)));
  const upd = done.body.review.find((u) => u.conceptId === conceptId);
  assert.equal(upd.box, 2);
  assert.ok(upd.dueAt);
  assert.ok(!/"answer"|"tolerance"/.test(JSON.stringify({ review: done.body.review, score: done.body.score })));

  const states = await s.store.listReviewStates("u-ann");
  assert.equal(states.find((x) => x.conceptId === conceptId).box, 2);
  const events = await s.store.listEventsBySource("u-ann", set.id);
  assert.ok(events.length >= set.items.length);
  assert.ok(events.every((e) => e.source === "practice"));

  const again = await s.call("POST", `/api/practice/${set.id}/answers`, "tok_a", { answers });
  assert.equal(again.status, 409);
  assert.equal(again.body.code, "CONFLICT");

  const got = await s.call("GET", `/api/practice/${set.id}`, "tok_a");
  assert.equal(got.body.set.score, 1);
  assert.equal(got.body.results.length, set.items.length);
  noKey(got.body.set);
  const list = await s.call("GET", "/api/practice", "tok_a");
  assert.equal(list.body.sets[0].score, 1);
});

test("answers: unanswered items count as wrong; review sets record source review", async (t) => {
  const s = await setup();
  t.after(s.close);
  const { entry, conceptId } = pickMissed();
  await recordAnswers(s.store, "u-ann", {
    answers: [{ key: entry.key, concepts: [conceptId], correct: false }],
    source: "quiz", sourceId: crypto.randomUUID(), now: new Date(Date.now() - 3 * 86400000),
  });
  const { set } = (await s.call("POST", "/api/practice", "tok_a", { source: "review" })).body;
  const r = await s.call("POST", `/api/practice/${set.id}/answers`, "tok_a", { answers: {} });
  assert.equal(r.status, 200);
  assert.equal(r.body.score, 0);
  assert.equal(r.body.correct, 0);
  assert.ok(r.body.results.every((x) => x.correct === false));
  assert.equal(r.body.review.find((u) => u.conceptId === conceptId).box, 1);
  const events = await s.store.listEventsBySource("u-ann", set.id);
  assert.ok(events.length > 0 && events.every((e) => e.source === "review"));
});
