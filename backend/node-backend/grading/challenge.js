/**
 * Challenge public view and submission grading. Plan: .ccgu/plan/backend.md "Grading".
 *
 * Circuit submissions on an oracle challenge: the grader finds the visible oracle block in the learner's
 * columns (exactly once, else `oracle_modified`), grades the visible case, then swaps in the block of each
 * `circuitVariants` entry and grades those as hidden cases.
 * Code submissions go to the executor in one request: public params, oracle ops, and `visible`/`qubits`
 * per case. The executor returns data only (QASM text or numbers); every verdict is computed here.
 * Hidden cases never show learner text, params or numbers: their message is fixed per reason (HIDDEN_MESSAGES).
 */
const { HttpError, CODES } = require("../lib/http");
const { CircuitError } = require("../circuit/errors");
const { fromQasm } = require("../circuit/qasm-import");
const { FRAMEWORKS, LIMITS } = require("../lib/types");
const { runCheck, findOracleBlock, substituteBlock } = require("./checks");
const { gradeValues } = require("./variational");

const bad = (message) => new HttpError(CODES.INVALID_REQUEST, message);
const visibleCase = (ch) => ch.cases.find((c) => c.visible);

/** Fixed text for a failed hidden case, per reason. No learner text, no params, no qubit counts. */
const HIDDEN_MESSAGES = Object.freeze({
  wrong_state: "A hidden test case failed: the final state is wrong.",
  wrong_unitary: "A hidden test case failed: the circuit does not implement the target operation.",
  wrong_distribution: "A hidden test case failed: the measurement distribution is wrong.",
  wrong_outcome: "A hidden test case failed: the outcome is wrong.",
  has_measurement: "A hidden test case failed: the circuit contains a measurement.",
  wrong_qubit_count: "A hidden test case failed: the circuit has the wrong number of qubits.",
  forbidden_gate: "A hidden test case failed: the circuit uses a gate that is not allowed.",
  too_many_gates: "A hidden test case failed: the circuit uses too many gates.",
  invalid_circuit: "A hidden test case failed: the circuit is not valid.",
  build_error: "A hidden test case failed: your code did not build a usable result.",
  no_circuit: "A hidden test case failed: your code did not return a result.",
  timeout: "A hidden test case failed: your code took too long.",
  runtime_error: "A hidden test case failed: your code stopped with an error.",
  unsupported_gate: "A hidden test case failed: the circuit uses an operation the grader cannot read.",
  oracle_modified: "A hidden test case failed: the oracle block in your circuit was changed.",
  wrong_value: "A hidden test case failed: the returned values are wrong.",
});
const HIDDEN_FALLBACK = "A hidden test case failed.";

function publicChallenge(ch) {
  const vis = visibleCase(ch);
  const byFramework = (ch.starter && ch.starter.codeByFramework) || {};
  return {
    id: ch.id,
    moduleId: ch.moduleId,
    title: ch.title,
    difficulty: ch.difficulty,
    qubits: ch.qubits(vis.params),
    checkType: ch.checkType,
    concepts: [...(ch.concepts || [])],
    frameworks: [...(ch.frameworks || FRAMEWORKS)],
    entry: ch.entry || "build",
    prompt: ch.prompt,
    kinds: [...ch.kinds],
    forbiddenGates: [...ch.forbiddenGates],
    maxGates: ch.maxGates,
    starter: {
      circuit: ch.starter.circuit ?? null,
      code: byFramework.qiskit ?? ch.starter.code ?? null,
      codeByFramework: { ...byFramework },
    },
    lockedColumns: lockedColumns(ch, vis),
    visibleParams: publicParams(ch, vis.params),
  };
}

/** Column range of the visible oracle block inside the starter circuit, or null. */
function lockedColumns(ch, vis) {
  if (!ch.oracle || !ch.starter.circuit) return null;
  const block = ch.oracle.columns(vis.params);
  const found = findOracleBlock(ch.starter.circuit.cols, block);
  return found.count === 1 ? { from: found.index, to: found.index + block.length } : null;
}

/** A case result. A failed hidden case always carries the fixed message for its reason. */
function caseResult(c, r) {
  const message = !c.visible && !r.passed ? HIDDEN_MESSAGES[r.reason] || HIDDEN_FALLBACK : r.message;
  return { id: c.id, visible: c.visible, passed: r.passed, reason: r.reason, message };
}
const failCase = (c, reason, message) => caseResult(c, { passed: false, reason, message });

function summarize(cases, run, extra = {}) {
  const passedCount = cases.filter((c) => c.passed).length;
  return { passed: passedCount === cases.length, score: cases.length ? passedCount / cases.length : 0, cases, run, ...extra };
}

// ---------- circuit submissions ----------

function gradeCircuit(ch, submission) {
  const vis = visibleCase(ch);
  const circuit = submission.circuit;
  if (!circuit || typeof circuit !== "object" || !Array.isArray(circuit.cols)) {
    throw bad('"circuit" must be an object with a "cols" array.');
  }
  if (!ch.oracle || !Array.isArray(ch.circuitVariants) || ch.circuitVariants.length === 0) {
    return summarize([caseResult(vis, runCheck(ch, vis.params, circuit))], null);
  }

  const variants = ch.circuitVariants.map((v) => ({ id: v.id, visible: false, params: v.params }));
  const block = ch.oracle.columns(vis.params);
  const found = findOracleBlock(circuit.cols, block);
  if (found.count !== 1) {
    const message = "The oracle block from the starter circuit must stay in your circuit, unchanged, exactly once.";
    return summarize([vis, ...variants].map((c) => failCase(c, "oracle_modified", message)), null);
  }
  const cases = [caseResult(vis, runCheck(ch, vis.params, circuit))];
  for (const v of variants) {
    const cols = substituteBlock(circuit.cols, found.index, block.length, ch.oracle.columns(v.params));
    cases.push(caseResult(v, runCheck(ch, v.params, { ...circuit, cols })));
  }
  return summarize(cases, null);
}

