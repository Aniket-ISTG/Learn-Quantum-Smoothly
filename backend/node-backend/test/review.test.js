const test = require("node:test");
const assert = require("node:assert/strict");
const {
  applyAnswer, reviewFromAnswers, pickMistakeItems, pickReviewItems, dueConcepts,
  skillNodes, weakConcepts, recordAnswers,
} = require("../lib/review");
const { CONCEPTS } = require("../content/concepts");

const DAY = 86400000;
const T0 = new Date("2026-12-01T10:00:00.000Z");
const at = (days) => new Date(T0.getTime() + days * DAY);
const iso = (d) => new Date(d).toISOString();

test("applyAnswer walks 0 -> 1 -> 2 -> 3 -> graduated with 1/3/7 day due dates", () => {
  let s = applyAnswer(null, false, at(0));
  assert.equal(s.box, 1);
  assert.equal(s.dueAt, iso(at(1)));
  assert.equal(s.lapses, 1);
  assert.equal(s.consecutiveCorrect, 0);

  s = applyAnswer(s, true, at(1));
  assert.equal(s.box, 2);
  assert.equal(s.dueAt, iso(at(4)));
  assert.equal(s.consecutiveCorrect, 1);

  s = applyAnswer(s, true, at(4));
  assert.equal(s.box, 3);
  assert.equal(s.dueAt, iso(at(11)));

  s = applyAnswer(s, true, at(11));
  assert.equal(s.box, 3);
  assert.equal(s.dueAt, null);
  assert.equal(s.consecutiveCorrect, 3);
  assert.equal(s.lapses, 1);
  assert.equal(s.lastCorrect, true);
  assert.equal(s.lastReviewedAt, iso(at(11)));
});

test("a wrong answer at box 3 resets to box 1 and counts a lapse", () => {
  const s = applyAnswer({ conceptId: "hadamard", box: 3, dueAt: iso(at(5)), lapses: 1, consecutiveCorrect: 3 }, false, at(6));
  assert.equal(s.box, 1);
  assert.equal(s.dueAt, iso(at(7)));
  assert.equal(s.lapses, 2);
  assert.equal(s.consecutiveCorrect, 0);
  assert.equal(s.lastCorrect, false);
});

test("a never-missed concept answered correctly stays unscheduled", () => {
  let s = applyAnswer(null, true, at(0));
  assert.equal(s.box, 0);
  assert.equal(s.dueAt, null);
  assert.equal(s.lapses, 0);
  s = applyAnswer(s, true, at(1));
  assert.equal(s.box, 0);
  assert.equal(s.dueAt, null);
  assert.equal(s.consecutiveCorrect, 2);
});

test("applyAnswer does not mutate its input", () => {
  const before = { conceptId: "cnot", box: 1, dueAt: iso(at(1)), lapses: 1, consecutiveCorrect: 0 };
  const copy = { ...before };
  applyAnswer(before, true, at(1));
  assert.deepEqual(before, copy);
});

test("reviewFromAnswers: one state update per concept, one event per (question, concept)", () => {
  const answers = [
    { key: "gates/q1", concepts: ["hadamard", "pauli-gates"], correct: true },
    { key: "gates/q2", concepts: ["hadamard"], correct: false },
    { key: "gates/q3", concepts: ["cnot"], correct: true },
  ];
  const r = reviewFromAnswers({ states: [], answers, source: "quiz", sourceId: "a1", now: T0 });
  assert.equal(r.events.length, 4);
  assert.equal(r.states.length, 3);
  assert.deepEqual(r.updates.map((u) => u.conceptId), ["hadamard", "pauli-gates", "cnot"]);
  assert.deepEqual(r.missedConcepts, ["hadamard"]);

  const had = r.states.find((s) => s.conceptId === "hadamard");
  assert.equal(had.box, 1);
  assert.equal(had.lapses, 1);
  assert.deepEqual(r.updates[0], { conceptId: "hadamard", box: 1, dueAt: iso(at(1)) });
  const cnot = r.states.find((s) => s.conceptId === "cnot");
  assert.equal(cnot.box, 0);
  assert.equal(cnot.dueAt, null);

  const ev = r.events.find((e) => e.questionKey === "gates/q1" && e.conceptId === "hadamard");
  assert.equal(ev.correct, true, "event keeps the per-question result");
  assert.equal(ev.boxBefore, 0);
  assert.equal(ev.boxAfter, 1);
  assert.equal(ev.source, "quiz");
  assert.equal(ev.sourceId, "a1");
  assert.equal(ev.answeredAt, iso(T0));
  assert.equal(ev.dueAtBefore, null);
});

