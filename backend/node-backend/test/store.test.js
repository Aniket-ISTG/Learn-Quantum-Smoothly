const test = require("node:test");
const assert = require("node:assert/strict");
const { createMemoryStore } = require("../lib/store-memory");
const { createSupabaseStore, newJoinCode, JOIN_CODE_ALPHABET } = require("../lib/store-supabase");
const { GRADER_VERSION } = require("../lib/types");

const U1 = "u1";
const U2 = "u2";
const INST = "inst";

function mem() {
  return createMemoryStore({
    profiles: [
      { id: U1, email: "a@x.io", displayName: "Ann", role: "learner" },
      { id: U2, email: null, displayName: null, role: "learner" },
      { id: INST, email: "i@x.io", displayName: "Ira", role: "instructor" },
    ],
  });
}

test("both stores expose the same method names", () => {
  const names = (s) => Object.keys(s).filter((k) => typeof s[k] === "function").sort();
  assert.deepEqual(names(createMemoryStore()), names(createSupabaseStore({})));
  assert.ok(names(createMemoryStore()).includes("upsertLessonProgress"));
});

test("getProfile returns the profile or null", async () => {
  const s = mem();
  assert.deepEqual(await s.getProfile(U1), { id: U1, email: "a@x.io", displayName: "Ann", role: "learner" });
  assert.equal(await s.getProfile("nobody"), null);
});

test("lesson progress: started, completed, never back, time adds up", async () => {
  const s = mem();
  assert.deepEqual(await s.listLessonProgress(U1), []);
  const a = await s.upsertLessonProgress(U1, "qubits/intro", "started", 10);
  assert.equal(a.status, "started");
  assert.equal(a.moduleId, "qubits");
  assert.equal(a.timeSpentS, 10);
  assert.equal(a.completedAt, null);
  const b = await s.upsertLessonProgress(U1, "qubits/intro", "completed", 5);
  assert.equal(b.status, "completed");
  assert.equal(b.timeSpentS, 15);
  assert.ok(b.completedAt);
  const c = await s.upsertLessonProgress(U1, "qubits/intro", "started", 7);
  assert.equal(c.status, "completed");
  assert.equal(c.timeSpentS, 22);
  assert.equal(c.completedAt, b.completedAt);
  assert.equal((await s.listLessonProgress(U1)).length, 1);
  assert.deepEqual(await s.listLessonProgress(U2), []);
});

test("quiz attempts are stored per user", async () => {
  const s = mem();
  const r = await s.insertQuizAttempt({ userId: U1, quizId: "qubits", moduleId: "qubits", score: 0.5, correct: 1, total: 2, answers: { q1: "a" } });
  assert.ok(r.id && r.createdAt);
  assert.equal((await s.listQuizAttempts(U1)).length, 1);
  assert.equal((await s.listQuizAttempts(U2)).length, 0);
});

test("submissions are stored per user", async () => {
  const s = mem();
  const r = await s.insertSubmission({ userId: U1, challengeId: "c1", moduleId: "gates", kind: "circuit", passed: true, score: 1, cases: [], graderVersion: GRADER_VERSION });
  assert.ok(r.id && r.createdAt);
  assert.equal((await s.listSubmissions(U1)).length, 1);
  assert.equal((await s.listSubmissions(U2)).length, 0);
});

test("classes: create, list, join (idempotent), get, remove", async () => {
  const s = mem();
  const cls = await s.createClass(INST, "Period 1");
  assert.equal(cls.role, "owner");
  assert.equal(cls.memberCount, 0);
  assert.match(cls.joinCode, new RegExp(`^[${JOIN_CODE_ALPHABET}]{8}$`));

  assert.equal(await s.joinClass(U1, "ZZZZZZZZ"), null);
  const j = await s.joinClass(U1, cls.joinCode);
  assert.equal(j.role, "member");
  assert.equal(j.joinCode, null);
  assert.equal(j.memberCount, 1);
  assert.equal((await s.joinClass(U1, cls.joinCode)).memberCount, 1);

  const owned = await s.listClasses(INST);
  assert.equal(owned.length, 1);
  assert.equal(owned[0].joinCode, cls.joinCode);
  assert.equal(owned[0].memberCount, 1);
  assert.equal((await s.listClasses(U1))[0].role, "member");
  assert.deepEqual(await s.listClasses(U2), []);

  const got = await s.getClass(cls.id);
  assert.equal(got.class.instructorId, INST);
  assert.equal(got.members.length, 1);
  assert.equal(got.members[0].userId, U1);
  assert.equal(got.members[0].displayName, "Ann");
  assert.equal(await s.getClass("missing"), null);

  assert.equal(await s.removeMember(cls.id, U1), true);
  assert.equal(await s.removeMember(cls.id, U1), false);
  assert.equal((await s.getClass(cls.id)).members.length, 0);
});

