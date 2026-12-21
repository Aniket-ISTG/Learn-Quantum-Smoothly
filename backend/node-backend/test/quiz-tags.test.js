const test = require("node:test");
const assert = require("node:assert/strict");
const { QUIZZES } = require("../content/quizzes");
const { CONCEPTS, CONCEPT_IDS, conceptById } = require("../content/concepts");
const {
  publicQuiz, gradeQuiz, QUESTION_BANK, CONTENT_GAPS, findQuestion, publicQuestion, gradeQuestion,
} = require("../grading/quiz");

const all = QUIZZES.flatMap((quiz) => quiz.questions.map((q) => ({ quiz, q })));

test("60 questions, each tagged with 1..3 distinct valid concept ids", () => {
  assert.equal(all.length, 60);
  for (const { quiz, q } of all) {
    const where = `${quiz.id}/${q.id}`;
    assert.ok(Array.isArray(q.concepts) && q.concepts.length >= 1 && q.concepts.length <= 3, where);
    assert.equal(new Set(q.concepts).size, q.concepts.length, `${where} repeats a tag`);
    for (const id of q.concepts) assert.ok(CONCEPT_IDS.includes(id), `${where} has unknown concept ${id}`);
  }
});

test("each question is tagged with at least one concept of its own module", () => {
  for (const { quiz, q } of all) {
    assert.ok(q.concepts.some((id) => conceptById(id).moduleId === quiz.moduleId), `${quiz.id}/${q.id}`);
  }
});

test("QUESTION_BANK keys are <quizId>/<questionId> and unique", () => {
  assert.equal(QUESTION_BANK.length, 60);
  const keys = QUESTION_BANK.map((e) => e.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const e of QUESTION_BANK) {
    assert.equal(e.key, `${e.quizId}/${e.question.id}`);
    assert.equal(e.moduleId, QUIZZES.find((z) => z.id === e.quizId).moduleId);
  }
  assert.equal(findQuestion("qubits/q3").question.id, "q3");
  assert.equal(findQuestion("qubits/q9"), null);
  assert.equal(findQuestion("nope"), null);
});

test("CONTENT_GAPS lists concepts with fewer than 2 tagged questions", () => {
  assert.deepEqual([...CONTENT_GAPS], [
    "dirac-notation", "bloch-sphere", "rotation-gates", "measurement-bases", "tensor-products", "ghz-states",
  ]);
  const counts = new Map();
  for (const { q } of all) for (const id of q.concepts) counts.set(id, (counts.get(id) || 0) + 1);
  assert.deepEqual([...CONTENT_GAPS], CONCEPTS.map((c) => c.id).filter((id) => (counts.get(id) || 0) < 2));
});

test("publicQuestion and publicQuiz carry concepts but no answer key", () => {
  for (const entry of QUESTION_BANK) {
    const p = publicQuestion(entry);
    assert.deepEqual(p.concepts, entry.question.concepts);
    assert.equal(p.key, entry.key);
    const text = JSON.stringify(p);
    for (const k of ["answer", "explanation", "tolerance"]) assert.ok(!(k in p), `${entry.key} leaks ${k}`);
    assert.ok(!text.includes(entry.question.explanation));
    for (const c of p.choices || []) assert.deepEqual(Object.keys(c).sort(), ["id", "text"]);
  }
  for (const pq of publicQuiz(QUIZZES[0]).questions) assert.ok(pq.concepts.length >= 1);
});

test("gradeQuestion: right, wrong, missing is wrong, bad shape throws", () => {
  const single = findQuestion("qubits/q1").question;
  assert.equal(gradeQuestion(single, "c"), true);
  assert.equal(gradeQuestion(single, "a"), false);
  assert.equal(gradeQuestion(single, null), false);
  assert.equal(gradeQuestion(single, undefined), false);
  assert.throws(() => gradeQuestion(single, "z"));
  const num = findQuestion("qubits/q2").question;
  assert.equal(gradeQuestion(num, 0.25), true);
  assert.equal(gradeQuestion(num, 0.5), false);
});

test("gradeQuiz results include concepts", () => {
  const r = gradeQuiz(QUIZZES[0], {});
  assert.equal(r.correct, 0);
  for (const [i, res] of r.results.entries()) assert.deepEqual(res.concepts, QUIZZES[0].questions[i].concepts);
});