test("reviewFromAnswers advances existing states and records dueAtBefore", () => {
  const states = [{ conceptId: "cnot", box: 1, dueAt: iso(at(0)), lapses: 1, consecutiveCorrect: 0 }];
  const r = reviewFromAnswers({
    states, answers: [{ key: "entanglement/q1", concepts: ["cnot"], correct: true }],
    source: "review", sourceId: null, now: at(0),
  });
  assert.equal(r.states[0].box, 2);
  assert.equal(r.events[0].boxBefore, 1);
  assert.equal(r.events[0].boxAfter, 2);
  assert.equal(r.events[0].dueAtBefore, iso(at(0)));
  assert.deepEqual(r.missedConcepts, []);
  assert.equal(states[0].box, 1, "input states untouched");
});

test("reviewFromAnswers ignores unknown concept ids", () => {
  const r = reviewFromAnswers({
    states: [], answers: [{ key: "gates/q1", concepts: ["nope"], correct: false }], source: "quiz", sourceId: "x", now: T0,
  });
  assert.deepEqual(r.events, []);
  assert.deepEqual(r.states, []);
});

const entry = (key, concepts) => ({ key, quizId: key.split("/")[0], moduleId: key.split("/")[0], question: { concepts } });

test("pickMistakeItems: up to 2 unseen questions per missed concept, else the missed one", () => {
  const bank = [
    entry("gates/a", ["hadamard"]), entry("gates/b", ["hadamard"]), entry("gates/c", ["hadamard"]),
    entry("gates/d", ["hadamard"]), entry("gates/e", ["cnot"]), entry("gates/f", ["cnot"]),
  ];
  const picked = pickMistakeItems({
    bank, missedConcepts: ["hadamard", "cnot"],
    attemptKeys: ["gates/a", "gates/e"], missedKeys: ["gates/a", "gates/e"],
  });
  // hadamard: b, c (not a, answered); cnot: f only unseen, so just f
  assert.deepEqual(picked.map((p) => p.key), ["gates/b", "gates/c", "gates/f"]);
});

test("pickMistakeItems falls back to the missed question when nothing else is tagged", () => {
  const bank = [entry("gates/a", ["hadamard"])];
  const picked = pickMistakeItems({ bank, missedConcepts: ["hadamard"], attemptKeys: ["gates/a"], missedKeys: ["gates/a"] });
  assert.deepEqual(picked.map((p) => p.key), ["gates/a"]);
});

test("pickMistakeItems caps at 8 and keeps a stable order without duplicates", () => {
  const concepts = ["hadamard", "cnot", "pauli-gates", "interference", "born-rule"];
  const bank = [];
  for (const c of concepts) for (let i = 0; i < 4; i++) bank.push(entry(`gates/${c}-${i}`, [c, "qubit-state"]));
  const args = { bank, missedConcepts: concepts, attemptKeys: [], missedKeys: [] };
  const a = pickMistakeItems(args);
  const b = pickMistakeItems(args);
  assert.equal(a.length, 8);
  assert.deepEqual(a.map((p) => p.key), b.map((p) => p.key));
  assert.equal(new Set(a.map((p) => p.key)).size, 8);
  assert.deepEqual(a.map((p) => p.key).slice(0, 4), ["gates/hadamard-0", "gates/hadamard-1", "gates/cnot-0", "gates/cnot-1"]);
});

