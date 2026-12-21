/**
 * Quiz public view and grading. The answer key never leaves this module except as pass/fail + explanation.
 */
const { HttpError, CODES } = require("../lib/http");
const { QUIZZES } = require("../content/quizzes");
const { CONCEPT_IDS } = require("../content/concepts");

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
      concepts: [...q.concepts],
      prompt: q.prompt,
      choices: q.choices ? q.choices.map((c) => ({ id: c.id, text: c.text })) : null,
    })),
  };
}

/** Every quiz question with its key `<quizId>/<questionId>`. */
const QUESTION_BANK = Object.freeze(
  QUIZZES.flatMap((quiz) =>
    quiz.questions.map((question) => Object.freeze({ key: `${quiz.id}/${question.id}`, quizId: quiz.id, moduleId: quiz.moduleId, question })),
  ),
);
const BANK_BY_KEY = new Map(QUESTION_BANK.map((e) => [e.key, e]));

/** @returns the bank entry or null */
const findQuestion = (key) => BANK_BY_KEY.get(key) || null;

/** One bank entry without answer, tolerance or explanation. */
function publicQuestion(entry) {
  const q = entry.question;
  return {
    key: entry.key,
    quizId: entry.quizId,
    moduleId: entry.moduleId,
    id: q.id,
    type: q.type,
    concepts: [...q.concepts],
    prompt: q.prompt,
    choices: q.choices ? q.choices.map((c) => ({ id: c.id, text: c.text })) : null,
  };
}

/** Concepts with fewer than 2 tagged quiz questions, in taxonomy order. Reported, not padded. */
const CONTENT_GAPS = Object.freeze(
  (() => {
    const counts = new Map();
    for (const { question } of QUESTION_BANK) for (const id of question.concepts) counts.set(id, (counts.get(id) || 0) + 1);
    return CONCEPT_IDS.filter((id) => (counts.get(id) || 0) < 2);
  })(),
);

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

/** Grade one question; null or missing is wrong, a malformed value throws. */
function gradeQuestion(question, value) {
  return value === undefined || value === null ? false : isCorrect(question, value);
}

/** @returns {{score: number, correct: number, total: number, results: {questionId: string, concepts: string[], correct: boolean, explanation: string}[]}} */
function gradeQuiz(quiz, answers) {
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) throw bad('"answers" must be an object.');
  const known = new Set(quiz.questions.map((q) => q.id));
  for (const key of Object.keys(answers)) if (!known.has(key)) throw bad(`Unknown question "${key}".`);
  let correct = 0;
  const results = quiz.questions.map((q) => {
    const ok = gradeQuestion(q, answers[q.id]);
    if (ok) correct++;
    return { questionId: q.id, concepts: [...q.concepts], correct: ok, explanation: q.explanation };
  });
  const total = quiz.questions.length;
  return { score: total ? correct / total : 0, correct, total, results };
}

module.exports = { publicQuiz, gradeQuiz, QUESTION_BANK, CONTENT_GAPS, findQuestion, publicQuestion, gradeQuestion };
