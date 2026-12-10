/**
 * Pure learner and class summaries over store rows. No I/O.
 * Rules: .ccgu/packs/b06-progress-ai-integration.md "Decisions" and .ccgu/contracts.md "Progress, analytics, classes".
 * @typedef {import("./types").LearnerAnalytics} LearnerAnalytics
 * @typedef {import("./types").ModuleProgress} ModuleProgress
 */
const { MODULES } = require("./types");

const MASTERED_QUIZ = 0.8;
const WEAK_QUIZ = 0.7;
const RECENT_MAX = 20;

const MODULE_IDS_SET = new Set(MODULES.map((m) => m.id));

const isoOf = (v) => {
  if (typeof v !== "string" && !(v instanceof Date)) return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
const validScore = (s) => typeof s === "number" && Number.isFinite(s) && s >= 0 && s <= 1;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Keep only rows for known modules; never throw on odd rows. */
function clean(rows, moduleOf) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === "object" && MODULE_IDS_SET.has(moduleOf(r)));
}

/**
 * @param {{lessons?: any[], quizAttempts?: any[], submissions?: any[]}} data
 * @param {Date | number | string} [now]
 * @returns {LearnerAnalytics}
 */
function summarizeLearner(data, now = new Date()) {
  const nowMs = new Date(now).getTime();
  const lessons = clean(data && data.lessons, (r) => r.moduleId);
  const attempts = clean(data && data.quizAttempts, (r) => r.moduleId).filter((r) => validScore(r.score));
  const subs = clean(data && data.submissions, (r) => r.moduleId);

  /** @type {Map<string, any>} */
  const acc = new Map(MODULES.map((m) => [m.id, {
    started: 0, completed: 0, bestByQuiz: new Map(), attempts: 0, attempted: new Set(), passed: new Set(), timeS: 0,
  }]));

  const activity = [];
  const activityDays = new Set();
  const touch = (at) => {
    if (at) activityDays.add(at.slice(0, 10));
  };

  for (const l of lessons) {
    const a = acc.get(l.moduleId);
    a.started++;
    if (l.status === "completed") a.completed++;
    const t = Number(l.timeSpentS);
    if (Number.isFinite(t) && t > 0) a.timeS += t;
    const at = isoOf(l.updatedAt) || isoOf(l.completedAt);
    if (at) {
      touch(at);
      activity.push({ type: "lesson", id: String(l.lessonId), moduleId: l.moduleId, at, score: null, passed: null });
    }
  }

  for (const q of attempts) {
    const a = acc.get(q.moduleId);
    a.attempts++;
    const key = String(q.quizId || q.moduleId);
    a.bestByQuiz.set(key, Math.max(a.bestByQuiz.has(key) ? a.bestByQuiz.get(key) : 0, q.score));
    const at = isoOf(q.createdAt);
    if (at) {
      touch(at);
      activity.push({ type: "quiz", id: key, moduleId: q.moduleId, at, score: q.score, passed: null });
    }
  }

  for (const s of subs) {
    const a = acc.get(s.moduleId);
    const id = String(s.challengeId);
    a.attempted.add(id);
    if (s.passed === true) a.passed.add(id);
    const at = isoOf(s.createdAt);
    if (at) {
      touch(at);
      activity.push({ type: "challenge", id, moduleId: s.moduleId, at, score: validScore(s.score) ? s.score : null, passed: s.passed === true });
    }
  }

  /** @type {ModuleProgress[]} */
  const modules = [];
  const weakModules = [];
  const bestAll = [];
  let timeSpentS = 0;
  let lessonsCompleted = 0;
  let challengesPassed = 0;

  for (const m of MODULES) {
    const a = acc.get(m.id);
    const bests = [...a.bestByQuiz.values()];
    const quizBest = bests.length ? Math.max(...bests) : null;
    bestAll.push(...bests);
    const anyActivity = a.started > 0 || a.attempts > 0 || a.attempted.size > 0;
    let status = "not-started";
    if (a.completed >= 1 && quizBest !== null && quizBest >= MASTERED_QUIZ) status = "mastered";
    else if (anyActivity) status = "in-progress";

    if ((quizBest !== null && quizBest < WEAK_QUIZ) || (a.attempted.size > 0 && a.passed.size === 0)) weakModules.push(m.id);

    timeSpentS += a.timeS;
    lessonsCompleted += a.completed;
    challengesPassed += a.passed.size;
    modules.push({
      moduleId: m.id,
      title: m.title,
      lessonsStarted: a.started,
      lessonsCompleted: a.completed,
      quizBest,
      quizAttempts: a.attempts,
      challengesPassed: a.passed.size,
      challengesAttempted: a.attempted.size,
      status,
    });
  }

  const next = modules.find((m) => m.status !== "mastered");

  activity.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));

  return {
    modules,
    totals: {
      lessonsCompleted,
      quizzesTaken: attempts.length,
      quizAverage: mean(bestAll),
      challengesPassed,
      timeSpentS,
    },
    recent: activity.slice(0, RECENT_MAX),
    streakDays: streak(activityDays, nowMs),
    weakModules,
    nextModule: next ? next.moduleId : null,
  };
}