test("dueConcepts: due only, most overdue first, then more lapses", () => {
  const states = [
    { conceptId: "cnot", box: 1, dueAt: iso(at(-1)), lapses: 1 },
    { conceptId: "hadamard", box: 2, dueAt: iso(at(-3)), lapses: 1 },
    { conceptId: "born-rule", box: 1, dueAt: iso(at(-1)), lapses: 4 },
    { conceptId: "bell-states", box: 2, dueAt: iso(at(2)), lapses: 1 },
    { conceptId: "qubit-state", box: 0, dueAt: null, lapses: 0 },
    { conceptId: "ghz-states", box: 3, dueAt: null, lapses: 2 },
  ];
  assert.deepEqual(dueConcepts(states, T0).map((s) => s.conceptId), ["hadamard", "born-rule", "cnot"]);
});

test("pickReviewItems: one per due concept, skips keys from the last 14 days, cap 8", () => {
  const bank = [entry("gates/a", ["hadamard"]), entry("gates/b", ["hadamard"]), entry("gates/c", ["cnot"])];
  const states = [
    { conceptId: "hadamard", box: 1, dueAt: iso(at(-2)), lapses: 1 },
    { conceptId: "cnot", box: 1, dueAt: iso(at(-1)), lapses: 1 },
  ];
  const recentSets = [
    { createdAt: iso(at(-13)), items: [{ key: "gates/a" }] },
    { createdAt: iso(at(-15)), items: [{ key: "gates/c" }, { key: "gates/b" }] },
  ];
  let picked = pickReviewItems({ states, bank, recentSets, now: T0 });
  // a is inside 14 days so excluded, b is older than 14 days so allowed
  assert.deepEqual(picked.map((p) => p.key), ["gates/b", "gates/c"]);

  // no alternative: the excluded question is used rather than dropping the concept
  picked = pickReviewItems({
    states: [states[1]], bank, now: T0,
    recentSets: [{ createdAt: iso(at(-1)), items: [{ key: "gates/c" }] }],
  });
  assert.deepEqual(picked.map((p) => p.key), ["gates/c"]);

  const many = CONCEPTS.slice(0, 12);
  const big = pickReviewItems({
    states: many.map((c) => ({ conceptId: c.id, box: 1, dueAt: iso(at(-1)), lapses: 1 })),
    bank: many.map((c, i) => entry(`gates/q${i}`, [c.id])), recentSets: [], now: T0,
  });
  assert.equal(big.length, 8);
});

test("pickReviewItems never repeats a question shared by two due concepts", () => {
  const bank = [entry("gates/a", ["hadamard", "cnot"]), entry("gates/b", ["cnot"])];
  const states = [
    { conceptId: "hadamard", box: 1, dueAt: iso(at(-2)), lapses: 1 },
    { conceptId: "cnot", box: 1, dueAt: iso(at(-1)), lapses: 1 },
  ];
  const picked = pickReviewItems({ states, bank, recentSets: [], now: T0 });
  assert.deepEqual(picked.map((p) => p.key), ["gates/a", "gates/b"]);
});

const ev = (conceptId, correct, days) => ({ conceptId, questionKey: "gates/q", correct, answeredAt: iso(at(days)) });
const node = (nodes, id) => nodes.find((n) => n.id === id);

