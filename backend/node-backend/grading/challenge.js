/**
 * Challenge public view and submission grading.
 * Circuit submissions grade the visible case; code submissions run every case in one executor call.
 */
const { HttpError, CODES } = require("../lib/http");
const { CircuitError } = require("../circuit/errors");
const { fromQasm } = require("../circuit/qasm-import");
const { runCheck } = require("./checks");

const bad = (message) => new HttpError(CODES.INVALID_REQUEST, message);
const visibleCase = (ch) => ch.cases.find((c) => c.visible);

function publicChallenge(ch) {
  const vis = visibleCase(ch);
  return {
    id: ch.id,
    moduleId: ch.moduleId,
    title: ch.title,
    difficulty: ch.difficulty,
    qubits: ch.qubits(vis.params),
    checkType: ch.checkType,
    prompt: ch.prompt,
    kinds: [...ch.kinds],
    forbiddenGates: [...ch.forbiddenGates],
    maxGates: ch.maxGates,
    starter: { circuit: ch.starter.circuit ?? null, code: ch.starter.code ?? null },
    visibleParams: vis.params,
  };
}

const caseResult = (c, r) => ({ id: c.id, visible: c.visible, passed: r.passed, reason: r.reason, message: r.message });
const failCase = (c, reason, message) => caseResult(c, { passed: false, reason, message });

function summarize(cases, run) {
  const passedCount = cases.filter((c) => c.passed).length;
  return { passed: passedCount === cases.length, score: cases.length ? passedCount / cases.length : 0, cases, run };
}

function gradeCircuit(ch, submission) {
  const c = visibleCase(ch);
  if (!submission.circuit || typeof submission.circuit !== "object" || !Array.isArray(submission.circuit.cols)) {
    throw bad('"circuit" must be an object with a "cols" array.');
  }
  return summarize([caseResult(c, runCheck(ch, c.params, submission.circuit))], null);
}

function importFailure(c, err) {
  if (err instanceof HttpError && err.code === CODES.UNSUPPORTED_QASM) {
    return failCase(c, "unsupported_gate", `Your circuit uses an operation the grader cannot read: ${err.message}`);
  }
  if (err instanceof HttpError) return failCase(c, "build_error", `The circuit your code built could not be read: ${err.message}`);
  if (err instanceof CircuitError) return failCase(c, "invalid_circuit", err.message);
  throw err;
}

async function gradeCode(ch, submission, deps) {
  if (typeof submission.code !== "string" || !submission.code.trim()) throw bad('"code" must be a non-empty string.');
  if (submission.framework !== "qiskit") throw bad('"framework" must be "qiskit".');
  if (!deps || !deps.executor) throw new HttpError(CODES.EXECUTOR_NOT_CONFIGURED, "Code execution is not configured.");

  const res = await deps.executor.runCode({
    code: submission.code,
    framework: "qiskit",
    mode: "challenge",
    cases: ch.cases.map((c) => ({ id: c.id, params: c.params })),
  });
  const run = {
    stdout: String(res.stdout ?? ""),
    stderr: String(res.stderr ?? ""),
    truncated: Boolean(res.truncated),
    timedOut: Boolean(res.timedOut),
  };
  const all = (reason, message) => ch.cases.map((c) => failCase(c, reason, message));
  if (res.timedOut) return summarize(all("timeout", "Your code took too long to run."), run);
  const circuits = Array.isArray(res.circuits) ? res.circuits : [];
  if (!res.ok && circuits.length === 0) {
    const detail = res.error && res.error.message ? `${res.error.type}: ${res.error.message}` : "Your code failed to run.";
    return summarize(all("runtime_error", detail), run);
  }

  const cases = ch.cases.map((c) => {
    const out = circuits.find((x) => x && x.caseId === c.id);
    if (!out) return failCase(c, "no_circuit", "Your code did not return a circuit for this case.");
    if (out.error) return failCase(c, "build_error", `build() failed: ${out.error}`);
    if (typeof out.qasm !== "string" || !out.qasm.trim()) {
      return failCase(c, "no_circuit", "build() did not return a circuit.");
    }
    let imported;
    try {
      imported = fromQasm(out.qasm);
    } catch (err) {
      return importFailure(c, err);
    }
    const circuit = { cols: imported.circuit.cols, init: Array(imported.qubits).fill(0) };
    return caseResult(c, runCheck(ch, c.params, circuit));
  });
  return summarize(cases, run);
}

/**
 * @returns {Promise<Omit<import("../lib/types").SubmissionResult, "submissionId">>}
 */
async function gradeSubmission(challenge, submission, deps) {
  if (!submission || typeof submission !== "object") throw bad("Submission must be an object.");
  if (!challenge.kinds.includes(submission.kind)) throw bad(`Submission kind must be one of: ${challenge.kinds.join(", ")}.`);
  if (submission.kind === "circuit") return gradeCircuit(challenge, submission);
  return gradeCode(challenge, submission, deps);
}

module.exports = { publicChallenge, gradeSubmission };
