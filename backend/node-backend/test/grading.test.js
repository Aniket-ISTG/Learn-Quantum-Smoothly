const test = require("node:test");
const assert = require("node:assert/strict");
const { CHALLENGES } = require("../content/challenges");
const { QUIZZES } = require("../content/quizzes");
const { runCheck } = require("../grading/checks");
const { publicQuiz, gradeQuiz } = require("../grading/quiz");
const { publicChallenge, gradeSubmission, HIDDEN_MESSAGES } = require("../grading/challenge");
const { findOracleBlock } = require("../grading/checks");
const { REASONS } = require("../lib/types");
const { toQasm } = require("../circuit/qasm-export");
const { HttpError } = require("../lib/http");

const byId = (id) => CHALLENGES.find((c) => c.id === id);
const empty = (ch, params) => ({ cols: [], init: Array(ch.qubits(params)).fill(0) });
const circuitChallenges = () => CHALLENGES.filter((c) => c.entry !== "values");
const EXPECTED_EMPTY = {
  "prepare-minus": "wrong_state", "z-from-hx": "wrong_unitary", "uniform-3": "wrong_state",
  "bell-phi-plus": "wrong_state", "quarter-one": "wrong_distribution", "dj-mask": "wrong_outcome",
  "bv-secret": "wrong_outcome", "grover-2q": "wrong_outcome", "qft-3": "wrong_unitary", "qpe-t": "wrong_outcome",
};

// ---------- checks ----------

test("every circuit challenge solution passes every case", () => {
  for (const ch of circuitChallenges()) {
    for (const c of ch.cases) {
      const r = runCheck(ch, c.params, ch.solution(c.params));
      assert.equal(r.reason, "ok", `${ch.id}/${c.id}: ${r.message}`);
      assert.equal(r.passed, true);
    }
  }
});

test("an empty circuit fails each circuit challenge with the expected reason", () => {
  for (const ch of circuitChallenges()) {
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
    const visParams = ch.cases.find((c) => c.visible).params;
    const allowed = ch.oracle ? ch.oracle.publicParams || [] : Object.keys(visParams);
    assert.deepEqual(Object.keys(pub.visibleParams).sort(), allowed.filter((k) => k in visParams).sort(), ch.id);
    for (const c of ch.cases.filter((x) => !x.visible)) assert.ok(!text.includes(`"${c.id}"`));
  }
  const dj = publicChallenge(byId("dj-mask"));
  assert.deepEqual(dj.visibleParams, { n: 2 });
  assert.ok(!JSON.stringify(dj).includes('"mask":5'));
});

test("publicChallenge adds concepts, frameworks, entry, codeByFramework and lockedColumns", () => {
  for (const ch of CHALLENGES) {
    const pub = publicChallenge(ch);
    assert.deepEqual(pub.concepts, ch.concepts);
    assert.deepEqual(pub.frameworks, ch.frameworks);
    assert.equal(pub.entry, ch.entry);
    assert.deepEqual(pub.starter.codeByFramework, ch.starter.codeByFramework);
    assert.equal(pub.starter.code, ch.starter.codeByFramework.qiskit);
    for (const k of ["oracle", "circuitVariants", "function", "ops"]) assert.ok(!(k in pub), k);
    if (!ch.oracle) {
      assert.equal(pub.lockedColumns, null, ch.id);
      continue;
    }
    const block = ch.oracle.columns(ch.cases.find((c) => c.visible).params);
    assert.deepEqual(pub.lockedColumns, { from: 0, to: block.length }, ch.id);
    const found = findOracleBlock(ch.starter.circuit.cols, block);
    assert.deepEqual([found.count, found.index], [1, pub.lockedColumns.from]);
  }
  assert.equal(publicChallenge(byId("qaoa-maxcut")).entry, "values");
  assert.deepEqual(publicChallenge(byId("qaoa-maxcut")).frameworks, ["qiskit", "cirq", "pennylane"]);
});

test("circuit submission on a plain challenge grades the visible case only", async () => {
  const ch = byId("bell-phi-plus");
  const vis = ch.cases.find((c) => c.visible);
  const ok = await gradeSubmission(ch, { kind: "circuit", circuit: ch.solution(vis.params) }, {});
  assert.equal(ok.passed, true);
  assert.equal(ok.score, 1);
  assert.equal(ok.cases.length, 1);
  assert.equal(ok.run, null);
  const no = await gradeSubmission(ch, { kind: "circuit", circuit: empty(ch, vis.params) }, {});
  assert.equal(no.passed, false);
  assert.equal(no.cases[0].reason, "wrong_state");
});

