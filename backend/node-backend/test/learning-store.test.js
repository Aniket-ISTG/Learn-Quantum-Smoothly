const test = require("node:test");
const assert = require("node:assert/strict");
const { createLearningMemory } = require("../lib/stores/learning-memory");
const { createLearningStore } = require("../lib/stores/learning-supabase");

const U1 = "u1";
const U2 = "u2";

/** Fake supabase-js client: records every call; each `from()` chain resolves to the next queued result. */
function fake(results = []) {
  const calls = [];
  const queue = [...results];
  const client = {
    calls,
    from(table) {
      const call = { table, ops: [] };
      calls.push(call);
      const chain = new Proxy(function () {}, {
        get(_t, prop) {
          if (prop === "then") {
            const res = queue.length ? queue.shift() : { data: null, error: null };
            return (ok, bad) => Promise.resolve(res).then(ok, bad);
          }
          return (...args) => {
            call.ops.push([prop, ...args]);
            return chain;
          };
        },
      });
      return chain;
    },
  };
  return client;
}
const ops = (call) => call.ops.map((o) => o[0]);
const op = (call, name) => call.ops.find((o) => o[0] === name);
const quiet = { log() {} };

test("both stores expose the same method names", () => {
  const names = (s) => Object.keys(s).filter((k) => typeof s[k] === "function").sort();
  assert.deepEqual(names(createLearningMemory()), names(createLearningStore({})));
  assert.ok(names(createLearningMemory()).includes("completePracticeSet"));
  assert.equal(names(createLearningMemory()).length, 13);
});

test("memory settings: defaults, patch merges, scoped per user", async () => {
  const s = createLearningMemory();
  assert.deepEqual(await s.getSettings(U1), { goal: null, dailyGoal: 2, timezone: "UTC", ketQuiet: false, updatedAt: null });
  const a = await s.upsertSettings(U1, { goal: "Learn Grover", dailyGoal: 4 });
  assert.equal(a.goal, "Learn Grover");
  assert.equal(a.dailyGoal, 4);
  assert.equal(a.timezone, "UTC");
  assert.ok(a.updatedAt);
  const b = await s.upsertSettings(U1, { ketQuiet: true });
  assert.equal(b.goal, "Learn Grover");
  assert.equal(b.ketQuiet, true);
  assert.equal((await s.getSettings(U2)).goal, null);
});

test("memory saveReview: events appended, states upserted per concept, scoped per user", async () => {
  const s = createLearningMemory();
  const ev = (o) => ({ conceptId: "qubit", questionKey: "qubits/q1", source: "quiz", sourceId: "att1", correct: false, boxBefore: 0, boxAfter: 1, dueAtBefore: null, ...o });
  await s.saveReview(U1, [ev({})], [{ conceptId: "qubit", box: 1, dueAt: "2026-12-12T00:00:00.000Z", lastCorrect: false, lapses: 1 }]);
  await s.saveReview(U1, [ev({ correct: true, boxBefore: 1, boxAfter: 2, source: "review", sourceId: "set1" })], [{ conceptId: "qubit", box: 2, dueAt: "2026-12-14T00:00:00.000Z", lastCorrect: true }]);
  const states = await s.listReviewStates(U1);
  assert.equal(states.length, 1);
  assert.equal(states[0].box, 2);
  assert.equal(states[0].lapses, 1, "fields not in the second write are kept");
  assert.equal(states[0].lastCorrect, true);
  assert.deepEqual(await s.listReviewStates(U2), []);
  const events = await s.listReviewEvents(U1);
  assert.equal(events.length, 2);
  assert.equal(events[0].correct, true, "newest first");
  assert.ok(events[0].answeredAt);
  assert.equal((await s.listEventsBySource(U1, "att1")).length, 1);
  assert.deepEqual(await s.listEventsBySource(U2, "att1"), []);
});

test("memory listReviewEvents: since and limit, capped at 2000", async () => {
  const s = createLearningMemory();
  const base = { conceptId: "qubit", questionKey: "q/1", source: "quiz", sourceId: null, correct: true, boxBefore: 0, boxAfter: 1, dueAtBefore: null };
  await s.saveReview(U1, [
    { ...base, answeredAt: "2026-12-01T00:00:00.000Z" },
    { ...base, answeredAt: "2026-12-05T00:00:00.000Z" },
    { ...base, answeredAt: "2026-12-09T00:00:00.000Z" },
  ], []);
  assert.equal((await s.listReviewEvents(U1, { since: "2026-12-04T00:00:00.000Z" })).length, 2);
  const one = await s.listReviewEvents(U1, { limit: 1 });
  assert.equal(one.length, 1);
  assert.equal(one[0].answeredAt, "2026-12-09T00:00:00.000Z");
  assert.equal((await s.listReviewEvents(U1, { limit: 99999 })).length, 3);
});