test("skillNodes: status rules and mastery over the last 10 events", () => {
  const states = [
    { conceptId: "cnot", box: 1, dueAt: iso(at(1)), lapses: 1 },
    { conceptId: "hadamard", box: 0, dueAt: null, lapses: 0 },
    { conceptId: "bell-states", box: 3, dueAt: null, lapses: 1 },
    { conceptId: "born-rule", box: 2, dueAt: iso(at(3)), lapses: 1 },
    { conceptId: "ghz-states", box: 1, dueAt: iso(at(3)), lapses: 1 },
  ];
  const events = [
    ev("cnot", false, 0), // weak: last wrong
    ev("hadamard", true, 0), ev("hadamard", true, 1), // mastered: lapses 0, 2 correct, last correct
    ev("bell-states", false, 0), ev("bell-states", true, 2), // graduated
    ev("born-rule", false, 0), ev("born-rule", true, 1), // learning
    ev("ghz-states", false, 0), ev("ghz-states", true, 1), // weak: box 1 with lapses
  ];
  const nodes = skillNodes(states, events);
  assert.equal(nodes.length, CONCEPTS.length);
  assert.equal(node(nodes, "cnot").status, "weak");
  assert.equal(node(nodes, "hadamard").status, "mastered");
  assert.equal(node(nodes, "bell-states").status, "mastered");
  assert.equal(node(nodes, "born-rule").status, "learning");
  assert.equal(node(nodes, "ghz-states").status, "weak");
  assert.equal(node(nodes, "qubit-state").status, "not-started");
  assert.equal(node(nodes, "qubit-state").mastery, null);
  assert.deepEqual(node(nodes, "born-rule").evidence, { correct: 1, total: 2 });
  assert.equal(node(nodes, "born-rule").mastery, 0.5);
  assert.equal(node(nodes, "cnot").dueAt, iso(at(1)));
  assert.equal(node(nodes, "qubit-state").box, 0);
});

test("skillNodes mastery uses only the newest 10 events, whatever the input order", () => {
  const events = [];
  for (let i = 0; i < 4; i++) events.push(ev("cnot", false, i));
  for (let i = 4; i < 14; i++) events.push(ev("cnot", true, i));
  const forward = node(skillNodes([], events), "cnot");
  const reversed = node(skillNodes([], [...events].reverse()), "cnot");
  assert.equal(forward.mastery, 1);
  assert.deepEqual(forward.evidence, { correct: 10, total: 10 });
  assert.deepEqual(reversed.evidence, forward.evidence);
});

test("weakConcepts: weak only, lapses desc then newest wrong, limited, with the first lesson", () => {
  const states = [
    { conceptId: "cnot", box: 1, dueAt: iso(at(1)), lapses: 1 },
    { conceptId: "born-rule", box: 1, dueAt: iso(at(1)), lapses: 3 },
    { conceptId: "hadamard", box: 1, dueAt: iso(at(1)), lapses: 1 },
    { conceptId: "ghz-states", box: 2, dueAt: iso(at(3)), lapses: 1 },
  ];
  const events = [
    ev("cnot", false, 1), ev("born-rule", false, 0), ev("hadamard", false, 5), ev("ghz-states", false, 0), ev("ghz-states", true, 1),
  ];
  const weak = weakConcepts(states, events, 10);
  assert.deepEqual(weak.map((w) => w.conceptId), ["born-rule", "hadamard", "cnot"]);
  assert.equal(weak[0].lapses, 3);
  assert.equal(weak[0].lessonId, "measurement/born-rule");
  assert.equal(weak[0].lastWrongAt, iso(at(0)));
  assert.equal(weak[0].title, "Born rule");
  assert.equal(weakConcepts(states, events, 2).length, 2);
});

test("recordAnswers loads states, runs reviewFromAnswers and saves once", async () => {
  const calls = [];
  const store = {
    listReviewStates: async (u) => { calls.push(["list", u]); return []; },
    saveReview: async (u, events, states) => { calls.push(["save", u, events, states]); },
  };
  const r = await recordAnswers(store, "user-1", {
    answers: [{ key: "gates/q1", concepts: ["hadamard"], correct: false }], source: "quiz", sourceId: "a1", now: T0,
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], ["list", "user-1"]);
  assert.equal(calls[1][0], "save");
  assert.equal(calls[1][2], r.events);
  assert.equal(calls[1][3], r.states);
  assert.deepEqual(r.missedConcepts, ["hadamard"]);
});

test("recordAnswers with nothing to record does not write", async () => {
  let saved = false;
  const store = { listReviewStates: async () => [], saveReview: async () => { saved = true; } };
  const r = await recordAnswers(store, "u", { answers: [], source: "quiz", sourceId: "a", now: T0 });
  assert.equal(saved, false);
  assert.deepEqual(r.events, []);
});
