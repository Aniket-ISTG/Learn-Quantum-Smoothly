/**
 * Learner settings and the one-call state behind Ket's greeting.
 * Shapes: .ccgu/contracts.md "Ket companion and settings". Every read and write is scoped to ctx.user.id.
 * Nothing here calls the AI; the greeting text is built by the frontend from these facts.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { requireStore } = require("../lib/router");
const { LIMITS } = require("../lib/types");
const { conceptById, lessonById } = require("../content/concepts");
const { QUIZZES } = require("../content/quizzes");
const { CHALLENGES } = require("../content/challenges");
const { dueConcepts, weakConcepts } = require("../lib/review");
const { dayKey, activityUnits, streakInfo } = require("../lib/streak");

const LEARNING_EVENTS = 2000;
const PRACTICE_LIMIT = 100;
const MAX_DUE_SHOWN = 5;
const MAX_WEAK_SHOWN = 3;
const MAX_GOAL_CHARS = 500;
const MIN_DAILY_GOAL = 1;
const MAX_DAILY_GOAL = 10;

const invalid = (msg) => new HttpError(CODES.INVALID_REQUEST, msg);
const toMs = (v) => new Date(v).getTime();

function validTimeZone(tz) {
  if (typeof tz !== "string" || !tz) return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Validate each field present; unknown keys are ignored. At least one known field is required. */
function parseSettingsPatch(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid("Body must be a JSON object.");
  const patch = {};
  if ("goal" in body) {
    if (body.goal !== null && typeof body.goal !== "string") throw invalid("goal must be a string or null.");
    const goal = body.goal === null ? null : body.goal.trim();
    if (goal !== null && goal.length > MAX_GOAL_CHARS) throw invalid(`goal must be at most ${MAX_GOAL_CHARS} characters.`);
    patch.goal = goal || null;
  }
  if ("dailyGoal" in body) {
    const n = body.dailyGoal;
    if (!Number.isInteger(n) || n < MIN_DAILY_GOAL || n > MAX_DAILY_GOAL) {
      throw invalid(`dailyGoal must be an integer from ${MIN_DAILY_GOAL} to ${MAX_DAILY_GOAL}.`);
    }
    patch.dailyGoal = n;
  }
  if ("timezone" in body) {
    if (!validTimeZone(body.timezone)) throw invalid("timezone must be an IANA time zone such as Asia/Kolkata.");
    patch.timezone = body.timezone;
  }
  if ("ketQuiet" in body) {
    if (typeof body.ketQuiet !== "boolean") throw invalid("ketQuiet must be true or false.");
    patch.ketQuiet = body.ketQuiet;
  }
  if (!Object.keys(patch).length) throw invalid("Send at least one of goal, dailyGoal, timezone, ketQuiet.");
  return patch;
}

const reviewItem = (s) => {
  const c = conceptById(s.conceptId);
  return {
    conceptId: s.conceptId, title: c.title, moduleId: c.moduleId, lessonId: c.lessonIds[0],
    box: s.box, dueAt: new Date(s.dueAt).toISOString(), lapses: s.lapses || 0,
  };
};

/** Newest unit across lessons, quiz attempts, challenge submissions and practice sets. */
function lastActivity({ lessons, attempts, submissions, practice }) {
  const quizById = new Map(QUIZZES.map((q) => [q.id, q]));
  const challengeById = new Map(CHALLENGES.map((c) => [c.id, c]));
  const found = [];
  for (const l of lessons) {
    const at = l.completedAt || l.updatedAt;
    if (!at) continue;
    const info = lessonById(l.lessonId);
    found.push({ type: "lesson", id: l.lessonId, title: info ? info.title : l.lessonId, moduleId: l.moduleId || (info && info.moduleId) || null, at });
  }
  for (const a of attempts) {
    const q = quizById.get(a.quizId);
    found.push({ type: "quiz", id: a.quizId, title: q ? q.title : a.quizId, moduleId: a.moduleId || (q && q.moduleId) || null, at: a.createdAt });
  }
  for (const x of submissions) {
    const c = challengeById.get(x.challengeId);
    found.push({ type: "challenge", id: x.challengeId, title: c ? c.title : x.challengeId, moduleId: x.moduleId || (c && c.moduleId) || null, at: x.createdAt });
  }
  for (const p of practice) {
    found.push({ type: "practice", id: p.id, title: p.source === "mistakes" ? "Practice from mistakes" : "Review practice", moduleId: null, at: p.completedAt || p.createdAt });
  }
  const dated = found
    .map((f) => ({ ...f, ms: toMs(f.at) }))
    .filter((f) => Number.isFinite(f.ms))
    .sort((a, b) => b.ms - a.ms);
  if (!dated.length) return null;
  const { ms: _ms, ...top } = dated[0];
  return { ...top, at: new Date(top.at).toISOString() };
}

/** @type {Route[]} */
const routes = [
  {
    method: "GET",
    path: "/api/me/settings",
    auth: "user",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      return { status: 200, body: { settings: await store.getSettings(ctx.user.id) } };
    },
  },
  {
    method: "PUT",
    path: "/api/me/settings",
    auth: "user",
    rate: LIMITS.rates.settings,
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const patch = parseSettingsPatch(ctx.body);
      return { status: 200, body: { settings: await store.upsertSettings(ctx.user.id, patch) } };
    },
  },
  {
    method: "GET",
    path: "/api/companion/state",
    auth: "user",
    rate: LIMITS.rates.companion,
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const id = ctx.user.id;
      const [lessons, attempts, submissions, practice, states, events, settings, plan] = await Promise.all([
        store.listLessonProgress(id),
        store.listQuizAttempts(id),
        store.listSubmissions(id),
        store.listPracticeSets(id, { limit: PRACTICE_LIMIT }),
        store.listReviewStates(id),
        store.listReviewEvents(id, { limit: LEARNING_EVENTS }),
        store.getSettings(id),
        store.getLatestStudyPlan(id),
      ]);
      const now = Date.now();
      const units = activityUnits({ lessons, quizAttempts: attempts, submissions, practiceSets: practice });
      const streak = streakInfo(units, { timeZone: settings.timezone, now, dailyGoal: settings.dailyGoal });
      const { daily, ...streakOut } = streak;

      const scheduled = states.filter((s) => s.box >= 1 && s.dueAt);
      const due = dueConcepts(scheduled, now);
      const future = scheduled.map((s) => toMs(s.dueAt)).filter((ms) => ms > now).sort((a, b) => a - b);

      const today = dayKey(now, settings.timezone);
      const todayItems = plan ? (plan.days.find((d) => d.date === today) || { items: [] }).items : [];

      return {
        status: 200,
        body: {
          user: { displayName: ctx.user.displayName ?? null },
          settings,
          streak: streakOut,
          dailyGoal: daily,
          reviews: {
            dueCount: due.length,
            nextDueAt: future.length ? new Date(future[0]).toISOString() : null,
            due: due.slice(0, MAX_DUE_SHOWN).map(reviewItem),
          },
          weakConcepts: weakConcepts(states, events, MAX_WEAK_SHOWN),
          lastActivity: lastActivity({ lessons, attempts, submissions, practice }),
          studyPlan: plan ? { id: plan.id, weekStart: plan.weekStart, today: todayItems } : null,
          generatedAt: new Date(now).toISOString(),
        },
      };
    },
  },
];

module.exports = { routes };