test("a non-array init is invalid_circuit, never a throw (b05-A1)", async () => {
  const ch = byId("prepare-minus");
  for (const init of ["abc", 5, { 0: 1 }, true]) {
    assert.equal(runCheck(ch, {}, { cols: [["H"], ["Z"]], init }).reason, "invalid_circuit", JSON.stringify(init));
    const r = await gradeSubmission(ch, { kind: "circuit", circuit: { cols: [["H"], ["Z"]], init } }, {});
    assert.equal(r.cases[0].reason, "invalid_circuit");
  }
  assert.equal(runCheck(ch, {}, { cols: [["H"], ["Z"]], init: null }).reason, "ok");
  assert.equal(runCheck(ch, {}, { cols: [["H"], ["Z"]] }).reason, "ok");
});

// ---------- oracle challenges, circuit kind (b05-A2) ----------

const ORACLE_IDS = ["dj-mask", "bv-secret", "grover-2q", "qpe-t"];
const visOf = (ch) => ch.cases.find((c) => c.visible);
const submitCircuit = (ch, circuit) => gradeSubmission(ch, { kind: "circuit", circuit }, {});
const wires = (ch, params) => Array.from({ length: ch.qubits(params) }, () => 1);
const xOn = (ch, params, ws) => {
  const col = wires(ch, params);
  for (const w of ws) col[w] = "X";
  return { cols: ws.length ? [col] : [], init: Array(ch.qubits(params)).fill(0) };
};

test("oracle challenges: the real solution passes the visible case and every variant", async () => {
  for (const id of ORACLE_IDS) {
    const ch = byId(id);
    const r = await submitCircuit(ch, ch.solution(visOf(ch).params));
    assert.equal(r.cases.length, 1 + ch.circuitVariants.length, id);
    assert.deepEqual(r.cases.map((c) => c.id), ["visible", ...ch.circuitVariants.map((v) => v.id)]);
    assert.deepEqual(r.cases.map((c) => c.visible), [true, ...ch.circuitVariants.map(() => false)]);
    assert.ok(r.passed, `${id}: ${JSON.stringify(r.cases)}`);
    assert.equal(r.score, 1);
  }
});

test("the four hard-wired circuits from b05-A2 no longer pass", async () => {
  // each one writes the visible answer straight onto the wires, with and without the oracle block
  for (const id of ORACLE_IDS) {
    const ch = byId(id);
    const params = visOf(ch).params;
    const answer = ch.expected(params);
    const ws = [...answer].reverse().flatMap((b, w) => (b === "1" ? [w] : []));
    const bare = xOn(ch, params, ws);
    const noBlock = await submitCircuit(ch, bare);
    assert.equal(noBlock.passed, false, `${id} without the block`);
    assert.equal(noBlock.cases[0].reason, "oracle_modified", id);
    assert.ok(noBlock.cases.every((c) => c.reason === "oracle_modified"), id);

    const withBlock = await submitCircuit(ch, { cols: [...ch.starter.circuit.cols, ...bare.cols], init: bare.init });
    assert.equal(withBlock.passed, false, `${id} with the block`);
    assert.ok(withBlock.cases.some((c) => !c.visible && !c.passed), id);
    assert.ok(withBlock.score < 1, id);
  }
});

test("oracle_modified: block removed, changed, duplicated or split", async () => {
  const ch = byId("dj-mask");
  const params = visOf(ch).params;
  const sol = ch.solution(params);
  const block = ch.starter.circuit.cols;
  const reasons = async (cols) => (await submitCircuit(ch, { cols, init: sol.init })).cases.map((c) => c.reason);
  const inSol = findOracleBlock(sol.cols, block);
  assert.equal(inSol.count, 1);

  const without = sol.cols.filter((c) => !block.some((b) => JSON.stringify(b) === JSON.stringify(c)));
  assert.ok((await reasons(without)).every((r) => r === "oracle_modified"));
  const changed = sol.cols.map((c, i) => (i === inSol.index ? [1, "•", "X"] : c));
  assert.ok((await reasons(changed)).every((r) => r === "oracle_modified"));
  assert.ok((await reasons([...sol.cols, ...block])).every((r) => r === "oracle_modified"));
  const split = [...sol.cols.slice(0, inSol.index + 1), ["H"], ...sol.cols.slice(inSol.index + 1)];
  assert.ok((await reasons(split)).every((r) => r === "oracle_modified"));

  // hidden variants carry the fixed text only
  const r = await submitCircuit(ch, { cols: without, init: sol.init });
  assert.equal(r.score, 0);
  for (const c of r.cases.filter((x) => !x.visible)) assert.equal(c.message, HIDDEN_MESSAGES.oracle_modified);
});