test("join codes use the alphabet", () => {
  for (let i = 0; i < 200; i++) assert.match(newJoinCode(), /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
});

// recorded-call fake of the supabase-js query builder
function fakeClient(respond) {
  const calls = [];
  const client = {
    calls,
    from(table) {
      const q = { table, ops: [] };
      calls.push(q);
      const b = new Proxy({}, {
        get(_, prop) {
          if (prop === "then") {
            const res = respond(q);
            return (ok, bad) => Promise.resolve(res).then(ok, bad);
          }
          return (...args) => { q.ops.push([prop, ...args]); return b; };
        },
      });
      return b;
    },
  };
  return client;
}

test("insertQuizAttempt writes snake_case columns to quiz_attempts", async () => {
  const client = fakeClient(() => ({ data: { id: "att1", created_at: "2026-01-01T00:00:00Z" }, error: null }));
  const s = createSupabaseStore(client);
  const r = await s.insertQuizAttempt({ userId: U1, quizId: "qubits", moduleId: "qubits", score: 0.5, correct: 1, total: 2, answers: { q1: "a" } });
  assert.deepEqual(r, { id: "att1", createdAt: "2026-01-01T00:00:00Z" });
  assert.equal(client.calls.length, 1);
  const q = client.calls[0];
  assert.equal(q.table, "quiz_attempts");
  const insert = q.ops.find((o) => o[0] === "insert");
  const row = insert[1];
  assert.equal(row.user_id, U1);
  assert.equal(row.quiz_id, "qubits");
  assert.equal(row.module_id, "qubits");
  assert.equal(row.score, 0.5);
  assert.equal(row.correct, 1);
  assert.equal(row.total, 2);
  assert.deepEqual(row.answers, { q1: "a" });
  assert.equal(row.grader_version, GRADER_VERSION);
  assert.equal(Object.keys(row).some((k) => /[A-Z]/.test(k)), false);
});

test("supabase store maps an error to DATA_ERROR without leaking detail", async () => {
  const client = fakeClient(() => ({ data: null, error: { message: "secret detail", code: "XX" } }));
  const s = createSupabaseStore(client, { log: () => {} });
  await assert.rejects(s.getProfile(U1), (e) => e.code === "DATA_ERROR" && !/secret/.test(e.message));
});

test("createClass retries a unique conflict up to 3 times", async () => {
  let n = 0;
  const client = fakeClient((q) => {
    if (q.table !== "classes") return { data: [], error: null };
    n++;
    if (n < 3) return { data: null, error: { code: "23505", message: "dup" } };
    return { data: { id: "c1", name: "N", instructor_id: U1, join_code: "ABCDEFGH", created_at: "t" }, error: null };
  });
  const s = createSupabaseStore(client, { log: () => {} });
  const c = await s.createClass(U1, "N");
  assert.equal(n, 3);
  assert.equal(c.id, "c1");
  n = 0;
  const bad = fakeClient(() => ({ data: null, error: { code: "23505", message: "dup" } }));
  await assert.rejects(createSupabaseStore(bad, { log: () => {} }).createClass(U1, "N"), (e) => e.code === "DATA_ERROR");
  assert.equal(bad.calls.length, 3);
});

test("upsertLessonProgress calls record_lesson_progress with the rpc arguments", async () => {
  const rpcs = [];
  const client = {
    calls: [],
    rpc(name, args) {
      rpcs.push([name, args]);
      return Promise.resolve({ data: { lesson_id: "qubits/intro", module_id: "qubits", status: "completed", time_spent_s: 15, completed_at: "t1", updated_at: "t2" }, error: null });
    },
    from() { throw new Error("no select-then-upsert"); },
  };
  const out = await createSupabaseStore(client).upsertLessonProgress(U1, "qubits/intro", "started", 5);
  assert.deepEqual(rpcs, [["record_lesson_progress", { p_user: U1, p_lesson: "qubits/intro", p_status: "started", p_time: 5 }]]);
  assert.deepEqual(out, { lessonId: "qubits/intro", moduleId: "qubits", status: "completed", timeSpentS: 15, completedAt: "t1", updatedAt: "t2" });
});

test("bumpQbraidUsage calls the rpc and returns its boolean", async () => {
  const rpcs = [];
  const client = { rpc(name, args) { rpcs.push([name, args]); return Promise.resolve({ data: false, error: null }); } };
  assert.equal(await createSupabaseStore(client).bumpQbraidUsage("2026-12-11", 20), false);
  assert.deepEqual(rpcs, [["bump_qbraid_usage", { p_day: "2026-12-11", p_limit: 20 }]]);
});

test("memory bumpQbraidUsage stops at the limit", async () => {
  const s = mem();
  assert.equal(await s.bumpQbraidUsage("d", 2), true);
  assert.equal(await s.bumpQbraidUsage("d", 2), true);
  assert.equal(await s.bumpQbraidUsage("d", 2), false);
  assert.equal(await s.bumpQbraidUsage("d2", 2), true);
});

test("listActivityForUsers chunks 101 users into 2 chunks of 3 queries", async () => {
  const client = fakeClient(() => ({ data: [], error: null }));
  const ids = Array.from({ length: 101 }, (_, i) => `u${i}`);
  const out = await createSupabaseStore(client).listActivityForUsers(ids);
  assert.equal(client.calls.length, 6);
  const sizes = client.calls.map((q) => q.ops.find((o) => o[0] === "in")[2].length);
  assert.deepEqual(sizes, [100, 100, 100, 1, 1, 1]);
  assert.deepEqual(client.calls.slice(0, 3).map((q) => q.table).sort(), ["challenge_submissions", "lesson_progress", "quiz_attempts"]);
  assert.equal(out.size, 101);
  assert.deepEqual(out.get("u0"), { lessons: [], quizAttempts: [], submissions: [] });
  assert.equal((await createSupabaseStore(fakeClient(() => ({ data: [], error: null }))).listActivityForUsers([])).size, 0);
});

test("listActivityForUsers groups rows by user", async () => {
  const client = fakeClient((q) => {
    if (q.table === "lesson_progress") return { data: [{ user_id: "a", lesson_id: "m/l", module_id: "m", status: "started", time_spent_s: 1, completed_at: null, updated_at: "t" }], error: null };
    if (q.table === "quiz_attempts") return { data: [{ id: "q", user_id: "b", quiz_id: "m", module_id: "m", score: "0.5", correct: 1, total: 2, created_at: "t" }], error: null };
    return { data: [], error: null };
  });
  const out = await createSupabaseStore(client).listActivityForUsers(["a", "b"]);
  assert.equal(out.get("a").lessons[0].lessonId, "m/l");
  assert.equal(out.get("b").quizAttempts[0].score, 0.5);
  assert.equal(out.get("a").quizAttempts.length, 0);
});

test("memory upsertLessonProgress: overlapping calls keep completed and sum time", async () => {
  const s = mem();
  await Promise.all([
    s.upsertLessonProgress(U1, "qubits/intro", "completed", 5),
    s.upsertLessonProgress(U1, "qubits/intro", "started", 7),
  ]);
  const [p] = await s.listLessonProgress(U1);
  assert.equal(p.status, "completed");
  assert.equal(p.timeSpentS, 12);
  assert.ok(p.completedAt);
});

test("memory listActivityForUsers returns per-user activity", async () => {
  const s = mem();
  await s.upsertLessonProgress(U1, "qubits/intro", "started", 1);
  await s.insertQuizAttempt({ userId: U1, quizId: "qubits", moduleId: "qubits", score: 1, correct: 1, total: 1, answers: {} });
  const out = await s.listActivityForUsers([U1, U2]);
  assert.equal(out.get(U1).lessons.length, 1);
  assert.equal(out.get(U1).quizAttempts.length, 1);
  assert.deepEqual(out.get(U2), { lessons: [], quizAttempts: [], submissions: [] });
});
