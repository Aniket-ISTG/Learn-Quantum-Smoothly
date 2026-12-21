/**
 * OpenQASM 2 -> Quirk circuit. Semantics: .ccgu/plan/backend.md, "Circuit export and import".
 * Wire 0 is the least significant bit; qregs are concatenated in declaration order.
 * Errors: INVALID_QASM / UNSUPPORTED_QASM (HttpError, with line), engine errors as CircuitError.
 */
const { HttpError, CODES } = require("../lib/http");
const { CircuitError, CODES: CIRCUIT_CODES } = require("./errors");
const { evaluateFormula } = require("./formula");
const { parseRequest } = require("./parse");
const { MAX_QUBITS } = require("./types");

const invalid = (message, line) => new HttpError(CODES.INVALID_QASM, message, { line });
const unsupported = (message, line) => new HttpError(CODES.UNSUPPORTED_QASM, message, { line });

function tokenize(text) {
  const tokens = [];
  let line = 1;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\n") { line++; i++; continue; }
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      continue;
    }
    let m;
    const rest = text.slice(i, i + 400);
    if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest))) {
      tokens.push({ t: "id", v: m[0], line });
    } else if ((m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(rest))) {
      tokens.push({ t: "num", v: m[0], line });
    } else if ((m = /^"[^"\n]*"/.exec(rest))) {
      tokens.push({ t: "str", v: m[0].slice(1, -1), line });
    } else if (rest.startsWith("->")) {
      m = ["->"];
      tokens.push({ t: "p", v: "->", line });
    } else if ("; , ( ) [ ] + - * / ^ { } =".includes(ch) && ch !== " ") {
      m = [ch];
      tokens.push({ t: "p", v: ch, line });
    } else if (ch === "<" || ch === ">") {
      throw invalid(`Unexpected character "${ch}".`, line);
    } else {
      throw invalid(`Unexpected character "${ch}".`, line);
    }
    i += m[0].length;
  }
  return { tokens, lastLine: line };
}

function splitStatements(tokens, lastLine) {
  const out = [];
  let cur = [];
  for (const tk of tokens) {
    if (tk.v === ";" && tk.t === "p") { cur.line = tk.line; out.push(cur); cur = []; } else cur.push(tk);
  }
  if (cur.length) throw invalid('Missing ";" at end of statement.', cur[cur.length - 1].line || lastLine);
  return out;
}

// name -> {params, ctl, qubits, build(p, w) -> items}; an item is {cells: {wire: entry}, multi}
const PI = Math.PI;
const single = (id) => ({ params: 0, qubits: 1, build: (p, [a]) => [{ cells: { [a]: id }, multi: false }] });
const rot = (id) => ({ params: 1, qubits: 1, build: (p, [a]) => [{ cells: { [a]: { id, arg: p[0] } }, multi: false }] });
const phaseCell = (lam) => ({ id: "Z^ft", arg: lam / PI });
const one = (cell, a) => ({ cells: { [a]: cell }, multi: false });
const ctl = (cs, t, cell) => ({ cells: { ...Object.fromEntries(cs.map((c) => [c, "•"])), [t]: cell }, multi: true });
const u3 = (th, ph, la, a) => [
  one(phaseCell(la), a),
  one({ id: "Ryft", arg: th }, a),
  one(phaseCell(ph), a),
];
const cu3 = (th, ph, la, c, t) => [
  ctl([c], t, phaseCell(la)),
  ctl([c], t, { id: "Ryft", arg: th }),
  ctl([c], t, phaseCell(ph)),
];

const GATES = {
  id: { params: 0, qubits: 1, build: () => [] },
  u0: { params: 1, qubits: 1, build: () => [] },
  x: single("X"), y: single("Y"), z: single("Z"), h: single("H"),
  s: single("Z^½"), sdg: single("Z^-½"), t: single("Z^¼"), tdg: single("Z^-¼"),
  sx: single("X^½"), sxdg: single("X^-½"),
  rx: rot("Rxft"), ry: rot("Ryft"), rz: rot("Rzft"),
  u1: { params: 1, qubits: 1, build: (p, [a]) => [one(phaseCell(p[0]), a)] },
  p: { params: 1, qubits: 1, build: (p, [a]) => [one(phaseCell(p[0]), a)] },
  u3: { params: 3, qubits: 1, build: (p, [a]) => u3(p[0], p[1], p[2], a) },
  u: { params: 3, qubits: 1, build: (p, [a]) => u3(p[0], p[1], p[2], a) },
  u2: { params: 2, qubits: 1, build: (p, [a]) => u3(PI / 2, p[0], p[1], a) },
  cx: { params: 0, qubits: 2, build: (p, [c, t]) => [ctl([c], t, "X")] },
  cy: { params: 0, qubits: 2, build: (p, [c, t]) => [ctl([c], t, "Y")] },
  cz: { params: 0, qubits: 2, build: (p, [c, t]) => [ctl([c], t, "Z")] },
  ch: { params: 0, qubits: 2, build: (p, [c, t]) => [ctl([c], t, "H")] },
  ccx: { params: 0, qubits: 3, build: (p, [c1, c2, t]) => [ctl([c1, c2], t, "X")] },
  swap: { params: 0, qubits: 2, build: (p, [a, b]) => [{ cells: { [a]: "Swap", [b]: "Swap" }, multi: true }] },
  cswap: {
    params: 0, qubits: 3,
    build: (p, [c, a, b]) => [{ cells: { [c]: "•", [a]: "Swap", [b]: "Swap" }, multi: true }],
  },
  crx: { params: 1, qubits: 2, build: (p, [c, t]) => [ctl([c], t, { id: "Rxft", arg: p[0] })] },
  cry: { params: 1, qubits: 2, build: (p, [c, t]) => [ctl([c], t, { id: "Ryft", arg: p[0] })] },
  crz: { params: 1, qubits: 2, build: (p, [c, t]) => [ctl([c], t, { id: "Rzft", arg: p[0] })] },
  cu1: { params: 1, qubits: 2, build: (p, [c, t]) => [ctl([c], t, phaseCell(p[0]))] },
  cp: { params: 1, qubits: 2, build: (p, [c, t]) => [ctl([c], t, phaseCell(p[0]))] },
  cu3: { params: 3, qubits: 2, build: (p, [c, t]) => cu3(p[0], p[1], p[2], c, t) },
  cu: {
    params: 4, qubits: 2,
    build: (p, [c, t]) => [one(phaseCell(p[3]), c), ...cu3(p[0], p[1], p[2], c, t)],
  },
};
GATES.CX = GATES.cx;

