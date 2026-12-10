/**
 * Learner identity, lesson progress and learner analytics.
 * Every read and write is scoped to ctx.user.id; no route takes a user id from input.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { requireStore } = require("../lib/router");
const { LESSON_ID_RE, LIMITS } = require("../lib/types");
const { summarizeLearner } = require("../lib/analytics");

const MAX_TIME_S = 86400;

const invalid = (msg) => new HttpError(CODES.INVALID_REQUEST, msg);

function parseLessonBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid("Body must be a JSON object.");
  const { lessonId, status, timeSpentS } = body;
  if (typeof lessonId !== "string" || !LESSON_ID_RE.test(lessonId)) {
    throw invalid("lessonId must look like <moduleId>/<slug>.");
  }
  if (status !== "started" && status !== "completed") throw invalid('status must be "started" or "completed".');
  let time = 0;
  if (timeSpentS !== undefined) {
    if (typeof timeSpentS !== "number" || !Number.isFinite(timeSpentS) || timeSpentS < 0 || timeSpentS > MAX_TIME_S) {
      throw invalid(`timeSpentS must be a number from 0 to ${MAX_TIME_S}.`);
    }
    time = Math.floor(timeSpentS);
  }
  return { lessonId, status, timeSpentS: time };
}

/** @type {Route[]} */
const routes = [
  {
    method: "GET",
    path: "/api/me",
    auth: "user",
    handler: async ({ user }) => ({
      status: 200,
      body: { user: { id: user.id, email: user.email ?? null, displayName: user.displayName ?? null, role: user.role } },
    }),
  },
  {
    method: "GET",
    path: "/api/progress",
    auth: "user",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      return { status: 200, body: { lessons: await store.listLessonProgress(ctx.user.id) } };
    },
  },
  {
    method: "POST",
    path: "/api/progress/lesson",
    auth: "user",
    rate: LIMITS.rates.progress,
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const { lessonId, status, timeSpentS } = parseLessonBody(ctx.body);
      const lesson = await store.upsertLessonProgress(ctx.user.id, lessonId, status, timeSpentS);
      return { status: 200, body: { lesson } };
    },
  },
  {
    method: "GET",
    path: "/api/analytics/me",
    auth: "user",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const id = ctx.user.id;
      const [lessons, quizAttempts, submissions] = await Promise.all([
        store.listLessonProgress(id),
        store.listQuizAttempts(id),
        store.listSubmissions(id),
      ]);
      return { status: 200, body: summarizeLearner({ lessons, quizAttempts, submissions }) };
    },
  },
];

module.exports = { routes };
