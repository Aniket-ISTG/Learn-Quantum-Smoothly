const test = require("node:test");
const assert = require("node:assert/strict");
const { CHALLENGES } = require("../content/challenges");
const { QUIZZES } = require("../content/quizzes");
const { runCheck } = require("../grading/checks");
const { publicQuiz, gradeQuiz } = require("../grading/quiz");
const { publicChallenge, gradeSubmission } = require("../grading/challenge");
const { toQasm } = require("../circuit/qasm-export");
const { HttpError } = require("../lib/http");

const byId = (id) => CHALLENGES.find((c) => c.id === id);
const empty = (ch, params) => ({ cols: [], init: Array(ch.qubits(params)).fill(0) });
const EXPECTED_EMPTY = {
  "prepare-minus": "wrong_state", "z-from-hx": "wrong_unitary", "uniform-3": "wrong_state",
  "bell-phi-plus": "wrong_state", "quarter-one": "wrong_distribution", "dj-mask": "wrong_outcome",
  "bv-secret": "wrong_outcome", "grover-2q": "wrong_outcome", "qft-3": "wrong_unitary", "qpe-t": "wrong_outcome",
};

// ---------- checks ----------

test("every challenge solution passes every case", () => {
  for (const ch of CHALLENGES) {
    for (const c of ch.cases) {
      const r = runCheck(ch, c.params, ch.solution(c.params));
      assert.equal(r.reason, "ok", `${ch.id}/${c.id}: ${r.message}`);
      assert.equal(r.passed, true);
    }
  }
});

test("an empty circuit fails each challenge with the expected reason", () => {
  for (const ch of CHALLENGES) {
    for (const c of ch.cases) {
      const r = runCheck(ch, c.params, empty(ch, c.params));
      // outcome challenges whose expected bits are all zeros pass on an empty circuit by design
      if (ch.checkType === "outcome" && ch.expected(c.params).replace(/0/g, "") === "") continue;
      assert.equal(r.reason, EXPECTED_EMPTY[ch.id], `${ch.id}/${c.id}`);
      assert.equal(r.passed, false);
    }
  }
});

test("messages never leak the expected bits", () => {
  const ch = byId("bv-secret");
  const c = ch.cases[0];
  const r = runCheck(ch, c.params, empty(ch, c.params));
  assert.ok(!r.message.includes(ch.expected(c.params)));
});

test("forbidden gate, prefix match", () => {
  const ch = byId("z-from-hx");
  assert.equal(runCheck(ch, {}, { cols: [["Z"]] }).reason, "forbidden_gate");
  assert.equal(runCheck(ch, {}, { cols: [[{ id: "Rzft", arg: "pi" }]] }).reason, "forbidden_gate");
  const qft = byId("qft-3");
  assert.equal(runCheck(qft, {}, { cols: [["QFT3"]] }).reason, "forbidden_gate");
});

test("too many gates", () => {
  const ch = byId("prepare-minus");
  const cols = Array.from({ length: 7 }, () => ["X"]);
  assert.equal(runCheck(ch, {}, { cols }).reason, "too_many_gates");
  assert.equal(runCheck(ch, {}, { cols: Array.from({ length: 6 }, () => ["X"]) }).reason, "wrong_state");
});

test("wrong qubit count", () => {
  const ch = byId("bell-phi-plus");
  assert.equal(runCheck(ch, {}, { cols: [["H"]] }).reason, "wrong_qubit_count");
  assert.equal(runCheck(ch, {}, { cols: [["H"], [1, 1, "X"]] }).reason, "wrong_qubit_count");
});

test("has_measurement for state and unitary checks", () => {
  const ch = byId("prepare-minus");
  assert.equal(runCheck(ch, {}, { cols: [["X"], ["H"], ["Measure"]] }).reason, "has_measurement");
});

test("invalid circuit", () => {
  const ch = byId("prepare-minus");
  assert.equal(runCheck(ch, {}, { cols: [["NoSuchGate"]] }).reason, "invalid_circuit");
  assert.equal(runCheck(ch, {}, null).reason, "invalid_circuit");
});

test("Rzft(pi) passes a unitary check against Z (global phase)", () => {
  const ch = { ...byId("z-from-hx"), forbiddenGates: [], maxGates: null };
  const r = runCheck(ch, {}, { cols: [[{ id: "Rzft", arg: "pi" }]] });
  assert.equal(r.reason, "ok");
  assert.equal(runCheck(ch, {}, { cols: [["X"]] }).reason, "wrong_unitary");
});

test("state check is phase-insensitive and ignores submitted init", () => {
  const ch = byId("prepare-minus");
  assert.equal(runCheck(ch, {}, { cols: [["H"], ["Z"]], init: [1] }).reason, "ok");
});

// ---------- quizzes ----------