test("memory practice sets: create, get, complete once, list", async () => {
  const s = createLearningMemory();
  const items = [{ key: "qubits/q1", quizId: "qubits", questionId: "q1", concepts: ["qubit"], type: "single", prompt: "?", choices: null }];
  const row = { userId: U1, source: "mistakes", fromAttemptId: "att1", conceptIds: ["qubit"], items };
  const made = await s.createPracticeSet(row);
  assert.ok(made.id && made.createdAt);
  assert.equal(made.completedAt, null);
  assert.equal(made.score, null);
  assert.deepEqual(made.items, items);
  assert.equal(await s.getPracticeSet(U2, made.id), null, "other users cannot read it");
  assert.equal((await s.getPracticeSet(U1, made.id)).id, made.id);

  const results = [{ key: "qubits/q1", correct: true, explanation: "x", concepts: ["qubit"] }];
  const done = await s.completePracticeSet(U1, made.id, { score: 1, results });
  assert.equal(done.score, 1);
  assert.ok(done.completedAt);
  assert.deepEqual(done.results, results);
  assert.equal(await s.completePracticeSet(U1, made.id, { score: 0, results: [] }), null, "second completion refused");
  assert.equal((await s.getPracticeSet(U1, made.id)).score, 1);
  assert.equal(await s.completePracticeSet(U2, made.id, { score: 0, results: [] }), null);

  await s.createPracticeSet({ ...row, source: "review", fromAttemptId: null });
  const list = await s.listPracticeSets(U1, { limit: 10 });
  assert.equal(list.length, 2);
  assert.equal(list[0].source, "review", "newest first");
  assert.equal(list[0].itemCount, 1);
  assert.equal((await s.listPracticeSets(U1, { limit: 1 })).length, 1);
  assert.deepEqual(await s.listPracticeSets(U2, { limit: 10 }), []);
});

test("memory study plans: insert, latest, list since, followThrough", async () => {
  const s = createLearningMemory();
  const days = [
    { date: "2026-12-07", items: [{ id: "d1-i1", done: true }, { id: "d1-i2", done: false }] },
    { date: "2026-12-08", items: [{ id: "d2-i1", done: true }] },
  ];
  assert.equal(await s.getLatestStudyPlan(U1), null);
  const a = await s.insertStudyPlan({ userId: U1, weekStart: "2026-11-30", goal: null, summary: "old", days: [], source: "rules", model: null });
  assert.equal(a.followThrough.total, 0);
  const b = await s.insertStudyPlan({ userId: U1, weekStart: "2026-12-07", goal: "g", summary: "new", days, source: "ai", model: "m" });
  assert.deepEqual(b.followThrough, { done: 2, total: 3 });
  assert.equal(b.source, "ai");
  assert.equal((await s.getLatestStudyPlan(U1)).id, b.id);
  assert.equal(await s.getLatestStudyPlan(U2), null);
  assert.equal((await s.listStudyPlans(U1)).length, 2);
  assert.equal((await s.listStudyPlans(U1, { since: "2026-12-01" })).length, 1);
});

test("supabase getSettings: defaults when no row, maps columns when there is one", async () => {
  const none = createLearningStore(fake([{ data: null, error: null }]), quiet);
  assert.deepEqual(await none.getSettings(U1), { goal: null, dailyGoal: 2, timezone: "UTC", ketQuiet: false, updatedAt: null });
  const c = fake([{ data: { goal: "g", daily_goal: 3, timezone: "Asia/Kolkata", ket_quiet: true, updated_at: "t" }, error: null }]);
  const got = await createLearningStore(c, quiet).getSettings(U1);
  assert.deepEqual(got, { goal: "g", dailyGoal: 3, timezone: "Asia/Kolkata", ketQuiet: true, updatedAt: "t" });
  assert.equal(c.calls[0].table, "learner_settings");
  assert.deepEqual(op(c.calls[0], "eq"), ["eq", "user_id", U1]);
});

