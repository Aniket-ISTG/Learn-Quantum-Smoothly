/**
 * Quiz API: list, detail, graded attempts.
 * Shapes: .ccgu/contracts.md "Assessment". The answer key never leaves grading/quiz.js.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { requireStore } = require("../lib/router");
const { QUIZZES } = require("../content/quizzes");
const { publicQuiz, gradeQuiz } = require("../grading/quiz");

function findQuiz(id) {
  const quiz = QUIZZES.find((q) => q.id === id);
  if (!quiz) throw new HttpError(CODES.NOT_FOUND, "Quiz not found.");
  return quiz;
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
      return {
        status: 200,
        body: { attemptId: saved.id, score: graded.score, correct: graded.correct, total: graded.total, results: graded.results },
      };
    },
  },
];

module.exports = { routes };