/** Consecutive UTC days with activity, ending today or yesterday. */
function streak(days, nowMs) {
  if (!Number.isFinite(nowMs) || days.size === 0) return 0;
  const DAY = 86400000;
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  let cursor = nowMs;
  if (!days.has(iso(cursor))) {
    cursor -= DAY;
    if (!days.has(iso(cursor))) return 0;
  }
  let n = 0;
  while (days.has(iso(cursor))) {
    n++;
    cursor -= DAY;
  }
  return n;
}

/**
 * @param {import("./types").ClassSummary} cls
 * @param {{userId: string, displayName: string | null, joinedAt: string}[]} members
 * @param {Map<string, {lessons?: any[], quizAttempts?: any[], submissions?: any[]}> | Record<string, any>} rows by userId
 * @param {Date | number | string} [now]
 */
function summarizeClass(cls, members, rows, now = new Date()) {
  const get = (id) => {
    const r = rows instanceof Map ? rows.get(id) : rows && Object.prototype.hasOwnProperty.call(rows, id) ? rows[id] : null;
    return r || {};
  };

  const outMembers = [];
  const perModule = new Map(MODULES.map((m) => [m.id, { mastered: 0, inProgress: 0, bests: [] }]));

  for (const mem of members || []) {
    const r = get(mem.userId);
    const a = summarizeLearner(r, now);
    const lastActiveAt = a.recent.length ? a.recent[0].at : latestAt(r);
    outMembers.push({
      userId: mem.userId,
      displayName: mem.displayName ?? null,
      joinedAt: mem.joinedAt,
      lastActiveAt,
      lessonsCompleted: a.totals.lessonsCompleted,
      quizAverage: a.totals.quizAverage,
      challengesPassed: a.totals.challengesPassed,
      modules: a.modules.map((m) => ({ moduleId: m.moduleId, status: m.status, quizBest: m.quizBest })),
    });
    for (const m of a.modules) {
      const p = perModule.get(m.moduleId);
      if (m.status === "mastered") p.mastered++;
      else if (m.status === "in-progress") p.inProgress++;
      if (m.quizBest !== null) p.bests.push(m.quizBest);
    }
  }

  return {
    class: cls,
    members: outMembers,
    modules: MODULES.map((m) => {
      const p = perModule.get(m.id);
      return { moduleId: m.id, title: m.title, masteredCount: p.mastered, inProgressCount: p.inProgress, avgQuizBest: mean(p.bests) };
    }),
  };
}

function latestAt(r) {
  let best = null;
  for (const [rows, f] of [[r.lessons, "updatedAt"], [r.quizAttempts, "createdAt"], [r.submissions, "createdAt"]]) {
    for (const row of Array.isArray(rows) ? rows : []) {
      const at = row && isoOf(row[f]);
      if (at && (best === null || at > best)) best = at;
    }
  }
  return best;
}

module.exports = { summarizeLearner, summarizeClass };
