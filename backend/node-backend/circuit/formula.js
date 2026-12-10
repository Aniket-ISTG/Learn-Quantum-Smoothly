/**
 * Recursive-descent formula evaluator. No eval, no Function.
 * Grammar (plan "API / Formulas"):
 *   expr  = term (('+' | '-') term)*
 *   term  = unary (('*' | '/') unary | unary)*      juxtaposition multiplies
 *   unary = ('-' | '+') unary | power
 *   power = atom ('^' unary)?                       right-assoc
 *   atom  = number | pi | e | t | func '(' expr ')' | '√' atom | '(' expr ')'
 * t is fixed at 0.
 */
const { CircuitError, CODES } = require("./errors");
const { MAX_FORMULA_LENGTH } = require("./types");

const FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, exp: Math.exp, ln: Math.log, abs: Math.abs,
};
const CONSTS = { pi: Math.PI, e: Math.E, t: 0 };
// longest names first so "exp" wins over "e" and "asin" over "sin"
const NAMES = [...Object.keys(FUNCS), ...Object.keys(CONSTS)].sort((a, b) => b.length - a.length);
const NUMBER = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/;

function fail(msg) {
  return new CircuitError(CODES.INVALID_ARG, msg);
}

function tokenize(text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === " " || ch === "\t") { i++; continue; }
    const m = NUMBER.exec(text.slice(i));
    if (m) { tokens.push({ type: "num", value: Number(m[0]) }); i += m[0].length; continue; }
    if (ch === "π") { tokens.push({ type: "name", value: "pi" }); i++; continue; }
    if (ch === "√") { tokens.push({ type: "root" }); i++; continue; }
    const op = { "+": "+", "-": "-", "−": "-", "*": "*", "×": "*", "/": "/", "÷": "/", "^": "^", "(": "(", ")": ")" }[ch];
    if (op) { tokens.push({ type: "op", value: op }); i++; continue; }
    const name = NAMES.find((n) => text.startsWith(n, i));
    if (name) { tokens.push({ type: "name", value: name }); i += name.length; continue; }
    throw fail(`Unexpected character "${ch}" in formula.`);
  }
  return tokens;
}

function parse(tokens) {
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (v) => peek() && peek().type === "op" && peek().value === v;
  const startsAtom = () => {
    const tk = peek();
    return !!tk && (tk.type === "num" || tk.type === "name" || tk.type === "root" || (tk.type === "op" && tk.value === "("));
  };

  function expr() {
    let v = term();
    while (isOp("+") || isOp("-")) {
      const op = tokens[pos++].value;
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }
  function term() {
    let v = unary();
    for (;;) {
      if (isOp("*")) { pos++; v *= unary(); }
      else if (isOp("/")) { pos++; v /= unary(); }
      else if (startsAtom()) { v *= unary(); }
      else return v;
    }
  }
  function unary() {
    if (isOp("-")) { pos++; return -unary(); }
    if (isOp("+")) { pos++; return unary(); }
    return power();
  }
  function power() {
    const base = atom();
    if (isOp("^")) { pos++; return Math.pow(base, unary()); }
    return base;
  }
  function atom() {
    const tk = tokens[pos++];
    if (!tk) throw fail("Formula ended unexpectedly.");
    if (tk.type === "num") return tk.value;
    if (tk.type === "root") return Math.sqrt(atom());
    if (tk.type === "op" && tk.value === "(") {
      const v = expr();
      if (!isOp(")")) throw fail("Missing closing parenthesis.");
      pos++;
      return v;
    }
    if (tk.type === "name") {
      if (Object.hasOwn(FUNCS, tk.value)) {
        if (!isOp("(")) throw fail(`Function ${tk.value} needs parentheses.`);
        pos++;
        const v = expr();
        if (!isOp(")")) throw fail("Missing closing parenthesis.");
        pos++;
        return FUNCS[tk.value](v);
      }
      return CONSTS[tk.value];
    }
    throw fail("Unexpected token in formula.");
  }

  const value = expr();
  if (pos !== tokens.length) throw fail("Unexpected token in formula.");
  return value;
}

/**
 * @param {string | number} text
 * @returns {number}
 */
function evaluateFormula(text) {
  let value;
  if (typeof text === "number") {
    value = text;
  } else if (typeof text === "string") {
    if (text.length > MAX_FORMULA_LENGTH) throw fail(`Formula is longer than ${MAX_FORMULA_LENGTH} characters.`);
    const tokens = tokenize(text);
    if (tokens.length === 0) throw fail("Formula is empty.");
    value = parse(tokens);
  } else {
    throw fail("Formula must be a string or a number.");
  }
  if (!Number.isFinite(value)) throw fail("Formula is not a finite number.");
  return value;
}

module.exports = { evaluateFormula };