test("the oracle block is found with trailing empty entries trimmed", async () => {
  const ch = byId("dj-mask");
  const params = visOf(ch).params;
  const sol = ch.solution(params);
  const padded = sol.cols.map((c) => [...c, 1, null]);
  const r = await submitCircuit(ch, { cols: padded, init: sol.init });
  assert.equal(r.passed, true, JSON.stringify(r.cases));
  const objects = byId("qpe-t");
  const qsol = objects.solution(visOf(objects).params);
  assert.equal((await submitCircuit(objects, qsol)).passed, true);
});

test("bad submission shapes are INVALID_REQUEST", async () => {
  const ch = byId("prepare-minus");
  for (const s of [null, { kind: "nope" }, { kind: "circuit" }, { kind: "circuit", circuit: { cols: 3 } }, { kind: "code", framework: "julia", code: "x" }, { kind: "code", framework: "qiskit", code: "" }, { kind: "code", code: "x" }, { kind: "code", framework: "qiskit", code: 5 }]) {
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

const paramsOf = (ch, caseId) => ch.cases.find((c) => c.id === caseId).params;
const solutionQasm = (ch, c) => qasmOf({ ...ch.solution(paramsOf(ch, c.id)), init: Array(ch.qubits(paramsOf(ch, c.id))).fill(0) });

test("code path: solution qasm passes every case and request shape is right", async () => {
  const ch = byId("bv-secret");
  const ex = exec((req) => ({
    ...okRes,
    versions: { qiskit: "2.6.3", numpy: "2.4.6" },
    circuits: req.cases.map((c) => ({ caseId: c.id, qasm: solutionQasm(ch, c) })),
  }));
  const r = await gradeSubmission(ch, codeSub, { executor: ex });
  assert.equal(ex.calls.length, 1);
  const req = ex.calls[0];
  assert.equal(req.mode, "challenge");
  assert.equal(req.framework, "qiskit");
  assert.equal(req.entry, "build");
  assert.equal(req.function, "build");
  assert.equal(req.cases.length, ch.cases.length);
  assert.equal(req.cases.filter((c) => c.visible).length, 1);
  for (const c of req.cases) {
    const own = ch.cases.find((x) => x.id === c.id);
    assert.equal(c.visible, own.visible);
    assert.equal(c.qubits, ch.qubits(own.params));
    assert.deepEqual(c.params, { n: own.params.n });
    assert.deepEqual(c.oracle, ch.oracle.ops(own.params));
  }
  assert.equal(r.passed, true);
  assert.equal(r.score, 1);
  assert.equal(r.cases.length, ch.cases.length);
  assert.deepEqual(r.run, { stdout: "hi", stderr: "", truncated: false, timedOut: false });
  assert.deepEqual(r.versions, { qiskit: "2.6.3", numpy: "2.4.6" });
});

test("code path: secrets never reach the executor, only public params and oracle ops", async () => {
  for (const id of ORACLE_IDS) {
    const ch = byId(id);
    const ex = exec({ ...okRes, circuits: [] });
    await gradeSubmission(ch, codeSub, { executor: ex });
    for (const c of ex.calls[0].cases) {
      const own = ch.cases.find((x) => x.id === c.id);
      const secretKeys = Object.keys(own.params).filter((k) => !ch.oracle.publicParams.includes(k));
      assert.ok(secretKeys.length > 0, id);
      for (const k of secretKeys) assert.ok(!(k in c.params), `${id}/${c.id} sends ${k}`);
      assert.ok(Array.isArray(c.oracle));
    }
  }
  // challenges without an oracle send full params and no oracle
  const ex = exec({ ...okRes, circuits: [] });
  await gradeSubmission(byId("prepare-minus"), codeSub, { executor: ex });
  assert.equal(ex.calls[0].cases[0].oracle, undefined);
  assert.equal(ex.calls[0].cases[0].qubits, 1);
});

test("code path: cirq and pennylane submissions reach the executor with their framework", async () => {
  const ch = byId("dj-mask");
  for (const framework of ["cirq", "pennylane", "qiskit"]) {
    const ex = exec((req) => ({ ...okRes, circuits: req.cases.map((c) => ({ caseId: c.id, qasm: solutionQasm(ch, c) })) }));
    const r = await gradeSubmission(ch, { kind: "code", framework, code: "def build(n, oracle): pass" }, { executor: ex });
    assert.equal(ex.calls[0].framework, framework);
    assert.equal(r.passed, true, framework);
  }
  // a framework the challenge does not list is refused before any executor call
  const only = { ...ch, frameworks: ["qiskit"] };
  const ex = exec({ ...okRes, circuits: [] });
  await assert.rejects(gradeSubmission(only, { kind: "code", framework: "cirq", code: "x" }, { executor: ex }), (e) => e.code === "INVALID_REQUEST");
  assert.equal(ex.calls.length, 0);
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

test("hidden-case messages are fixed text per reason, with no learner text or numbers", async () => {
  const ch = byId("bv-secret");
  const LEAK = "SECRET_LEARNER_TEXT 110 seed=42";
  const sol = (c) => ({ caseId: c.id, qasm: solutionQasm(ch, c) });
  const variants = {
    build_error: (c) => ({ caseId: c.id, error: `ValueError: ${LEAK}` }),
    timeout: (c) => ({ caseId: c.id, error: "timeout", timedOut: true }),
    no_circuit: (c) => ({ caseId: c.id, qasm: null }),
    unsupported_gate: (c) => ({ caseId: c.id, qasm: 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[1];\nreset q[0];\n' }),
    wrong_outcome: (c) => ({ caseId: c.id, qasm: 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[5];\nh q[0];\n' }),
    wrong_qubit_count: (c) => ({ caseId: c.id, qasm: 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\nh q[0];\n' }),
  };
  for (const [reason, make] of Object.entries(variants)) {
    const ex = exec((req) => ({ ...okRes, circuits: req.cases.map((c) => (c.visible ? sol(c) : make(c))) }));
    const r = await gradeSubmission(ch, codeSub, { executor: ex });
    const hidden = r.cases.filter((c) => !c.visible);
    assert.equal(hidden.length, 2);
    for (const c of hidden) {
      assert.equal(c.passed, false);
      assert.equal(c.message, HIDDEN_MESSAGES[c.reason], reason);
      assert.ok(!c.message.includes("SECRET") && !/\d/.test(c.message), `${reason}: ${c.message}`);
    }
    assert.ok(!JSON.stringify(r).includes("SECRET_LEARNER_TEXT"), reason);
    assert.equal(r.cases.find((c) => c.visible).passed, true);
  }
  // the visible case may still show its own build error
  const ex = exec((req) => ({ ...okRes, circuits: req.cases.map((c) => ({ caseId: c.id, error: "ValueError: oops" })) }));
  const r = await gradeSubmission(ch, codeSub, { executor: ex });
  assert.match(r.cases.find((c) => c.visible).message, /oops/);
  assert.ok(!r.cases.filter((c) => !c.visible).some((c) => /oops/.test(c.message)));
});

test("every reason except ok has a hidden message", () => {
  for (const reason of REASONS.filter((r) => r !== "ok")) assert.equal(typeof HIDDEN_MESSAGES[reason], "string", reason);
  for (const m of Object.values(HIDDEN_MESSAGES)) assert.match(m, /^A hidden test case failed/);
  assert.equal(HIDDEN_MESSAGES.wrong_outcome, "A hidden test case failed: the outcome is wrong.");
});

test("a hidden build_error from a process-level crash also carries no learner text", async () => {
  const ch = byId("bv-secret");
  const ex = exec({ ...okRes, ok: false, exitCode: 1, error: { type: "NameError", message: "name 'zzz' is not defined", line: 3 }, circuits: [] });
  const r = await gradeSubmission(ch, codeSub, { executor: ex });
  assert.equal(r.cases.find((c) => c.visible).reason, "runtime_error");
  assert.match(r.cases.find((c) => c.visible).message, /NameError/);
  for (const c of r.cases.filter((x) => !x.visible)) assert.equal(c.message, HIDDEN_MESSAGES.runtime_error);
});

// ---------- QAOA and VQE (values entry) ----------

const valuesExec = (ch, pick) => exec((req) => ({
  ...okRes,
  circuits: req.cases.map((c) => ({ caseId: c.id, values: pick(c, ch.cases.find((x) => x.id === c.id).params) })),
}));

test("values challenges: reference answers pass every case and the request names entry and function", async () => {
  for (const id of ["qaoa-maxcut", "vqe-two-qubit"]) {
    const ch = byId(id);
    const ex = valuesExec(ch, (c, params) => ch.solution(params));
    const r = await gradeSubmission(ch, { kind: "code", framework: "cirq", code: "def f(): pass" }, { executor: ex });
    assert.equal(ex.calls[0].entry, "values");
    assert.equal(ex.calls[0].function, ch.function);
    assert.equal(ex.calls[0].framework, "cirq");
    assert.ok(ex.calls[0].cases.every((c) => c.oracle === undefined));
    assert.deepEqual(ex.calls[0].cases.map((c) => c.params), ch.cases.map((c) => c.params));
    assert.equal(r.passed, true, `${id}: ${JSON.stringify(r.cases)}`);
    assert.equal(r.cases.length, ch.cases.length);
  }
});

test("values challenges: bad numbers fail on recomputed values, never on a claim", async () => {
  const qaoa = byId("qaoa-maxcut");
  const sub = { kind: "code", framework: "qiskit", code: "def angles(n, edges): pass" };
  const run = async (ch, pick) => gradeSubmission(ch, sub, { executor: valuesExec(ch, pick) });

  const zero = await run(qaoa, () => [0, 0]);
  assert.equal(zero.passed, false);
  assert.ok(zero.cases.every((c) => c.reason === "wrong_value"));
  assert.equal(zero.score, 0);
  const hiddenOnly = await run(qaoa, (c, params) => (c.visible ? qaoa.solution(params) : [0, 0]));
  assert.equal(hiddenOnly.cases.find((c) => c.visible).passed, true);
  assert.equal(hiddenOnly.score, 0.25);
  for (const c of hiddenOnly.cases.filter((x) => !x.visible)) assert.equal(c.message, HIDDEN_MESSAGES.wrong_value);

  const short = await run(qaoa, () => [0.5]);
  assert.ok(short.cases.every((c) => c.reason === "wrong_value"));
  const junk = await run(qaoa, () => [0.5, "x"]);
  assert.ok(junk.cases.every((c) => c.reason === "build_error"));
  const noValues = await gradeSubmission(qaoa, sub, { executor: exec({ ...okRes, circuits: [{ caseId: "visible", qasm: "OPENQASM 2.0;" }] }) });
  assert.equal(noValues.cases.find((c) => c.visible).reason, "no_circuit");

  const vqe = byId("vqe-two-qubit");
  const off = await run(vqe, () => [0, 0, 0, 0]);
  assert.equal(off.passed, false);
  assert.ok(off.cases.every((c) => c.reason === "wrong_value"));
  const near = await run(vqe, (c, params) => vqe.solution(params).map((t, i) => (i === 0 ? t + 0.5 : t)));
  assert.equal(near.passed, false);
  // the fixed message carries no energy, threshold or angle
  assert.ok(!/\d/.test(JSON.stringify(off.cases.map((c) => c.message)).replace(/A hidden test case failed/g, "")));
});

test("values challenges reject circuit submissions", async () => {
  await assert.rejects(
    gradeSubmission(byId("qaoa-maxcut"), { kind: "circuit", circuit: { cols: [] } }, {}),
    (e) => e.code === "INVALID_REQUEST",
  );
});

test("timeouts: visible process timing out is reported on the visible case, hidden timeouts on their own case", async () => {
  const ch = byId("bv-secret");
  const ex = exec((req) => ({
    ...okRes, ok: false, timedOut: true,
    circuits: req.cases.map((c) => (c.visible ? { caseId: c.id, error: "The program timed out" } : { caseId: c.id, qasm: solutionQasm(ch, c) })),
  }));
  const r = await gradeSubmission(ch, codeSub, { executor: ex });
  assert.equal(r.cases.find((c) => c.visible).reason, "timeout");
  assert.equal(r.run.timedOut, true);
  assert.ok(r.cases.filter((c) => !c.visible).every((c) => c.passed));
});
