const test = require("node:test");
const assert = require("node:assert/strict");
const { summarizeLearner, summarizeClass } = require("../lib/analytics");
const { MODULE_IDS } = require("../lib/types");

const NOW = new Date("2026-12-10T12:00:00.000Z");
const day = (d, h = 9) => `${d}T${String(h).padStart(2, "0")}:00:00.000Z`;

const lesson = (lessonId, status, at, timeSpentS = 0) => ({
  lessonId,
  moduleId: lessonId.split("/")[0],
  status,
  timeSpentS,
  completedAt: status === "completed" ? at : null,
  updatedAt: at,
});
const quiz = (moduleId, score, at, quizId = moduleId) => ({ id: `${quizId}-${at}-${score}`, quizId, moduleId, score, correct: 0, total: 5, createdAt: at });
const sub = (challengeId, moduleId, passed, at) => ({ id: `${challengeId}-${at}`, challengeId, moduleId, kind: "circuit", passed, score: passed ? 1 : 0, createdAt: at });

const mod = (a, id) => a.modules.find((m) => m.moduleId === id);

test("empty learner: 12 modules in order, all not-started, nextModule = first", () => {
  const a = summarizeLearner({ lessons: [], quizAttempts: [], submissions: [] }, NOW);
  assert.deepEqual(a.modules.map((m) => m.moduleId), [...MODULE_IDS]);
  assert.ok(a.modules.every((m) => m.status === "not-started" && m.quizBest === null && m.quizAttempts === 0));
  assert.equal(a.modules[0].title, "Qubits");
  assert.deepEqual(a.totals, { lessonsCompleted: 0, quizzesTaken: 0, quizAverage: null, challengesPassed: 0, timeSpentS: 0 });
  assert.deepEqual(a.recent, []);
  assert.equal(a.streakDays, 0);
  assert.deepEqual(a.weakModules, []);
  assert.equal(a.nextModule, "qubits");
});

test("missing arrays are treated as empty", () => {
  const a = summarizeLearner({}, NOW);
  assert.equal(a.modules.length, 12);
});

test("status: mastered needs a completed lesson and quizBest >= 0.8", () => {
  const a = summarizeLearner({
    lessons: [lesson("qubits/intro", "completed", day("2026-12-09")), lesson("gates/intro", "started", day("2026-12-09"))],
    quizAttempts: [quiz("qubits", 0.8, day("2026-12-09")), quiz("gates", 0.9, day("2026-12-09"))],
    submissions: [],
  }, NOW);
  assert.equal(mod(a, "qubits").status, "mastered");
  // quiz 0.9 but no completed lesson: not mastered, in progress
  assert.equal(mod(a, "gates").status, "in-progress");
  assert.equal(mod(a, "gates").lessonsStarted, 1);
  assert.equal(mod(a, "gates").lessonsCompleted, 0);
});

test("status: 0.79 with a completed lesson is in-progress, not mastered", () => {
  const a = summarizeLearner({
    lessons: [lesson("qubits/intro", "completed", day("2026-12-09"))],
    quizAttempts: [quiz("qubits", 0.79, day("2026-12-09"))],
    submissions: [],
  }, NOW);
  assert.equal(mod(a, "qubits").status, "in-progress");
});

test("status: any single activity gives in-progress (quiz only, submission only, lesson only)", () => {
  const a = summarizeLearner({
    lessons: [lesson("superposition/a", "started", day("2026-12-09"))],
    quizAttempts: [quiz("qubits", 0.5, day("2026-12-09"))],
    submissions: [sub("bell-phi-plus", "entanglement", true, day("2026-12-09"))],
  }, NOW);
  assert.equal(mod(a, "qubits").status, "in-progress");
  assert.equal(mod(a, "superposition").status, "in-progress");
  assert.equal(mod(a, "entanglement").status, "in-progress");
  assert.equal(mod(a, "grover").status, "not-started");
});

test("quizBest is the best score; quizAttempts counts every attempt", () => {
  const a = summarizeLearner({
    lessons: [],
    quizAttempts: [quiz("qubits", 0.4, day("2026-12-01")), quiz("qubits", 0.9, day("2026-12-02")), quiz("qubits", 0.6, day("2026-12-03"))],
    submissions: [],
  }, NOW);
  assert.equal(mod(a, "qubits").quizBest, 0.9);
  assert.equal(mod(a, "qubits").quizAttempts, 3);
});

test("weak: quizBest below 0.7 counts, exactly 0.7 does not", () => {
  const a = summarizeLearner({
    lessons: [],
    quizAttempts: [quiz("qubits", 0.69, day("2026-12-09")), quiz("gates", 0.7, day("2026-12-09")), quiz("qft", 0, day("2026-12-09"))],
    submissions: [],
  }, NOW);
  assert.deepEqual(a.weakModules, ["qubits", "qft"]);
});

