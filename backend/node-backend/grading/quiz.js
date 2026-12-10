/**
 * Quiz public view and grading. The answer key never leaves this module except as pass/fail + explanation.
 */
const { HttpError, CODES } = require("../lib/http");

const bad = (message) => new HttpError(CODES.INVALID_REQUEST, message);

/** Strip answer, tolerance and explanation. */
function publicQuiz(quiz) {
  return {
    id: quiz.id,
    moduleId: quiz.moduleId,
    title: quiz.title,
    questions: quiz.questions.map((q) => ({
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      choices: q.choices ? q.choices.map((c) => ({ id: c.id, text: c.text })) : null,
    })),
  };
}

function isCorrect(q, value) {
  if (q.type === "single") {
    if (typeof value !== "string" || !q.choices.some((c) => c.id === value)) {
      throw bad(`Answer for ${q.id} must be one choice id.`);
    }
    return value === q.answer;
  }
  if (q.type === "multi") {
    if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || !q.choices.some((c) => c.id === v))) {
      throw bad(`Answer for ${q.id} must be an array of choice ids.`);
    }
    const got = new Set(value);
    return got.size === q.answer.length && q.answer.every((a) => got.has(a));
  }
  if (typeof value !== "number" || !Number.isFinite(value)) throw bad(`Answer for ${q.id} must be a finite number.`);
  return Math.abs(value - q.answer) <= q.tolerance;
}

/** @returns {{score: number, correct: number, total: number, results: {questionId: string, correct: boolean, explanation: string}[]}} */
function gradeQuiz(quiz, answers) {
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) throw bad('"answers" must be an object.');
  const known = new Set(quiz.questions.map((q) => q.id));
  for (const key of Object.keys(answers)) if (!known.has(key)) throw bad(`Unknown question "${key}".`);
  let correct = 0;
  const results = quiz.questions.map((q) => {
    const ok = answers[q.id] === undefined || answers[q.id] === null ? false : isCorrect(q, answers[q.id]);
    if (ok) correct++;
    return { questionId: q.id, correct: ok, explanation: q.explanation };
  });
  const total = quiz.questions.length;
  return { score: total ? correct / total : 0, correct, total, results };
}

module.exports = { publicQuiz, gradeQuiz };
