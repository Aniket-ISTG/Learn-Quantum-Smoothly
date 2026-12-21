const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { createRouter } = require("../lib/router");
const { createMemoryStore } = require("../lib/store-memory");
const { createLearningMemory } = require("../lib/stores/learning-memory");
const { recordAnswers } = require("../lib/review");
const { AiSchemaError, AiUnavailableError } = require("../ai/grok");
const { weekStartOf, weekDates } = require("../ai/study-plan");
const planRoutes = require("../routes/study-plan").routes;

let counter = 0;

async function setup(generateStructured) {
  // Fresh user ids per setup: the router's rate buckets are process-wide and keyed by user.
  counter += 1;
  const TOKENS = {
    tok_a: { id: `u-ann-${counter}`, email: "ann@example.com", displayName: "Ann Q", role: "learner" },
    tok_b: { id: `u-bob-${counter}`, email: "bob@example.com", displayName: "Bob", role: "learner" },
  };
  const store = Object.assign(createMemoryStore({ profiles: Object.values(TOKENS) }), createLearningMemory());
  const authenticate = async (req) => TOKENS[(req.headers.authorization || "").replace("Bearer ", "")] || null;
  const router = createRouter(planRoutes, { authenticate, store, supabase: null, executor: null, generateStructured });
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
  return { store, call, ann: TOKENS.tok_a.id, close: () => new Promise((r) => server.close(r)) };
}

const thisWeek = () => weekDates(weekStartOf(new Date(), "UTC"));
const allItems = (plan) => plan.days.flatMap((d) => d.items);

test("weekStartOf returns the Monday in the learner timezone", () => {
  // Sunday 2026-12-13 23:30 UTC is already Monday 14th in Asia/Kolkata (+05:30).
  const at = new Date("2026-12-13T23:30:00Z");
  assert.equal(weekStartOf(at, "UTC"), "2026-12-07");
  assert.equal(weekStartOf(at, "Asia/Kolkata"), "2026-12-14");
  assert.equal(weekDates("2026-12-07").length, 7);
});

test("invented ids are dropped, minutes clamped, at most 4 per day, 7 dated days", async (t) => {
  const dates = thisWeek();
  const fake = async () => ({
    summary: "Plan",
    days: [
      {
        date: dates[0],
        items: [
          { kind: "lesson", ref: "qubits/bits-and-qubits", minutes: 500, why: "x".repeat(900) },
          { kind: "lesson", ref: "qubits/../../logout?x=", minutes: 10, why: "bad" },
          { kind: "lesson", ref: "qubits/made-up", minutes: 10, why: "bad" },
          { kind: "quiz", ref: "not-a-module", minutes: 10, why: "bad" },
          { kind: "challenge", ref: "prepare-minus", minutes: 1, why: "ok" },
          { kind: "lesson", ref: "gates/pauli-gates", minutes: 10, why: "ok" },
          { kind: "lesson", ref: "gates/phase-gates", minutes: 10, why: "ok" },
          { kind: "lesson", ref: "gates/rotations", minutes: 10, why: "over the cap" },
        ],
      },
      { date: "1999-01-01", items: [{ kind: "lesson", ref: "qubits/dirac-notation", minutes: 10, why: "wrong date" }] },
    ],
  });
  const s = await setup(fake);
  t.after(s.close);
  const r = await s.call("POST", "/api/ai/study-plan", "tok_a", { goal: "learn Grover" });
  assert.equal(r.status, 200);
  const { plan } = r.body;
  assert.equal(plan.source, "ai");
  assert.equal(plan.days.length, 7);
  assert.deepEqual(plan.days.map((d) => d.date), dates);
  assert.deepEqual(plan.days[0].items.map((i) => i.ref), ["qubits/bits-and-qubits", "prepare-minus", "gates/pauli-gates", "gates/phase-gates"]);
  assert.equal(plan.days[0].items[0].minutes, 60);
  assert.equal(plan.days[0].items[0].why.length, 300);
  assert.equal(plan.days[0].items[1].minutes, 5);
  assert.equal(plan.days[0].items[0].id, "d1-i1");
  assert.equal(plan.days[0].items[0].title, "Bits and qubits");
  assert.equal(allItems(plan).length, 4);
  assert.deepEqual(plan.followThrough, { done: 0, total: 4 });
});

test("rules fallback puts due reviews first; goal is saved to settings", async (t) => {
  const s = await setup(undefined);
  t.after(s.close);
  const tenDaysAgo = new Date(Date.now() - 10 * 86400000);
  await recordAnswers(s.store, s.ann, {
    answers: [{ key: "qubits/q1", concepts: ["qubit-state"], correct: false }],
    source: "quiz", sourceId: crypto.randomUUID(), now: tenDaysAgo,
  });
  const r = await s.call("POST", "/api/ai/study-plan", "tok_a", { goal: "  understand qubits  ", minutesPerDay: 30 });
  assert.equal(r.status, 200);
  const items = allItems(r.body.plan);
  assert.equal(r.body.plan.source, "rules");
  assert.equal(items[0].kind, "review");
  assert.equal(items[0].ref, "review");
  assert.deepEqual(items[0].conceptIds, ["qubit-state"]);
  assert.ok(items.some((i) => i.kind === "lesson" && i.ref === "qubits/bits-and-qubits"));
  assert.ok(r.body.plan.days.every((d) => d.items.length <= 4));
  assert.equal((await s.store.getSettings(s.ann)).goal, "understand qubits");
  assert.equal(r.body.plan.goal, "understand qubits");
});

