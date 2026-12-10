/**
 * Debug help for failed code runs: LLM output coerced to safe values, with a rules fallback.
 */
const { object, text, list } = require("./helpers.js");
const prompts = require("./prompts.js");

const tutorRules = prompts.tutorRules || `You are Qubit Lab's Quantum Computing Tutor.
Explain mistakes instead of simply giving answers. Stay concise.`;

const MAX_CODE = 12 * 1024;
const MAX_STDERR = 4 * 1024;
const INSTALLED = "qiskit, qiskit-aer, pennylane, cirq, numpy";

/** Last "Name: message" line and last File ".../main.py", line N. */
function parseStderr(stderr) {
  const lines = String(stderr || "").split(/\r?\n/);
  let type = null;
  let message = "";
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^([A-Za-z_][\w.]*(?:Error|Exception|Exit|Interrupt|Warning)):?\s*(.*)$/.exec(lines[i]);
    if (m) { type = m[1].split(".").pop(); message = m[2]; break; }
  }
  let line = null;
  for (const l of lines) {
    const m = /File ".*main\.py", line (\d+)/.exec(l);
    if (m) line = Number(m[1]);
  }
  return { type, message, line };
}

function rulesHelp(input, parsed) {
  const run = input.run || {};
  const err = run.error && typeof run.error === "object" ? run.error : {};
  const type = parsed.type || (typeof err.type === "string" ? err.type : null);
  const line = parsed.line ?? (Number.isInteger(err.line) ? err.line : null);
  const base = { line, fixes: [], concepts: [], source: "rules" };

  if (run.timedOut) {
    return { ...base, line: null, summary: "The run timed out.",
      likelyCause: "A loop that never ends, or a shot count or circuit size that is too large.",
      fixes: [{ description: "Check loop exit conditions and lower the shots or the number of qubits.", code: null }],
      concepts: ["shots", "simulation cost grows as 2^n"] };
  }
  if (type === "ModuleNotFoundError") {
    return { ...base, summary: `A module is missing: ${parsed.message || "import failed"}.`,
      likelyCause: `Only ${INSTALLED} are installed in the runner.`,
      fixes: [{ description: `Use only ${INSTALLED}.`, code: null }], concepts: ["imports"] };
  }
  if (type === "SyntaxError" || type === "IndentationError") {
    const where = line ? `line ${line}` : "the reported line";
    return { ...base, summary: `Python could not parse your code: check ${where}.`,
      likelyCause: `${type}${parsed.message ? `: ${parsed.message}` : ""}. Look at ${where} and the line before it for a missing bracket, colon or wrong indentation.`,
      fixes: [{ description: `Fix the syntax at ${where}.`, code: null }], concepts: ["Python syntax"] };
  }
  if (type === "AttributeError" || type === "ImportError") {
    return { ...base, summary: "A Qiskit API you used may have changed.",
      likelyCause: "APIs change between Qiskit versions; execute() and Aer.get_backend are gone in recent releases.",
      fixes: [{ description: "Run circuits with AerSimulator().run(transpile(qc, sim)).", code: "from qiskit import transpile\nfrom qiskit_aer import AerSimulator\nsim = AerSimulator()\nresult = sim.run(transpile(qc, sim), shots=1024).result()" }],
      concepts: ["Qiskit versions", "AerSimulator"] };
  }
  return { ...base, summary: type ? `The run failed with ${type}.` : "The run failed.",
    likelyCause: parsed.message || "Read the last lines of the error output for the failing line.",
    fixes: [{ description: "Read the traceback from the bottom and fix the reported line.", code: null }],
    concepts: [] };
}

function parseDebug(value, parsed) {
  const data = object(value);
  if (!data) return null;
  const fixes = list(data.fixes).map(object).filter((f) => f && typeof f.description === "string").slice(0, 5)
    .map((f) => ({ description: text(f.description), code: typeof f.code === "string" ? f.code.slice(0, 4000) : null }));
  const summary = text(data.summary);
  const likelyCause = text(data.likelyCause);
  if (!summary && !likelyCause && !fixes.length) return null;
  return {
    summary: summary || likelyCause,
    likelyCause: likelyCause || summary,
    line: Number.isInteger(data.line) && data.line > 0 ? data.line : (parsed.line ?? null),
    fixes,
    concepts: list(data.concepts).filter((c) => typeof c === "string").slice(0, 8),
    source: "ai",
  };
}

/**
 * @param {{code: string, framework: string, run: object, note?: string}} input
 * @param {(system: string, prompt: string) => Promise<any>} [generateJson]
 */
async function debugHelp(input, generateJson) {
  const run = input.run || {};
  const stderr = String(run.stderr || "");
  const parsed = parseStderr(stderr);

  if (typeof generateJson === "function") {
    try {
      const system = `${tutorRules}

Help the learner debug a failed run. Explain the cause; do not just rewrite their program.
Only qiskit, qiskit-aer, pennylane, cirq and numpy are installed.
Return JSON: {"summary": string, "likelyCause": string, "line": number|null, "fixes": [{"description": string, "code": string|null}], "concepts": [string]}.`;
      const prompt = JSON.stringify({
        framework: input.framework,
        code: String(input.code || "").slice(0, MAX_CODE),
        stderr: stderr.slice(-MAX_STDERR),
        parsedError: parsed,
        timedOut: run.timedOut === true,
        exitCode: run.exitCode ?? null,
        note: typeof input.note === "string" ? input.note.slice(0, 1000) : "",
      });
      const out = parseDebug(await generateJson(system, prompt), parsed);
      if (out) return out;
    } catch (err) {
      console.error("debugHelp: AI failed, using rules:", err && err.message);
    }
  }
  return rulesHelp(input, parsed);
}

module.exports = { debugHelp, parseStderr };