test("publicQuiz hides the key", () => {
  const text = JSON.stringify(QUIZZES.map(publicQuiz));
  assert.ok(!/"answer"|"explanation"|"tolerance"/.test(text));
  assert.equal(publicQuiz(QUIZZES[0]).questions.length, 5);
});

function perfectAnswers(quiz) {
  return Object.fromEntries(quiz.questions.map((q) => [q.id, q.answer]));
}

test("gradeQuiz scores, counts unanswered as wrong, returns explanations", () => {
  const quiz = QUIZZES[0];
  const full = gradeQuiz(quiz, perfectAnswers(quiz));
  assert.equal(full.score, 1);
  assert.equal(full.correct, 5);
  assert.equal(full.total, 5);
  assert.ok(full.results.every((r) => r.correct && r.explanation));

  const answers = perfectAnswers(quiz);
  delete answers.q1;
  const partial = gradeQuiz(quiz, answers);
  assert.equal(partial.correct, 4);
  assert.equal(partial.score, 0.8);
  assert.equal(partial.results[0].correct, false);

  assert.equal(gradeQuiz(quiz, {}).correct, 0);
});

test("gradeQuiz: multi needs the exact set, numeric uses tolerance", () => {
  const quiz = QUIZZES[0];
  const multi = quiz.questions.find((q) => q.type === "multi");
  const numeric = quiz.questions.find((q) => q.type === "numeric");
  const reversed = [...multi.answer].reverse();
  assert.equal(gradeQuiz(quiz, { [multi.id]: reversed }).results.find((r) => r.questionId === multi.id).correct, true);
  assert.equal(gradeQuiz(quiz, { [multi.id]: multi.answer.slice(1) }).results.find((r) => r.questionId === multi.id).correct, false);
  const near = gradeQuiz(quiz, { [numeric.id]: numeric.answer + numeric.tolerance / 2 });
  assert.equal(near.results.find((r) => r.questionId === numeric.id).correct, true);
  const far = gradeQuiz(quiz, { [numeric.id]: numeric.answer + numeric.tolerance * 3 });
  assert.equal(far.results.find((r) => r.questionId === numeric.id).correct, false);
});

test("gradeQuiz rejects wrong-type answers and unknown questions", () => {
  const quiz = QUIZZES[0];
  const single = quiz.questions.find((q) => q.type === "single");
  const multi = quiz.questions.find((q) => q.type === "multi");
  const numeric = quiz.questions.find((q) => q.type === "numeric");
  const bads = [
    { [single.id]: 3 }, { [single.id]: ["a"] }, { [single.id]: "zzz" },
    { [multi.id]: "a" }, { [multi.id]: [1] }, { [numeric.id]: "0.25" }, { [numeric.id]: NaN },
    { nope: "a" },
  ];
  for (const a of bads) {
    assert.throws(() => gradeQuiz(quiz, a), (e) => e instanceof HttpError && e.code === "INVALID_REQUEST", JSON.stringify(a));
  }
  assert.throws(() => gradeQuiz(quiz, null), (e) => e.code === "INVALID_REQUEST");
  assert.throws(() => gradeQuiz(quiz, []), (e) => e.code === "INVALID_REQUEST");
});

// ---------- challenges ----------

test("publicChallenge hides solution, expected, check and hidden params", () => {
  for (const ch of CHALLENGES) {
    const pub = publicChallenge(ch);
    const text = JSON.stringify(pub);
    for (const key of ["solution", "expected", "check", "cases"]) assert.ok(!(key in pub), key);
    assert.equal(pub.qubits, ch.qubits(ch.cases.find((c) => c.visible).params));
    assert.deepEqual(pub.visibleParams, ch.cases.find((c) => c.visible).params);
    for (const c of ch.cases.filter((x) => !x.visible)) assert.ok(!text.includes(`"${c.id}"`));
  }
  const dj = publicChallenge(byId("dj-mask"));
  assert.deepEqual(dj.visibleParams, { n: 2, mask: 3 });
  assert.ok(!JSON.stringify(dj).includes('"mask":5'));
});

test("circuit submission grades the visible case only", async () => {
  const ch = byId("dj-mask");
  const vis = ch.cases.find((c) => c.visible);
  const ok = await gradeSubmission(ch, { kind: "circuit", circuit: ch.solution(vis.params) }, {});
  assert.equal(ok.passed, true);
  assert.equal(ok.score, 1);
  assert.equal(ok.cases.length, 1);
  assert.equal(ok.run, null);
  const no = await gradeSubmission(ch, { kind: "circuit", circuit: empty(ch, vis.params) }, {});
  assert.equal(no.passed, false);
  assert.equal(no.cases[0].reason, "wrong_outcome");
});

test("bad submission shapes are INVALID_REQUEST", async () => {
  const ch = byId("prepare-minus");
  for (const s of [null, { kind: "nope" }, { kind: "circuit" }, { kind: "circuit", circuit: { cols: 3 } }, { kind: "code", framework: "cirq", code: "x" }, { kind: "code", framework: "qiskit", code: "" }]) {
    await assert.rejects(gradeSubmission(ch, s, { executor: { runCode: async () => ({}) } }), (e) => e.code === "INVALID_REQUEST", JSON.stringify(s));
  }
});

