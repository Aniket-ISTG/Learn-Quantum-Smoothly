import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { greeting, streakLabel, goalLabel } from "../greeting.ts";

const NOW = new Date("2026-12-11T10:00:00Z");

function fixture(over = {}) {
  return {
    user: { displayName: null },
    settings: { goal: null, dailyGoal: 3, timezone: "UTC", ketQuiet: false, updatedAt: "2026-12-01T00:00:00Z" },
    streak: { current: 0, best: 0, previous: 0, todayDone: false, brokenYesterday: false, lastActiveDay: null },
    dailyGoal: { target: 3, done: 0, met: false },
    reviews: { dueCount: 0, nextDueAt: null, due: [] },
    weakConcepts: [],
    lastActivity: null,
    studyPlan: null,
    generatedAt: "2026-12-11T09:59:00Z",
    ...over,
  };
}

const due = (title, conceptId = title.toLowerCase()) => ({
  conceptId,
  title,
  moduleId: "qubits",
  lessonId: "qubits/bloch-sphere",
  box: 1,
  dueAt: "2026-12-10T00:00:00Z",
  lapses: 0,
});

const weak = [
  { conceptId: "phase", title: "Relative phase", lessonId: "superposition/interference", lapses: 3, lastWrongAt: null },
];
const planItem = {
  id: "p1",
  kind: "lesson",
  ref: "gates/rotations",
  title: "Rotations",
  conceptIds: [],
  minutes: 12,
  why: "",
  done: false,
};
const last = { type: "quiz", id: "qubits", title: "Qubits quiz", moduleId: "qubits", at: "2026-12-09T09:00:00Z" };

const everything = () =>
  fixture({
    streak: { current: 0, best: 5, previous: 5, todayDone: false, brokenYesterday: true, lastActiveDay: "2026-12-09" },
    reviews: { dueCount: 2, nextDueAt: null, due: [due("Bell states"), due("Phase kickback")] },
    weakConcepts: weak,
    studyPlan: { id: "s", weekStart: "2026-12-07", today: [planItem] },
    lastActivity: last,
  });

describe("greeting order", () => {
  test("streak broken wins over everything", () => {
    const g = greeting(everything(), NOW);
    assert.match(g.text, /5-day streak/);
    assert.equal(g.mood, "concerned");
    assert.deepEqual(g.action, { label: "Pick a lesson", action: { kind: "link", href: "/learn" } });
  });

  test("reviews due wins over weak concept, plan and activity", () => {
    const s = everything();
    s.streak.brokenYesterday = false;
    const g = greeting(s, NOW);
    assert.match(g.text, /2 concepts/);
    assert.match(g.text, /Bell states and Phase kickback/);
    assert.equal(g.action.action.href, "/dashboard#reviews");
  });

  test("weak concept wins over plan and activity", () => {
    const s = everything();
    s.streak.brokenYesterday = false;
    s.reviews = { dueCount: 0, nextDueAt: null, due: [] };
    const g = greeting(s, NOW);
    assert.match(g.text, /Relative phase/);
    assert.match(g.text, /Interference/);
    assert.match(g.text, /3 times/);
    assert.equal(g.action.action.href, "/learn/superposition/interference");
  });

  test("plan item wins over last activity", () => {
    const s = everything();
    s.streak.brokenYesterday = false;
    s.reviews = { dueCount: 0, nextDueAt: null, due: [] };
    s.weakConcepts = [];
    const g = greeting(s, NOW);
    assert.match(g.text, /Rotations/);
    assert.match(g.text, /12 minutes/);
    assert.equal(g.action.action.href, "/learn/gates/rotations");
  });

  test("done plan items are skipped", () => {
    const s = fixture({
      studyPlan: { id: "s", weekStart: "2026-12-07", today: [{ ...planItem, done: true }] },
      lastActivity: last,
    });
    assert.match(greeting(s, NOW).text, /Qubits quiz/);
  });

  test("last activity says how long ago", () => {
    const g = greeting(fixture({ lastActivity: last }), NOW);
    assert.match(g.text, /You were on Qubits quiz/);
    assert.match(g.text, /2 days ago/);
    assert.equal(g.action, null);
  });

  test("new learner gets the first lesson and its minutes", () => {
    const g = greeting(fixture(), NOW);
    assert.match(g.text, /Start with Bits and qubits/);
    assert.match(g.text, /10 minutes/);
    assert.equal(g.action.action.href, "/learn/qubits/bits-and-qubits");
  });
});

describe("greeting text", () => {
  test("one due concept is singular", () => {
    const s = fixture({ reviews: { dueCount: 1, nextDueAt: null, due: [due("Bell states")] } });
    assert.match(greeting(s, NOW).text, /1 concept is due/);
  });

  test("more than two due concepts name two and count the rest", () => {
    const s = fixture({
      reviews: { dueCount: 4, nextDueAt: null, due: [due("A one"), due("B two"), due("C three"), due("D four")] },
    });
    const t = greeting(s, NOW).text;
    assert.match(t, /4 concepts/);
    assert.match(t, /A one and B two/);
    assert.match(t, /2 more/);
    assert.doesNotMatch(t, /C three/);
  });

  test("dueCount with no listed items still names the count", () => {
    const s = fixture({ reviews: { dueCount: 3, nextDueAt: null, due: [] } });
    assert.match(greeting(s, NOW).text, /3 concepts/);
  });

  test("uses the first word of displayName", () => {
    const g = greeting(fixture({ user: { displayName: "Aniket Sharma" } }), NOW);
    assert.match(g.text, /^Aniket, /);
    assert.doesNotMatch(g.text, /Sharma/);
  });

  test("a missing or blank displayName reads without a stray comma", () => {
    for (const displayName of [null, "", "   "]) {
      const t = greeting(fixture({ user: { displayName } }), NOW).text;
      assert.match(t, /^[A-Z0-9]/);
      assert.doesNotMatch(t, /^,|undefined|null/);
    }
  });

  test("never an exclamation mark", () => {
    for (const s of [everything(), fixture(), fixture({ lastActivity: last })]) {
      assert.doesNotMatch(greeting(s, NOW).text, /!/);
    }
  });
});

describe("labels", () => {
  const streak = { current: 4, best: 9, previous: 0, todayDone: true, brokenYesterday: false, lastActiveDay: null };
  test("streakLabel", () => {
    assert.equal(streakLabel(streak), "4-day streak");
    assert.equal(streakLabel({ ...streak, current: 0 }), "No streak yet");
  });
  test("goalLabel", () => {
    assert.equal(goalLabel({ target: 3, done: 1, met: false }), "1 of 3 today");
    assert.equal(goalLabel({ target: 3, done: 3, met: true }), "Goal met: 3 of 3");
  });
});
