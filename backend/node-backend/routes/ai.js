/**
 * AI routes with rules fallbacks. An AI failure never becomes a 500.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { requireStore } = require("../lib/router");
const { LIMITS, FRAMEWORKS } = require("../lib/types");
const { summarizeLearner } = require("../lib/analytics");
const { recommend } = require("../ai/recommend");
const { debugHelp } = require("../ai/debug");

const invalid = (msg) => new HttpError(CODES.INVALID_REQUEST, msg);
const isObject = (b) => b && typeof b === "object" && !Array.isArray(b);

/** @type {Route[]} */
const routes = [
  {
    method: "POST",
    path: "/api/ai/recommendations",
    auth: "user",
    rate: LIMITS.rates.ai,
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const body = ctx.body === undefined ? {} : ctx.body;
      if (!isObject(body)) throw invalid("Body must be a JSON object.");
      if (body.note !== undefined && (typeof body.note !== "string" || body.note.length > 1000)) {
        throw invalid("note must be a string of at most 1000 characters.");
      }
      if (body.currentPath !== undefined && (typeof body.currentPath !== "string" || body.currentPath.length > 200)) {
        throw invalid("currentPath must be a string of at most 200 characters.");
      }
      const id = ctx.user.id;
      const [lessons, quizAttempts, submissions] = await Promise.all([
        store.listLessonProgress(id),
        store.listQuizAttempts(id),
        store.listSubmissions(id),
      ]);
      const analytics = summarizeLearner({ lessons, quizAttempts, submissions });
      const result = await recommend(analytics, { note: body.note, currentPath: body.currentPath }, ctx.deps.generateJson);
      return { status: 200, body: result };
    },
  },
  {
    method: "POST",
    path: "/api/ai/debug",
    auth: "user",
    rate: LIMITS.rates.ai,
    handler: async (ctx) => {
      const b = ctx.body;
      if (!isObject(b)) throw invalid("Body must be a JSON object.");
      if (typeof b.code !== "string" || b.code.length > LIMITS.maxCodeBytes) throw invalid("code must be a string.");
      if (!FRAMEWORKS.includes(b.framework)) throw invalid("framework must be qiskit, pennylane or cirq.");
      if (!isObject(b.run) || typeof b.run.stderr !== "string") throw invalid("run.stderr is required.");
      if (b.note !== undefined && (typeof b.note !== "string" || b.note.length > 1000)) throw invalid("note is too long.");
      const result = await debugHelp(
        { code: b.code, framework: b.framework, run: b.run, note: b.note },
        ctx.deps.generateJson,
      );
      return { status: 200, body: result };
    },
  },
];

module.exports = { routes };
