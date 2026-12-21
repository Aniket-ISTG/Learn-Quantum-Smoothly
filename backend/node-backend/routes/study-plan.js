/**
 * POST /api/ai/study-plan and GET /api/study-plan. Shapes: .ccgu/contracts.md "AI study plan".
 * Every read and write is scoped to ctx.user.id. An AI failure falls back to rules, never a 500.
 * done and followThrough are computed at read time from what the learner finished inside the plan's week.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { requireStore } = require("../lib/router");
const { LIMITS } = require("../lib/types");
const { assembleInput, buildPlan, withProgress } = require("../ai/study-plan");

const DEFAULT_MINUTES = 20;
const invalid = (msg) => new HttpError(CODES.INVALID_REQUEST, msg);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function parseBody(body) {
  const b = body === undefined ? {} : body;
  if (!isObject(b)) throw invalid("Body must be a JSON object.");
  let goal;
  if (b.goal !== undefined) {
    if (typeof b.goal !== "string" || b.goal.length > LIMITS.maxGoalChars) {
      throw invalid(`goal must be a string of at most ${LIMITS.maxGoalChars} characters.`);
    }
    goal = b.goal.trim() || null;
  }
  let minutesPerDay = DEFAULT_MINUTES;
  if (b.minutesPerDay !== undefined) {
    if (!Number.isInteger(b.minutesPerDay) || b.minutesPerDay < 10 || b.minutesPerDay > 120) {
      throw invalid("minutesPerDay must be an integer from 10 to 120.");
    }
    minutesPerDay = b.minutesPerDay;
  }
  return { goal, minutesPerDay };
}

async function progressFor(store, userId, timezone) {
  const [lessons, quizAttempts, submissions, practiceSets] = await Promise.all([
    store.listLessonProgress(userId),
    store.listQuizAttempts(userId),
    store.listSubmissions(userId),
    store.listPracticeSets(userId, { limit: 200 }),
  ]);
  return { lessons, quizAttempts, submissions, practiceSets, timezone };
}

/** @type {Route[]} */
const routes = [
  {
    method: "POST",
    path: "/api/ai/study-plan",
    auth: "user",
    rate: LIMITS.rates.plan,
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const userId = ctx.user.id;
      const parsed = parseBody(ctx.body);
      if (parsed.goal !== undefined) await store.upsertSettings(userId, { goal: parsed.goal });
      const settings = await store.getSettings(userId);
      const goal = parsed.goal !== undefined ? parsed.goal : settings.goal;
      const input = await assembleInput(store, userId, { goal, minutesPerDay: parsed.minutesPerDay, now: new Date() });
      const built = await buildPlan(input, ctx.deps.generateStructured);
      const saved = await store.insertStudyPlan({
        userId, weekStart: input.weekStart, goal, summary: built.summary, days: built.days, source: built.source, model: built.model,
      });
      const plan = withProgress(saved, await progressFor(store, userId, input.timezone));
      return { status: 200, body: { plan } };
    },
  },
  {
    method: "GET",
    path: "/api/study-plan",
    auth: "user",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const userId = ctx.user.id;
      const stored = await store.getLatestStudyPlan(userId);
      if (!stored) return { status: 200, body: { plan: null } };
      const settings = await store.getSettings(userId);
      const plan = withProgress(stored, await progressFor(store, userId, settings.timezone || "UTC"));
      return { status: 200, body: { plan } };
    },
  },
];

module.exports = { routes };