// ---------- code submissions ----------

function importFailure(c, err) {
  if (err instanceof HttpError && err.code === CODES.UNSUPPORTED_QASM) {
    return failCase(c, "unsupported_gate", `Your circuit uses an operation the grader cannot read: ${err.message}`);
  }
  if (err instanceof HttpError) return failCase(c, "build_error", `The circuit your code built could not be read: ${err.message}`);
  if (err instanceof CircuitError) return failCase(c, "invalid_circuit", err.message);
  throw err;
}

/** The params the learner's function receives: everything, or only the oracle's public keys. */
function publicParams(ch, params) {
  if (!ch.oracle) return params;
  const out = {};
  for (const k of ch.oracle.publicParams || []) if (k in params) out[k] = params[k];
  return out;
}

function executorCases(ch) {
  return ch.cases.map((c) => {
    const spec = { id: c.id, params: publicParams(ch, c.params), visible: c.visible, qubits: ch.qubits(c.params) };
    if (ch.oracle) spec.oracle = ch.oracle.ops(c.params);
    return spec;
  });
}

/** Versions as reported by the executor: a flat object of strings, nothing else. */
function cleanVersions(v) {
  const out = {};
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const [k, x] of Object.entries(v)) if (typeof x === "string") out[String(k).slice(0, 40)] = x.slice(0, 40);
  }
  return out;
}

const hasResult = (o) =>
  !!o && ((typeof o.qasm === "string" && o.qasm.trim() !== "") || (Array.isArray(o.values) && o.values.length > 0));

function gradeOutput(ch, c, out) {
  if (!out) return failCase(c, "no_circuit", "Your code did not return a result for this case.");
  if (out.timedOut === true || out.error === "timeout") return failCase(c, "timeout", "Your code took too long to run.");
  if (out.error) return failCase(c, "build_error", `${ch.function || "build"}() failed: ${out.error}`);

  if (ch.entry === "values") {
    if (!Array.isArray(out.values)) return failCase(c, "no_circuit", `${ch.function}() did not return numbers.`);
    return caseResult(c, gradeValues(ch.checkType, c.params, ch.check(c.params) || {}, out.values));
  }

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
}

async function gradeCode(ch, submission, deps) {
  if (typeof submission.code !== "string" || !submission.code.trim()) throw bad('"code" must be a non-empty string.');
  const allowed = ch.frameworks || FRAMEWORKS;
  if (!allowed.includes(submission.framework)) throw bad(`"framework" must be one of: ${allowed.join(", ")}.`);
  if (Buffer.byteLength(submission.code, "utf8") > LIMITS.maxCodeBytes) {
    throw bad(`"code" must be at most ${LIMITS.maxCodeBytes} bytes.`);
  }
  if (!deps || !deps.executor) throw new HttpError(CODES.EXECUTOR_NOT_CONFIGURED, "Code execution is not configured.");

  const res = await deps.executor.runCode({
    code: submission.code,
    framework: submission.framework,
    mode: "challenge",
    entry: ch.entry || "build",
    function: ch.function || "build",
    cases: executorCases(ch),
  });
  const run = {
    stdout: String(res.stdout ?? ""),
    stderr: String(res.stderr ?? ""),
    truncated: Boolean(res.truncated),
    timedOut: Boolean(res.timedOut),
  };
  const versions = cleanVersions(res.versions);
  const circuits = Array.isArray(res.circuits) ? res.circuits : [];
  const all = (reason, message) => ch.cases.map((c) => failCase(c, reason, message));

  if (!circuits.some(hasResult)) {
    if (res.timedOut) return summarize(all("timeout", "Your code took too long to run."), run, { versions });
    if (!res.ok) {
      const detail = res.error && res.error.message ? `${res.error.type}: ${res.error.message}` : "Your code failed to run.";
      return summarize(all("runtime_error", detail), run, { versions });
    }
  }

  const cases = ch.cases.map((c) => {
    const out = circuits.find((x) => x && x.caseId === c.id);
    if (c.visible && res.timedOut && !hasResult(out)) return failCase(c, "timeout", "Your code took too long to run.");
    return gradeOutput(ch, c, out);
  });
  return summarize(cases, run, { versions });
}

/**
 * @returns {Promise<Omit<import("../lib/types").SubmissionResult, "submissionId"> & {versions?: Record<string, string>}>}
 *   `versions` (code submissions) is the executor's real package versions; the route stores it and does not return it.
 */
async function gradeSubmission(challenge, submission, deps) {
  if (!submission || typeof submission !== "object") throw bad("Submission must be an object.");
  if (!challenge.kinds.includes(submission.kind)) throw bad(`Submission kind must be one of: ${challenge.kinds.join(", ")}.`);
  if (submission.kind === "circuit") return gradeCircuit(challenge, submission);
  return gradeCode(challenge, submission, deps);
}

module.exports = { publicChallenge, gradeSubmission, HIDDEN_MESSAGES };