test("a schema error is retried once; two failures or an outage fall back to rules", async (t) => {
  const dates = thisWeek();
  let calls = 0;
  const flaky = async () => {
    calls += 1;
    if (calls === 1) throw new AiSchemaError();
    return { summary: "ok", days: [{ date: dates[0], items: [{ kind: "lesson", ref: "qubits/dirac-notation", minutes: 10, why: "y" }] }] };
  };
  const s1 = await setup(flaky);
  t.after(s1.close);
  const a = await s1.call("POST", "/api/ai/study-plan", "tok_a", {});
  assert.equal(a.body.plan.source, "ai");
  assert.equal(calls, 2);

  let n = 0;
  const bad = async () => { n += 1; throw new AiSchemaError(); };
  const s2 = await setup(bad);
  t.after(s2.close);
  const b = await s2.call("POST", "/api/ai/study-plan", "tok_a", {});
  assert.equal(b.status, 200);
  assert.equal(b.body.plan.source, "rules");
  assert.equal(n, 2);

  const s3 = await setup(async () => { throw new AiUnavailableError("down"); });
  t.after(s3.close);
  const c = await s3.call("POST", "/api/ai/study-plan", "tok_a", {});
  assert.equal(c.status, 200);
  assert.equal(c.body.plan.source, "rules");
});

test("an item becomes done when its lesson is completed inside the week", async (t) => {
  const dates = thisWeek();
  const fake = async () => ({
    summary: "s",
    days: [{ date: dates[6], items: [
      { kind: "lesson", ref: "qubits/bits-and-qubits", minutes: 10, why: "a" },
      { kind: "lesson", ref: "qubits/dirac-notation", minutes: 10, why: "b" },
    ] }],
  });
  const s = await setup(fake);
  t.after(s.close);
  await s.call("POST", "/api/ai/study-plan", "tok_a", {});
  let got = await s.call("GET", "/api/study-plan", "tok_a");
  assert.deepEqual(got.body.plan.followThrough, { done: 0, total: 2 });

  await s.store.upsertLessonProgress(s.ann, "qubits/bits-and-qubits", "completed", 60);
  got = await s.call("GET", "/api/study-plan", "tok_a");
  const items = allItems(got.body.plan);
  assert.equal(items.find((i) => i.ref === "qubits/bits-and-qubits").done, true);
  assert.equal(items.find((i) => i.ref === "qubits/dirac-notation").done, false);
  assert.deepEqual(got.body.plan.followThrough, { done: 1, total: 2 });
});

test("a lesson completed before the plan's week does not count", async (t) => {
  const s = await setup(undefined);
  t.after(s.close);
  const row = await s.store.upsertLessonProgress(s.ann, "qubits/bits-and-qubits", "completed", 60);
  assert.ok(row.completedAt);
  const saved = await s.store.insertStudyPlan({
    userId: s.ann, weekStart: "2020-01-06", goal: null, summary: "old", source: "rules",
    days: weekDates("2020-01-06").map((date, i) => ({
      date, items: i === 0 ? [{ id: "d1-i1", kind: "lesson", ref: "qubits/bits-and-qubits", title: "t", conceptIds: [], minutes: 10, why: "", done: false }] : [],
    })),
  });
  assert.ok(saved.id);
  const got = await s.call("GET", "/api/study-plan", "tok_a");
  assert.deepEqual(got.body.plan.followThrough, { done: 0, total: 1 });
});

test("the prompt contains the goal but no user id, email or name", async (t) => {
  let seen;
  const fake = async (opts) => { seen = opts; return { summary: "s", days: [] }; };
  const s = await setup(fake);
  t.after(s.close);
  await s.call("POST", "/api/ai/study-plan", "tok_a", { goal: "prepare for the Grover interview" });
  const text = `${seen.system}\n${seen.user}`;
  assert.match(text, /prepare for the Grover interview/);
  for (const secret of [s.ann, "ann@example.com", "Ann Q"]) assert.ok(!text.includes(secret), secret);
  assert.equal(seen.schemaName, "study_plan");
  assert.equal(seen.schema.additionalProperties, false);
});

test("validation, scoping and auth", async (t) => {
  const s = await setup(undefined);
  t.after(s.close);
  assert.equal((await s.call("POST", "/api/ai/study-plan", null, {})).status, 401);
  assert.equal((await s.call("GET", "/api/study-plan", null)).status, 401);
  assert.equal((await s.call("POST", "/api/ai/study-plan", "tok_a", { goal: "x".repeat(501) })).status, 400);
  assert.equal((await s.call("POST", "/api/ai/study-plan", "tok_a", { minutesPerDay: 5 })).status, 400);
  assert.equal((await s.call("POST", "/api/ai/study-plan", "tok_a", { minutesPerDay: 20.5 })).status, 400);
  assert.deepEqual((await s.call("GET", "/api/study-plan", "tok_a")).body, { plan: null });
  await s.call("POST", "/api/ai/study-plan", "tok_a", {});
  assert.deepEqual((await s.call("GET", "/api/study-plan", "tok_b")).body, { plan: null });
});
