const test = require("node:test");
const assert = require("node:assert/strict");
const { retakeDelta, retention7d, followThrough } = require("../lib/metrics");

const DAY = 86400000;
const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const at = (days, extraMs = 0) => new Date(T0 + days * DAY + extraMs).toISOString();

test("retakeDelta: mean of last minus first per user and quiz, ignores single attempts", () => {
  const rows = [
    { userId: "a", quizId: "q1", score: 0.5, createdAt: at(0) },
    { userId: "a", quizId: "q1", score: 0.6, createdAt: at(1) },
    { userId: "a", quizId: "q1", score: 0.9, createdAt: at(2) },
    { userId: "b", quizId: "q1", score: 0.8, createdAt: at(0) },
    { userId: "b", quizId: "q1", score: 0.7, createdAt: at(3) },
    { userId: "c", quizId: "q1", score: 0.2, createdAt: at(0) },
  ];
  const r = retakeDelta(rows);
  assert.ok(Math.abs(r.value - (0.4 + -0.1) / 2) < 1e-9);
  assert.equal(r.n, 2);
  assert.equal(r.denominator, 3);
  assert.equal(r.from, at(0));
  assert.equal(r.to, at(3));
});

test("retakeDelta: unsorted input is ordered by time, bad rows skipped, empty gives null", () => {
  const r = retakeDelta([
    { userId: "a", quizId: "q", score: 0.9, createdAt: at(2) },
    { userId: "a", quizId: "q", score: 0.5, createdAt: at(0) },
    null,
    { userId: "a", quizId: "q", score: "x", createdAt: at(1) },
  ]);
  assert.ok(Math.abs(r.value - 0.4) < 1e-9);
  assert.equal(r.n, 1);
  const e = retakeDelta([]);
  assert.deepEqual(e, { value: null, n: 0, denominator: 0, from: null, to: null });
  assert.deepEqual(retakeDelta(undefined), e);
});

const miss = { userId: "u", conceptId: "c1", questionKey: "k1", source: "quiz", correct: false, answeredAt: at(0) };
const later = (days, o = {}, extraMs = 0) => ({ userId: "u", conceptId: "c1", questionKey: "k2", source: "review", correct: true, answeredAt: at(days, extraMs), ...o });

test("retention7d: correct on a different question 7 days later counts", () => {
  const r = retention7d([miss, later(7)]);
  assert.equal(r.value, 1);
  assert.equal(r.n, 1);
  assert.equal(r.denominator, 1);
  assert.equal(r.from, at(0));
  assert.equal(r.to, at(7));
});

test("retention7d: the same question key never counts", () => {
  const r = retention7d([miss, later(7, { questionKey: "k1" })]);
  assert.equal(r.n, 0);
  assert.equal(r.denominator, 1);
  assert.equal(r.value, null);
});

test("retention7d: window edges are 6 and 8 days inclusive", () => {
  const edge = (days, extraMs) => retention7d([miss, later(days, {}, extraMs)]).n;
  assert.equal(edge(6, -1), 0);
  assert.equal(edge(6, 0), 1);
  assert.equal(edge(8, 0), 1);
  assert.equal(edge(8, 1), 0);
  assert.equal(edge(5, 0), 0);
  assert.equal(edge(9, 0), 0);
});

test("retention7d: wrong answers count in n but not in value; first miss only; other users and concepts apart", () => {
  const rows = [
    miss,
    { ...miss, answeredAt: at(1), questionKey: "k9" }, // second miss, ignored as the start
    later(7, { correct: false }),
    { userId: "v", conceptId: "c1", questionKey: "k1", source: "quiz", correct: false, answeredAt: at(0) },
    { userId: "v", conceptId: "c1", questionKey: "k2", source: "review", correct: true, answeredAt: at(7) },
    { userId: "v", conceptId: "c2", questionKey: "k3", source: "review", correct: true, answeredAt: at(7) },
    { userId: "w", conceptId: "c1", questionKey: "k1", source: "practice", correct: false, answeredAt: at(0) }, // not a quiz miss
  ];
  const r = retention7d(rows);
  assert.equal(r.denominator, 2);
  assert.equal(r.n, 2);
  assert.equal(r.value, 0.5);
});

test("retention7d: uses the earliest qualifying answer in the window", () => {
  const r = retention7d([miss, later(6, { correct: false }), later(7, { questionKey: "k3" })]);
  assert.equal(r.n, 1);
  assert.equal(r.value, 0);
});

const plan = (weekStart, items) => ({ userId: "u", weekStart, days: [{ date: weekStart, items }] });
const item = (kind, ref) => ({ id: `${kind}-${ref}`, kind, ref, title: ref, conceptIds: [], minutes: 10, why: "", done: false });

test("followThrough: items done inside their week over items planned", () => {
  const plans = [plan("2026-11-30", [item("lesson", "l1"), item("quiz", "q1"), item("lesson", "l2")])];
  const activity = {
    lessons: [
      { userId: "u", lessonId: "l1", status: "completed", completedAt: "2026-12-02T09:00:00.000Z" },
      { userId: "u", lessonId: "l2", status: "completed", completedAt: "2026-12-09T09:00:00.000Z" }, // next week, not counted
    ],
    quizAttempts: [{ userId: "u", quizId: "q1", createdAt: "2026-12-04T09:00:00.000Z" }],
    submissions: [],
    practiceSets: [],
  };
  const r = followThrough(plans, activity);
  assert.ok(Math.abs(r.value - 2 / 3) < 1e-9);
  assert.equal(r.n, 3);
  assert.equal(r.denominator, 3);
  assert.equal(r.from, "2026-11-30");
  assert.equal(r.to, "2026-11-30");
});

test("followThrough: no plans gives null", () => {
  assert.deepEqual(followThrough([], {}), { value: null, n: 0, denominator: 0, from: null, to: null });
});
