/**
 * Personalization metrics over store rows. Pure, no I/O, camelCase rows.
 * Rules: .ccgu/plan/backend.md "Personalization rules" (Metrics) and .ccgu/memory/topics/spaced-review.md.
 * Each metric returns { value, n, denominator, from, to }:
 *   n            units that went into value
 *   denominator  units that were eligible
 *   from, to     earliest and latest timestamp (ISO, or YYYY-MM-DD for plans) among the rows used
 * No control group is claimed: these are descriptive numbers, not proof the feature works.
 * @typedef {{value: number | null, n: number, denominator: number, from: string | null, to: string | null}} Metric
 */
const { withProgress } = require("../ai/study-plan");

const DAY_MS = 86400000;
const WINDOW_MIN_MS = 6 * DAY_MS;
const WINDOW_MAX_MS = 8 * DAY_MS;

const list = (v) => (Array.isArray(v) ? v : []);
const msOf = (v) => {
  if (typeof v !== "string" && !(v instanceof Date)) return NaN;
  return new Date(v).getTime();
};
const iso = (ms) => new Date(ms).toISOString();
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** @returns {Metric} */
function empty() {
  return { value: null, n: 0, denominator: 0, from: null, to: null };
}

/**
 * Mean of (last score - first score) per (user, quiz) with at least two attempts.
 * @param {any[]} quizAttempts rows with userId, quizId, score (0..1), createdAt
 * @returns {Metric}
 */
function retakeDelta(quizAttempts) {
  /** @type {Map<string, {score: number, at: number}[]>} */
  const groups = new Map();
  for (const r of list(quizAttempts)) {
    if (!r || typeof r !== "object") continue;
    const at = msOf(r.createdAt);
    if (typeof r.score !== "number" || !Number.isFinite(r.score) || !Number.isFinite(at)) continue;
    const key = JSON.stringify([r.userId, r.quizId]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ score: r.score, at });
  }
  if (!groups.size) return empty();
  const deltas = [];
  let from = Infinity;
  let to = -Infinity;
  for (const attempts of groups.values()) {
    if (attempts.length < 2) continue;
    attempts.sort((a, b) => a.at - b.at);
    deltas.push(attempts[attempts.length - 1].score - attempts[0].score);
    from = Math.min(from, attempts[0].at);
    to = Math.max(to, attempts[attempts.length - 1].at);
  }
  return {
    value: mean(deltas),
    n: deltas.length,
    denominator: groups.size,
    from: deltas.length ? iso(from) : null,
    to: deltas.length ? iso(to) : null,
  };
}

/**
 * Among (user, concept) pairs first missed in a quiz, the share answered correctly on a different
 * question key 6 to 8 days later (both ends inclusive). Per pair the earliest qualifying answer decides.
 * denominator = pairs first missed in a quiz; n = those with a qualifying answer; value = correct / n.
 * @param {any[]} reviewEvents rows with userId, conceptId, questionKey, source, correct, answeredAt
 * @returns {Metric}
 */
function retention7d(reviewEvents) {
  const events = [];
  for (const e of list(reviewEvents)) {
    if (!e || typeof e !== "object") continue;
    const at = msOf(e.answeredAt);
    if (!Number.isFinite(at) || typeof e.correct !== "boolean") continue;
    events.push({ ...e, at });
  }
  events.sort((a, b) => a.at - b.at);

  const firstMiss = new Map();
  for (const e of events) {
    if (e.source !== "quiz" || e.correct) continue;
    const key = JSON.stringify([e.userId, e.conceptId]);
    if (!firstMiss.has(key)) firstMiss.set(key, e);
  }
  if (!firstMiss.size) return empty();

  let correct = 0;
  let n = 0;
  let from = Infinity;
  let to = -Infinity;
  for (const miss of firstMiss.values()) {
    const answer = events.find(
      (e) =>
        e.userId === miss.userId &&
        e.conceptId === miss.conceptId &&
        e.questionKey !== miss.questionKey &&
        e.at - miss.at >= WINDOW_MIN_MS &&
        e.at - miss.at <= WINDOW_MAX_MS,
    );
    if (!answer) continue;
    n += 1;
    if (answer.correct) correct += 1;
    from = Math.min(from, miss.at);
    to = Math.max(to, answer.at);
  }
  return {
    value: n ? correct / n : null,
    n,
    denominator: firstMiss.size,
    from: n ? iso(from) : null,
    to: n ? iso(to) : null,
  };
}

/**
 * Share of study-plan items finished inside their own week, using the same done rule as GET /api/study-plan.
 * n = denominator = items planned; from and to = earliest and latest weekStart.
 * @param {any[]} plans rows with userId, weekStart (YYYY-MM-DD), days [{date, items}]
 * @param {{lessons?: any[], quizAttempts?: any[], submissions?: any[], practiceSets?: any[]}} activity rows carry userId
 * @returns {Metric}
 */
function followThrough(plans, activity) {
  const a = activity && typeof activity === "object" ? activity : {};
  let done = 0;
  let total = 0;
  let from = null;
  let to = null;
  for (const p of list(plans)) {
    if (!p || typeof p.weekStart !== "string" || !Array.isArray(p.days)) continue;
    const mine = (rows) => list(rows).filter((r) => r && r.userId === p.userId);
    const scored = withProgress(p, {
      lessons: mine(a.lessons),
      quizAttempts: mine(a.quizAttempts),
      submissions: mine(a.submissions),
      practiceSets: mine(a.practiceSets),
      timezone: "UTC",
    });
    done += scored.followThrough.done;
    total += scored.followThrough.total;
    if (scored.followThrough.total) {
      if (from === null || p.weekStart < from) from = p.weekStart;
      if (to === null || p.weekStart > to) to = p.weekStart;
    }
  }
  if (!total) return empty();
  return { value: done / total, n: total, denominator: total, from, to };
}

module.exports = { retakeDelta, retention7d, followThrough };