test("supabase upsertSettings writes only the patched columns, keyed on user_id", async () => {
  const c = fake([{ data: { goal: null, daily_goal: 5, timezone: "UTC", ket_quiet: false, updated_at: "t" }, error: null }]);
  const out = await createLearningStore(c, quiet).upsertSettings(U1, { dailyGoal: 5 });
  const [, row, o] = op(c.calls[0], "upsert");
  assert.equal(row.user_id, U1);
  assert.equal(row.daily_goal, 5);
  assert.ok(!("goal" in row) && !("timezone" in row) && !("ket_quiet" in row));
  assert.ok(row.updated_at);
  assert.deepEqual(o, { onConflict: "user_id" });
  assert.equal(out.dailyGoal, 5);
});

test("supabase saveReview inserts events, then upserts states on user_id,concept_id", async () => {
  const c = fake();
  await createLearningStore(c, quiet).saveReview(
    U1,
    [{ conceptId: "qubit", questionKey: "q/1", source: "quiz", sourceId: "a1", correct: false, boxBefore: 0, boxAfter: 1, dueAtBefore: null }],
    [{ conceptId: "qubit", box: 1, dueAt: "d", lastCorrect: false, lastReviewedAt: "t", consecutiveCorrect: 0, lapses: 1 }],
  );
  assert.deepEqual(c.calls.map((x) => x.table), ["review_events", "concept_review_state"]);
  const ev = op(c.calls[0], "insert")[1];
  assert.deepEqual(ev[0], { user_id: U1, concept_id: "qubit", question_key: "q/1", source: "quiz", source_id: "a1", correct: false, box_before: 0, box_after: 1, due_at_before: null });
  const [, st, o] = op(c.calls[1], "upsert");
  assert.deepEqual(st[0], { user_id: U1, concept_id: "qubit", box: 1, due_at: "d", last_correct: false, last_reviewed_at: "t", consecutive_correct: 0, lapses: 1 });
  assert.deepEqual(o, { onConflict: "user_id,concept_id" });
});

test("supabase saveReview skips empty lists and does not upsert states when the insert fails", async () => {
  const c = fake();
  await createLearningStore(c, quiet).saveReview(U1, [], []);
  assert.equal(c.calls.length, 0);
  const bad = fake([{ data: null, error: { code: "X", message: "secret detail" } }]);
  await assert.rejects(
    createLearningStore(bad, quiet).saveReview(U1, [{ conceptId: "qubit", questionKey: "q/1", source: "quiz", correct: true, boxBefore: 0, boxAfter: 1 }], [{ conceptId: "qubit", box: 1 }]),
    (e) => e.code === "DATA_ERROR" && !/secret/.test(e.message),
  );
  assert.equal(bad.calls.length, 1);
});

test("supabase listReviewEvents: newest first, since filter, limit capped at 2000", async () => {
  const c = fake([{ data: [{ id: 2, concept_id: "qubit", question_key: "q/1", source: "quiz", source_id: null, correct: true, box_before: 0, box_after: 1, due_at_before: null, answered_at: "t" }], error: null }]);
  const out = await createLearningStore(c, quiet).listReviewEvents(U1, { since: "2026-12-01", limit: 99999 });
  const call = c.calls[0];
  assert.deepEqual(op(call, "order"), ["order", "answered_at", { ascending: false }]);
  assert.deepEqual(op(call, "gte"), ["gte", "answered_at", "2026-12-01"]);
  assert.deepEqual(op(call, "limit"), ["limit", 2000]);
  assert.deepEqual(out[0], { id: 2, conceptId: "qubit", questionKey: "q/1", source: "quiz", sourceId: null, correct: true, boxBefore: 0, boxAfter: 1, dueAtBefore: null, answeredAt: "t" });
});

test("supabase listEventsBySource filters on user and source id", async () => {
  const c = fake([{ data: [], error: null }]);
  assert.deepEqual(await createLearningStore(c, quiet).listEventsBySource(U1, "s1"), []);
  const eqs = c.calls[0].ops.filter((o) => o[0] === "eq");
  assert.deepEqual(eqs, [["eq", "user_id", U1], ["eq", "source_id", "s1"]]);
});