// ---------- code path with a fake executor ----------

const okRes = { ok: true, exitCode: 0, stdout: "hi", stderr: "", truncated: false, timedOut: false, durationMs: 5, error: null };
const qasmOf = (circuit) => toQasm({ circuit, qubits: circuit.init ? circuit.init.length : undefined }, { measurements: false }).qasm;
const codeSub = { kind: "code", framework: "qiskit", code: "def build(**p): pass" };
const exec = (res) => {
  const calls = [];
  return { calls, runCode: async (req) => { calls.push(req); return typeof res === "function" ? res(req) : res; } };
};

test("code path: solution qasm passes every case and request shape is right", async () => {
  const ch = byId("dj-mask");
  const ex = exec((req) => ({
    ...okRes,
    circuits: req.cases.map((c) => ({ caseId: c.id, qasm: qasmOf({ ...ch.solution(c.params), init: Array(ch.qubits(c.params)).fill(0) }) })),
  }));
  const r = await gradeSubmission(ch, codeSub, { executor: ex });
  assert.equal(ex.calls.length, 1);
  assert.equal(ex.calls[0].mode, "challenge");
  assert.equal(ex.calls[0].framework, "qiskit");
  assert.equal(ex.calls[0].cases.length, ch.cases.length);
  assert.equal(r.passed, true);
  assert.equal(r.score, 1);
  assert.equal(r.cases.length, ch.cases.length);
  assert.deepEqual(r.run, { stdout: "hi", stderr: "", truncated: false, timedOut: false });
});

test("code path: hard-coded answer passes visible but fails hidden cases (partial score)", async () => {
  const ch = byId("bv-secret");
  const vis = ch.cases.find((c) => c.visible);
  const fixed = { ...ch.solution(vis.params), init: Array(ch.qubits(vis.params)).fill(0) };
  const ex = exec((req) => ({ ...okRes, circuits: req.cases.map((c) => ({ caseId: c.id, qasm: qasmOf(fixed) })) }));
  const r = await gradeSubmission(ch, codeSub, { executor: ex });
  assert.equal(r.passed, false);
  assert.ok(r.score > 0 && r.score < 1);
  assert.equal(r.cases.find((c) => c.visible).passed, true);
});

test("code path reasons", async () => {
  const ch = byId("prepare-minus");
  const run = async (res) => (await gradeSubmission(ch, codeSub, { executor: exec(res) }));
  const one = (r) => { assert.equal(r.cases.length, 1); assert.equal(r.passed, false); assert.equal(r.score, 0); return r.cases[0].reason; };

  assert.equal(one(await run({ ...okRes, ok: false, timedOut: true, exitCode: null, circuits: [] })), "timeout");
  assert.equal((await run({ ...okRes, ok: false, timedOut: true, circuits: [] })).run.timedOut, true);
  assert.equal(one(await run({ ...okRes, ok: false, exitCode: 1, error: { type: "SyntaxError", message: "bad", line: 1 }, circuits: [] })), "runtime_error");
  assert.equal(one(await run({ ...okRes, ok: false, exitCode: 1, circuits: [] })), "runtime_error");
  assert.equal(one(await run({ ...okRes, circuits: [{ caseId: "visible", error: "build() raised ValueError" }] })), "build_error");
  assert.equal(one(await run({ ...okRes, circuits: [{ caseId: "visible", qasm: null }] })), "no_circuit");
  assert.equal(one(await run({ ...okRes, circuits: [] })), "no_circuit");
  assert.equal(one(await run({ ...okRes, circuits: [{ caseId: "other", qasm: "OPENQASM 2.0;" }] })), "no_circuit");
  const unsup = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[1];\nreset q[0];\n';
  assert.equal(one(await run({ ...okRes, circuits: [{ caseId: "visible", qasm: unsup }] })), "unsupported_gate");
  assert.equal(one(await run({ ...okRes, circuits: [{ caseId: "visible", qasm: "garbage" }] })), "build_error");
  // a valid circuit that is just wrong falls through to the check
  const wrong = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[1];\nh q[0];\n';
  assert.equal(one(await run({ ...okRes, circuits: [{ caseId: "visible", qasm: wrong }] })), "wrong_state");
  // wrong qubit count through the import path
  const two = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\nh q[0];\n';
  assert.equal(one(await run({ ...okRes, circuits: [{ caseId: "visible", qasm: two }] })), "wrong_qubit_count");
});

test("code path without an executor is EXECUTOR_NOT_CONFIGURED", async () => {
  await assert.rejects(gradeSubmission(byId("prepare-minus"), codeSub, { executor: null }), (e) => e.code === "EXECUTOR_NOT_CONFIGURED");
});
