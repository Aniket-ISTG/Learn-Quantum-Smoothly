/**
 * Challenge API: list, detail, graded submissions.
 * Shapes: .ccgu/contracts.md "Assessment". Solutions, expected values and hidden-case params stay in node.
 * @typedef {import("../lib/types").Route} Route
 */
const crypto = require("node:crypto");
const { HttpError, CODES } = require("../lib/http");
const { requireStore } = require("../lib/router");
const { GRADER_VERSION } = require("../lib/types");
const { CHALLENGES } = require("../content/challenges");
const { publicChallenge, gradeSubmission } = require("../grading/challenge");
const { recordAnswers } = require("../lib/review");

function findChallenge(id) {
  const ch = CHALLENGES.find((c) => c.id === id);
  if (!ch) throw new HttpError(CODES.NOT_FOUND, "Challenge not found.");
  return ch;
}

function summary(ch) {
  const { id, moduleId, title, difficulty, qubits, checkType, concepts, frameworks } = publicChallenge(ch);
  return { id, moduleId, title, difficulty, qubits, checkType, concepts, frameworks };
}

/**
 * Feed a saved submission into spaced review (source "challenge"): one answer, tagged with the challenge's concepts.
 * Best effort: the submission is already stored, so a review failure is logged and never fails the request.
 */
async function recordReview(store, userId, ch, passed, submissionId) {
  if (typeof store.listReviewStates !== "function" || typeof store.saveReview !== "function") return;
  if (!Array.isArray(ch.concepts) || ch.concepts.length === 0) return;
  try {
    await recordAnswers(store, userId, {
      answers: [{ key: `${ch.moduleId}/${ch.id}`, concepts: ch.concepts, correct: passed }],
      source: "challenge",
      sourceId: submissionId,
      now: new Date(),
    });
  } catch (err) {
    console.error("Review update failed for a challenge submission:", err && err.message);
  }
}

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

/** @type {Route[]} */
const routes = [
  {
    method: "GET",
    path: "/api/challenges",
    auth: "none",
    handler: async () => ({ status: 200, body: { challenges: CHALLENGES.map(summary) } }),
  },
  {
    method: "GET",
    path: "/api/challenges/:id",
    auth: "none",
    handler: async ({ params }) => ({ status: 200, body: { challenge: publicChallenge(findChallenge(params.id)) } }),
  },
  {
    method: "POST",
    path: "/api/challenges/:id/submissions",
    auth: "user",
    rate: 10,
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const ch = findChallenge(ctx.params.id);
      const sub = ctx.body;
      if (!sub || typeof sub !== "object" || Array.isArray(sub)) {
        throw new HttpError(CODES.INVALID_REQUEST, "Body must be a JSON object.");
      }
      const { versions, ...result } = await gradeSubmission(ch, sub, ctx.deps);
      const isCode = sub.kind === "code";
      const saved = await store.insertSubmission({
        userId: ctx.user.id,
        challengeId: ch.id,
        moduleId: ch.moduleId,
        kind: sub.kind,
        framework: isCode ? sub.framework : null,
        sourceHash: sha256(isCode ? sub.code : JSON.stringify(sub.circuit)),
        submission: isCode ? { framework: sub.framework, code: sub.code } : { circuit: sub.circuit },
        passed: result.passed,
        score: result.score,
        cases: result.cases,
        graderVersion: GRADER_VERSION,
        versions: isCode ? versions || {} : { engine: "node-circuit" },
      });
      await recordReview(store, ctx.user.id, ch, result.passed, saved.id);
      return { status: 200, body: { submissionId: saved.id, ...result } };
    },
  },
];

module.exports = { routes };