test("weak: challenges attempted with none passed; one pass clears it", () => {
  const a = summarizeLearner({
    lessons: [],
    quizAttempts: [],
    submissions: [
      sub("grover-2q", "grover", false, day("2026-12-08")),
      sub("grover-2q", "grover", false, day("2026-12-09")),
      sub("qft-3", "qft", false, day("2026-12-08")),
      sub("qft-3", "qft", true, day("2026-12-09")),
    ],
  }, NOW);
  assert.deepEqual(a.weakModules, ["grover"]);
  assert.equal(mod(a, "grover").challengesAttempted, 1);
  assert.equal(mod(a, "grover").challengesPassed, 0);
  assert.equal(mod(a, "qft").challengesAttempted, 1);
  assert.equal(mod(a, "qft").challengesPassed, 1);
});

test("challengesPassed counts distinct challenges, not submissions", () => {
  const a = summarizeLearner({
    lessons: [],
    quizAttempts: [],
    submissions: [sub("qft-3", "qft", true, day("2026-12-08")), sub("qft-3", "qft", true, day("2026-12-09"))],
  }, NOW);
  assert.equal(mod(a, "qft").challengesPassed, 1);
  assert.equal(a.totals.challengesPassed, 1);
});

test("nextModule: first module in order that is not mastered", () => {
  const mastered = (m) => [lesson(`${m}/intro`, "completed", day("2026-12-09")), quiz(m, 0.95, day("2026-12-09"))];
  const lessons = [], quizAttempts = [];
  for (const m of ["qubits", "gates"]) {
    const [l, q] = mastered(m);
    lessons.push(l); quizAttempts.push(q);
  }
  const a = summarizeLearner({ lessons, quizAttempts, submissions: [] }, NOW);
  assert.equal(a.nextModule, "superposition");

  // a hole in the middle: qubits not mastered, gates mastered -> qubits
  const b = summarizeLearner({ lessons: [lessons[1]], quizAttempts: [quizAttempts[1]], submissions: [] }, NOW);
  assert.equal(b.nextModule, "qubits");
});

test("nextModule is null when all 12 are mastered", () => {
  const lessons = MODULE_IDS.map((m) => lesson(`${m}/intro`, "completed", day("2026-12-09")));
  const quizAttempts = MODULE_IDS.map((m) => quiz(m, 1, day("2026-12-09")));
  const a = summarizeLearner({ lessons, quizAttempts, submissions: [] }, NOW);
  assert.equal(a.nextModule, null);
  assert.equal(a.totals.lessonsCompleted, 12);
});

test("quizAverage = mean of best score per quiz, not per attempt", () => {
  const a = summarizeLearner({
    lessons: [],
    quizAttempts: [
      quiz("qubits", 0.2, day("2026-12-01")), quiz("qubits", 1, day("2026-12-02")),   // best 1
      quiz("gates", 0.5, day("2026-12-03")), quiz("gates", 0.3, day("2026-12-04")),    // best 0.5
    ],
    submissions: [],
  }, NOW);
  assert.equal(a.totals.quizAverage, 0.75);
  assert.equal(a.totals.quizzesTaken, 4);
});

test("totals: time spent and lessons completed", () => {
  const a = summarizeLearner({
    lessons: [lesson("qubits/a", "completed", day("2026-12-09"), 100), lesson("qubits/b", "started", day("2026-12-09"), 50), lesson("gates/a", "completed", day("2026-12-09"), 10)],
    quizAttempts: [],
    submissions: [],
  }, NOW);
  assert.equal(a.totals.timeSpentS, 160);
  assert.equal(a.totals.lessonsCompleted, 2);
  assert.equal(mod(a, "qubits").lessonsStarted, 2);
});

test("streak: consecutive UTC days ending today", () => {
  const mk = (days) => summarizeLearner({ lessons: days.map((d, i) => lesson(`qubits/l${i}`, "started", day(d))), quizAttempts: [], submissions: [] }, NOW);
  assert.equal(mk(["2026-12-10", "2026-12-09", "2026-12-08"]).streakDays, 3);
  // ending yesterday still counts
  assert.equal(mk(["2026-12-09", "2026-12-08"]).streakDays, 2);
  // last activity two days ago: broken
  assert.equal(mk(["2026-12-08", "2026-12-07"]).streakDays, 0);
  // gap breaks the run
  assert.equal(mk(["2026-12-10", "2026-12-08", "2026-12-07"]).streakDays, 1);
  // several events on one day count once
  assert.equal(mk(["2026-12-10", "2026-12-10", "2026-12-09"]).streakDays, 2);
});

test("streak: days come from lessons, quizzes and submissions; UTC boundary", () => {
  const a = summarizeLearner({
    lessons: [lesson("qubits/a", "started", "2026-12-08T23:59:59.000Z")],
    quizAttempts: [quiz("qubits", 0.5, "2026-12-09T00:00:00.000Z")],
    submissions: [sub("qft-3", "qft", false, "2026-12-10T01:00:00.000Z")],
  }, NOW);
  assert.equal(a.streakDays, 3);
});

