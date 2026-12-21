/**
 * Quiz API: list, detail, graded attempts.
 * Shapes: .ccgu/contracts.md "Assessment". The answer key never leaves grading/quiz.js.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { requireStore } = require("../lib/router");
const { QUIZZES } = require("../content/quizzes");
const { publicQuiz, gradeQuiz } = require("../grading/quiz");
const { recordAnswers } = require("../lib/review");

function findQuiz(id) {
  const quiz = QUIZZES.find((q) => q.id === id);
  if (!quiz) throw new HttpError(CODES.NOT_FOUND, "Quiz not found.");
  return quiz;
}

/**
 * Feed a saved attempt into spaced review (source "quiz"). Best effort: the attempt is already stored,
 * so a review failure is logged and the response carries empty review fields.
 */
async function recordReview(store, userId, quiz, graded, attemptId) {
  const empty = { missedConcepts: [], review: [] };
  if (typeof store.listReviewStates !== "function" || typeof store.saveReview !== "function") return empty;
  try {
    const { missedConcepts, updates } = await recordAnswers(store, userId, {
      answers: graded.results.map((r) => ({ key: `${quiz.id}/${r.questionId}`, concepts: r.concepts, correct: r.correct })),
      source: "quiz",
      sourceId: attemptId,
      now: new Date(),
    });
    return { missedConcepts, review: updates };
  } catch (err) {
    console.error("Review update failed for a quiz attempt:", err && err.message);
    return empty;
  }
}

/** @type {Route[]} */
const routes = [
  {
    method: "GET",
    path: "/api/quizzes",
    auth: "none",
    handler: async () => ({
      status: 200,
      body: {
        quizzes: QUIZZES.map((q) => ({ id: q.id, moduleId: q.moduleId, title: q.title, questionCount: q.questions.length })),
      },
    }),
  },
  {
    method: "GET",
    path: "/api/quizzes/:id",
    auth: "none",
    handler: async ({ params }) => ({ status: 200, body: { quiz: publicQuiz(findQuiz(params.id)) } }),
  },
  {
    method: "POST",
    path: "/api/quizzes/:id/attempts",
    auth: "user",
    rate: 10,
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const quiz = findQuiz(ctx.params.id);
      const body = ctx.body;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new HttpError(CODES.INVALID_REQUEST, "Body must be a JSON object.");
      }
      const graded = gradeQuiz(quiz, body.answers);
      const saved = await store.insertQuizAttempt({
        userId: ctx.user.id,
        quizId: quiz.id,
        moduleId: quiz.moduleId,
        score: graded.score,
        correct: graded.correct,
        total: graded.total,
        answers: body.answers,
        results: graded.results,
      });
      const { missedConcepts, review } = await recordReview(store, ctx.user.id, quiz, graded, saved.id);
      return {
        status: 200,
        body: {
          attemptId: saved.id, score: graded.score, correct: graded.correct, total: graded.total,
          results: graded.results, missedConcepts, review,
        },
      };
    },
  },
];

module.exports = { routes };