test("supabase completePracticeSet updates only where completed_at is null; zero rows gives null", async () => {
  const c = fake([{ data: [], error: null }]);
  assert.equal(await createLearningStore(c, quiet).completePracticeSet(U1, "p1", { score: 0.5, results: [] }), null);
  const call = c.calls[0];
  assert.equal(call.table, "practice_sets");
  assert.deepEqual(op(call, "is"), ["is", "completed_at", null]);
  assert.deepEqual(call.ops.filter((o) => o[0] === "eq"), [["eq", "id", "p1"], ["eq", "user_id", U1]]);
  const patch = op(call, "update")[1];
  assert.equal(patch.score, 0.5);
  assert.deepEqual(patch.results, []);
  assert.ok(patch.completed_at);

  const row = { id: "p1", source: "review", concept_ids: ["qubit"], items: [], created_at: "c", completed_at: "d", score: 0.5, results: [], from_attempt_id: null };
  const ok = await createLearningStore(fake([{ data: [row], error: null }]), quiet).completePracticeSet(U1, "p1", { score: 0.5, results: [] });
  assert.equal(ok.completedAt, "d");
  assert.equal(ok.score, 0.5);
});

test("supabase createPracticeSet, getPracticeSet, listPracticeSets map rows", async () => {
  const row = { id: "p1", source: "mistakes", concept_ids: ["qubit"], items: [{ key: "k" }], created_at: "c", completed_at: null, score: null, results: null, from_attempt_id: "a1" };
  const c = fake([{ data: row, error: null }, { data: row, error: null }, { data: null, error: null }, { data: [row], error: null }]);
  const s = createLearningStore(c, quiet);
  const made = await s.createPracticeSet({ userId: U1, source: "mistakes", fromAttemptId: "a1", conceptIds: ["qubit"], items: [{ key: "k" }] });
  assert.deepEqual(op(c.calls[0], "insert")[1], { user_id: U1, source: "mistakes", from_attempt_id: "a1", concept_ids: ["qubit"], items: [{ key: "k" }] });
  assert.deepEqual(made, { id: "p1", source: "mistakes", conceptIds: ["qubit"], items: [{ key: "k" }], createdAt: "c", completedAt: null, score: null, results: null, fromAttemptId: "a1" });
  assert.equal((await s.getPracticeSet(U1, "p1")).id, "p1");
  assert.equal(await s.getPracticeSet(U1, "nope"), null);
  const list = await s.listPracticeSets(U1, { limit: 5, since: "2026-12-01" });
  assert.equal(list[0].itemCount, 1);
  assert.deepEqual(op(c.calls[3], "limit"), ["limit", 5]);
  assert.deepEqual(op(c.calls[3], "gte"), ["gte", "created_at", "2026-12-01"]);
});

test("supabase study plans: insert maps the plan json, latest and list order newest first", async () => {
  const days = [{ date: "2026-12-07", items: [{ id: "d1-i1", done: true }, { id: "d1-i2", done: false }] }];
  const row = { id: "sp1", week_start: "2026-12-07", goal: "g", plan: { summary: "s", days }, source: "ai", model: "m", created_at: "c" };
  const c = fake([{ data: row, error: null }, { data: row, error: null }, { data: [row], error: null }, { data: null, error: null }]);
  const s = createLearningStore(c, quiet);
  const made = await s.insertStudyPlan({ userId: U1, weekStart: "2026-12-07", goal: "g", summary: "s", days, source: "ai", model: "m" });
  assert.deepEqual(op(c.calls[0], "insert")[1], { user_id: U1, week_start: "2026-12-07", goal: "g", plan: { summary: "s", days }, source: "ai", model: "m" });
  assert.deepEqual(made, { id: "sp1", weekStart: "2026-12-07", goal: "g", summary: "s", days, source: "ai", createdAt: "c", followThrough: { done: 1, total: 2 } });
  assert.equal((await s.getLatestStudyPlan(U1)).id, "sp1");
  assert.deepEqual(op(c.calls[1], "order"), ["order", "created_at", { ascending: false }]);
  assert.deepEqual(op(c.calls[1], "limit"), ["limit", 1]);
  assert.equal((await s.listStudyPlans(U1, { since: "2026-12-01" })).length, 1);
  assert.deepEqual(op(c.calls[2], "gte"), ["gte", "week_start", "2026-12-01"]);
  assert.equal(await s.getLatestStudyPlan(U2), null);
});