test("recent: newest first, max 20, with shapes per type", () => {
  const lessons = [];
  for (let i = 0; i < 25; i++) lessons.push(lesson(`qubits/l${i}`, "started", day("2026-11-01", 0).replace("2026-11-01T00", `2026-11-${String(i + 1).padStart(2, "0")}T00`)));
  const a = summarizeLearner({
    lessons,
    quizAttempts: [quiz("gates", 0.6, "2026-12-09T10:00:00.000Z")],
    submissions: [sub("qft-3", "qft", true, "2026-12-09T11:00:00.000Z")],
  }, NOW);
  assert.equal(a.recent.length, 20);
  assert.deepEqual(a.recent[0], { type: "challenge", id: "qft-3", moduleId: "qft", at: "2026-12-09T11:00:00.000Z", score: 1, passed: true });
  assert.equal(a.recent[1].type, "quiz");
  assert.equal(a.recent[1].score, 0.6);
  assert.equal(a.recent[1].passed, null);
  assert.equal(a.recent[2].type, "lesson");
  assert.equal(a.recent[2].id, "qubits/l24");
  assert.equal(a.recent[2].score, null);
  const times = a.recent.map((r) => r.at);
  assert.deepEqual(times, [...times].sort().reverse());
});

test("rows with an unknown module or a bad score are ignored, not thrown on", () => {
  const a = summarizeLearner({
    lessons: [{ lessonId: "nope/x", moduleId: "nope", status: "started", timeSpentS: 5, completedAt: null, updatedAt: day("2026-12-09") }],
    quizAttempts: [{ quizId: "qubits", moduleId: "qubits", score: "x", createdAt: day("2026-12-09") }, { quizId: "zzz", moduleId: "zzz", score: 1, createdAt: day("2026-12-09") }],
    submissions: [],
  }, NOW);
  assert.ok(a.modules.every((m) => m.status === "not-started"));
  assert.equal(a.totals.quizAverage, null);
  assert.equal(a.totals.timeSpentS, 0);
});

test("summarizeClass: per-member rows, module rollups, lastActiveAt", () => {
  const cls = { id: "c1", name: "Physics", role: "owner", joinCode: "ABCD2345", memberCount: 2, createdAt: day("2026-12-01") };
  const members = [
    { userId: "u1", displayName: "Ann", joinedAt: day("2026-12-02") },
    { userId: "u2", displayName: null, joinedAt: day("2026-12-03") },
    { userId: "u3", displayName: "Idle", joinedAt: day("2026-12-04") },
  ];
  const rows = new Map([
    ["u1", {
      lessons: [lesson("qubits/a", "completed", day("2026-12-05"))],
      quizAttempts: [quiz("qubits", 0.9, day("2026-12-06")), quiz("gates", 0.5, day("2026-12-07"))],
      submissions: [sub("qft-3", "qft", true, day("2026-12-08"))],
    }],
    ["u2", { lessons: [lesson("qubits/a", "started", day("2026-12-05"))], quizAttempts: [quiz("qubits", 0.7, day("2026-12-05"))], submissions: [] }],
  ]);
  const out = summarizeClass(cls, members, rows);
  assert.deepEqual(out.class, cls);
  assert.equal(out.members.length, 3);
  const [m1, m2, m3] = out.members;
  assert.equal(m1.userId, "u1");
  assert.equal(m1.displayName, "Ann");
  assert.equal(m1.joinedAt, day("2026-12-02"));
  assert.equal(m1.lastActiveAt, day("2026-12-08"));
  assert.equal(m1.lessonsCompleted, 1);
  assert.equal(m1.quizAverage, 0.7);
  assert.equal(m1.challengesPassed, 1);
  assert.equal(m1.modules.length, 12);
  assert.deepEqual(m1.modules[0], { moduleId: "qubits", status: "mastered", quizBest: 0.9 });
  assert.equal(m2.displayName, null);
  assert.equal(m2.modules[0].status, "in-progress");
  assert.equal(m3.lastActiveAt, null);
  assert.equal(m3.quizAverage, null);
  assert.ok(m3.modules.every((m) => m.status === "not-started" && m.quizBest === null));

  assert.equal(out.modules.length, 12);
  const q = out.modules.find((m) => m.moduleId === "qubits");
  assert.deepEqual(q, { moduleId: "qubits", title: "Qubits", masteredCount: 1, inProgressCount: 1, avgQuizBest: 0.8 });
  const g = out.modules.find((m) => m.moduleId === "gates");
  assert.equal(g.avgQuizBest, 0.5);
  assert.equal(g.inProgressCount, 1);
  const e = out.modules.find((m) => m.moduleId === "grover");
  assert.deepEqual(e, { moduleId: "grover", title: "Grover's Search", masteredCount: 0, inProgressCount: 0, avgQuizBest: null });
});

test("summarizeClass: plain-object rows and no members", () => {
  const cls = { id: "c1", name: "x", role: "owner", joinCode: "A", memberCount: 0, createdAt: day("2026-12-01") };
  const empty = summarizeClass(cls, [], {});
  assert.deepEqual(empty.members, []);
  assert.equal(empty.modules.length, 12);
  const obj = summarizeClass(cls, [{ userId: "u1", displayName: "A", joinedAt: day("2026-12-02") }], { u1: { lessons: [lesson("qubits/a", "completed", day("2026-12-05"))], quizAttempts: [], submissions: [] } });
  assert.equal(obj.members[0].lessonsCompleted, 1);
});
