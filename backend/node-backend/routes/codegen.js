/**
 * POST /api/ai/generate-code. Shapes: .ccgu/contracts.md "AI code generation".
 * Always 200 once the request is valid; AI failure never becomes 500.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { LIMITS, FRAMEWORKS } = require("../lib/types");
const { generateCode } = require("../ai/codegen");

const invalid = (msg) => new HttpError(CODES.INVALID_REQUEST, msg);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function parseSource(source) {
  if (!isObject(source)) throw invalid('"source" must be an object.');
  if (source.kind !== "task" && source.kind !== "circuit") throw invalid('"source.kind" must be "task" or "circuit".');
  if (!FRAMEWORKS.includes(source.framework)) throw invalid(`"source.framework" must be one of ${FRAMEWORKS.join(", ")}.`);
  if (source.kind === "circuit") {
    if (!isObject(source.circuit)) throw invalid('"source.circuit" must be an object.');
    return { kind: "circuit", framework: source.framework, circuit: source.circuit };
  }
  const text = typeof source.text === "string" ? source.text.trim() : "";
  if (text.length < 1 || text.length > LIMITS.maxTaskChars) {
    throw invalid(`"source.text" must be 1 to ${LIMITS.maxTaskChars} characters.`);
  }
  return { kind: "task", framework: source.framework, text };
}

function parseCheck(check) {
  if (check === undefined || check === null) return undefined;
  if (!isObject(check) || check.kind !== "probabilities") throw invalid('"check.kind" must be "probabilities".');
  const { expected } = check;
  if (!Array.isArray(expected) || expected.some((x) => typeof x !== "number" || !Number.isFinite(x) || x < 0)) {
    throw invalid('"check.expected" must be an array of non-negative numbers.');
  }
  const n = Math.log2(expected.length);
  if (!Number.isInteger(n) || n < 1 || n > LIMITS.maxQubits) {
    throw invalid(`"check.expected" must have 2^n entries with n from 1 to ${LIMITS.maxQubits}.`);
  }
  if (Math.abs(expected.reduce((a, b) => a + b, 0) - 1) > 1e-6) throw invalid('"check.expected" must sum to 1.');
  let tol;
  if (check.tol !== undefined) {
    if (typeof check.tol !== "number" || !(check.tol > 0 && check.tol <= 0.5)) throw invalid('"check.tol" must be above 0 and at most 0.5.');
    tol = check.tol;
  }
  return { kind: "probabilities", expected, ...(tol !== undefined ? { tol } : {}) };
}

/** @type {Route[]} */
const routes = [
  {
    method: "POST",
    path: "/api/ai/generate-code",
    auth: "user",
    rate: LIMITS.rates.codegen,
    handler: async (ctx) => {
      const body = ctx.body;
      if (!isObject(body)) throw invalid("Body must be a JSON object.");
      const source = parseSource(body.source);
      const check = source.kind === "task" ? parseCheck(body.check) : undefined;
      if (source.kind === "task" && !ctx.deps.executor) {
        throw new HttpError(CODES.EXECUTOR_NOT_CONFIGURED, "The code executor is not configured.");
      }
      const out = await generateCode({ source, ...(check ? { check } : {}) }, ctx.deps);
      return { status: 200, body: out };
    },
  },
];

module.exports = { routes };