const UNSUPPORTED_KEYWORDS = new Set(["gate", "opaque", "reset", "if"]);

function fromQasm(text) {
  if (typeof text !== "string") throw invalid("QASM must be a string.", 1);
  const { tokens, lastLine } = tokenize(text);
  const statements = splitStatements(tokens, lastLine);

  const head = statements[0];
  if (!head || !head.length || head[0].t !== "id" || head[0].v !== "OPENQASM") {
    throw invalid('Program must start with "OPENQASM 2.0;".', head ? (head.length ? head[0].line : head.line) : 1);
  }
  if (head.length !== 2 || head[1].t !== "num") throw invalid("Malformed OPENQASM header.", head[0].line);
  if (head[1].v !== "2.0" && head[1].v !== "2") throw unsupported(`OPENQASM ${head[1].v} is not supported; use 2.0.`, head[0].line);

  const qregs = new Map(); // name -> {offset, size}
  const cregs = new Map(); // name -> size
  let total = 0;
  const cols = []; // {cells, multi}
  const lastTouch = [];

  const place = (item) => {
    const wires = Object.keys(item.cells).map(Number);
    let c;
    if (item.multi) {
      c = cols.length;
      cols.push({ cells: {}, multi: true });
    } else {
      c = Math.max(-1, ...wires.map((w) => (lastTouch[w] === undefined ? -1 : lastTouch[w]))) + 1;
      while (c < cols.length && cols[c].multi) c++;
      if (c === cols.length) cols.push({ cells: {}, multi: false });
    }
    Object.assign(cols[c].cells, item.cells);
    for (const w of wires) lastTouch[w] = c;
  };

  const parseArg = (toks, pos, line) => {
    // returns {reg, index|null, next}
    const nameTok = toks[pos];
    if (!nameTok || nameTok.t !== "id") throw invalid("Expected a register name.", nameTok ? nameTok.line : line);
    let index = null;
    let next = pos + 1;
    if (toks[next] && toks[next].v === "[") {
      const n = toks[next + 1];
      if (!n || n.t !== "num" || !/^\d+$/.test(n.v) || !toks[next + 2] || toks[next + 2].v !== "]") {
        throw invalid("Malformed register index.", nameTok.line);
      }
      index = Number(n.v);
      next += 3;
    }
    return { name: nameTok.v, index, next, line: nameTok.line };
  };

  const parseArgs = (toks, pos, line) => {
    const args = [];
    for (;;) {
      const a = parseArg(toks, pos, line);
      args.push(a);
      pos = a.next;
      if (pos >= toks.length) break;
      if (toks[pos].v !== ",") throw invalid(`Unexpected "${toks[pos].v}".`, toks[pos].line);
      pos++;
    }
    return args;
  };

  const resolveWires = (a, regs, kind) => {
    const reg = regs.get(a.name);
    if (!reg) throw invalid(`Unknown ${kind} register "${a.name}".`, a.line);
    const size = kind === "quantum" ? reg.size : reg;
    const off = kind === "quantum" ? reg.offset : 0;
    if (a.index === null) return { whole: true, wires: Array.from({ length: size }, (_, k) => off + k) };
    if (a.index >= size) throw invalid(`Index ${a.index} is out of range for "${a.name}".`, a.line);
    return { whole: false, wires: [off + a.index] };
  };

  const declare = (st, map, isQ) => {
    const line = st[0].line;
    const [, nameTok, lb, n, rb] = st;
    if (st.length !== 5 || !nameTok || nameTok.t !== "id" || lb.v !== "[" || n.t !== "num" || !/^\d+$/.test(n.v) || rb.v !== "]") {
      throw invalid("Malformed register declaration.", line);
    }
    const size = Number(n.v);
    if (size < 1) throw invalid("Register size must be at least 1.", line);
    if (qregs.has(nameTok.v) || cregs.has(nameTok.v)) throw invalid(`Register "${nameTok.v}" is already declared.`, line);
    if (isQ) {
      if (total + size > MAX_QUBITS) {
        throw new CircuitError(CIRCUIT_CODES.TOO_MANY_QUBITS, `At most ${MAX_QUBITS} qubits are allowed.`);
      }
      map.set(nameTok.v, { offset: total, size });
      total += size;
    } else {
      if (size > MAX_QUBITS) throw invalid(`Classical register size must be at most ${MAX_QUBITS}.`, line);
      map.set(nameTok.v, size);
    }
  };

  for (const st of statements.slice(1)) {
    if (!st.length) continue;
    const first = st[0];
    const line = first.line;
    if (first.t !== "id") throw invalid(`Unexpected "${first.v}".`, line);
    const kw = first.v;

    if (UNSUPPORTED_KEYWORDS.has(kw)) throw unsupported(`"${kw}" is not supported.`, line);
    if (kw === "include") {
      if (st.length !== 2 || st[1].t !== "str") throw invalid("Malformed include.", line);
      if (st[1].v !== "qelib1.inc") throw unsupported(`Include "${st[1].v}" is not supported.`, line);
      continue;
    }
    if (kw === "qreg") { declare(st, qregs, true); continue; }
    if (kw === "creg") { declare(st, cregs, false); continue; }
    if (kw === "barrier") { if (st.length < 2) throw invalid("Malformed barrier.", line); continue; }

    if (kw === "measure") {
      const q = parseArg(st, 1, line);
      if (!st[q.next] || st[q.next].v !== "->") throw invalid('Expected "->" in measure.', line);
      const c = parseArg(st, q.next + 1, line);
      if (c.next !== st.length) throw invalid("Unexpected tokens after measure.", line);
      const qw = resolveWires(q, qregs, "quantum");
      const cw = resolveWires(c, cregs, "classical");
      if (qw.whole !== cw.whole || qw.wires.length !== cw.wires.length) {
        throw invalid("Measure operands must have matching sizes.", line);
      }
      for (const w of qw.wires) place({ cells: { [w]: "Measure" }, multi: false });
      continue;
    }

    const gate = Object.prototype.hasOwnProperty.call(GATES, kw) ? GATES[kw] : undefined;
    if (!gate) throw unsupported(`Gate "${kw}" is not supported.`, line);

    let pos = 1;
    const params = [];
    if (st[pos] && st[pos].v === "(") {
      let depth = 0;
      let cur = [];
      pos++;
      for (;; pos++) {
        const tk = st[pos];
        if (!tk) throw invalid('Missing ")".', line);
        if (tk.v === "(" && tk.t === "p") depth++;
        if (tk.v === ")" && tk.t === "p") {
          if (depth === 0) break;
          depth--;
        }
        if (tk.v === "," && tk.t === "p" && depth === 0) { params.push(cur); cur = []; continue; }
        cur.push(tk);
      }
      params.push(cur);
      pos++;
    }
    const values = params.map((toks) => {
      if (!toks.length) throw invalid("Empty parameter.", line);
      try {
        return evaluateFormula(toks.map((x) => x.v).join(""));
      } catch (err) {
        if (err instanceof CircuitError) throw invalid(`Bad parameter: ${err.message}`, line);
        throw err;
      }
    });
    if (values.length !== gate.params) {
      throw invalid(`Gate "${kw}" takes ${gate.params} parameter(s), got ${values.length}.`, line);
    }
    if (pos >= st.length) throw invalid(`Gate "${kw}" is missing its qubit arguments.`, line);
    const args = parseArgs(st, pos, line).map((a) => resolveWires(a, qregs, "quantum"));
    if (args.length !== gate.qubits) {
      throw invalid(`Gate "${kw}" takes ${gate.qubits} qubit(s), got ${args.length}.`, line);
    }
    if (gate.qubits === 1) {
      for (const w of args[0].wires) for (const item of gate.build(values, [w])) place(item);
      continue;
    }
    if (args.some((a) => a.whole)) {
      throw invalid("Whole-register arguments are only allowed for 1-qubit gates and measure.", line);
    }
    const wires = args.map((a) => a.wires[0]);
    if (new Set(wires).size !== wires.length) throw invalid("A gate cannot use the same qubit twice.", line);
    for (const item of gate.build(values, wires)) place(item);
  }

  const n = Math.max(total, 1);
  const outCols = cols.map(({ cells }) => {
    const col = Array.from({ length: n }, () => 1);
    for (const [w, e] of Object.entries(cells)) col[w] = e;
    while (col.length && col[col.length - 1] === 1) col.pop();
    return col;
  });
  const circuit = { cols: outCols };
  parseRequest({ circuit, qubits: n });
  return { circuit, qubits: n, warnings: [] };
}

module.exports = { fromQasm };
