const test = require("node:test");
const assert = require("node:assert/strict");
const { MODULE_IDS, MODULES, FRAMEWORKS, ENTRIES, CHECK_TYPES: TYPE_CHECK_TYPES } = require("../lib/types");
const { simulateCircuit } = require("../circuit");
const { isConceptId, conceptById } = require("./../content/concepts");
const { runCheck } = require("../grading/checks");
const { maxCut, qaoaReference, groundEnergy, minimizeAnsatz, gradeValues } = require("../grading/variational");
const { QUIZZES } = require("../content/quizzes");
const { CHALLENGES } = require("../content/challenges");

const KET_CHARS = /[⟨⟩〈〉〈〉]/; // raw Unicode bra/ket brackets
const QUESTION_TYPES = ["single", "multi", "numeric"];
const CHECK_TYPES = TYPE_CHECK_TYPES;
const DIFFICULTIES = ["intro", "core", "stretch"];
const CHALLENGE_IDS = [
  "prepare-minus", "z-from-hx", "uniform-3", "bell-phi-plus", "quarter-one",
  "dj-mask", "bv-secret", "grover-2q", "qft-3", "qpe-t", "qaoa-maxcut", "vqe-two-qubit",
];
const PARAM_CHALLENGES = ["dj-mask", "bv-secret", "grover-2q", "qpe-t", "qaoa-maxcut", "vqe-two-qubit"];
const ORACLE_CHALLENGES = ["dj-mask", "bv-secret", "grover-2q", "qpe-t"];
const VALUES_CHALLENGES = ["qaoa-maxcut", "vqe-two-qubit"];
const ALL_FRAMEWORKS = ["qiskit", "cirq", "pennylane"];
const byId = (id) => CHALLENGES.find((c) => c.id === id);
const buildOnly = () => CHALLENGES.filter((c) => c.entry === "build");

const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;
const noKets = (text, where) => assert.ok(!KET_CHARS.test(text), `raw Unicode ket in ${where}`);

// ---------- quizzes ----------

test("QUIZZES: one quiz per module, in module order, ids unique", () => {
  assert.ok(Array.isArray(QUIZZES));
  assert.equal(QUIZZES.length, 12);
  assert.deepEqual(QUIZZES.map((q) => q.id), [...MODULE_IDS]);
  assert.equal(new Set(QUIZZES.map((q) => q.id)).size, QUIZZES.length);
  for (const quiz of QUIZZES) {
    assert.equal(quiz.moduleId, quiz.id);
    assert.ok(MODULE_IDS.includes(quiz.moduleId), `bad moduleId ${quiz.moduleId}`);
    assert.equal(quiz.title, MODULES.find((m) => m.id === quiz.moduleId).title);
  }
});

test("QUIZZES: five questions q1..q5 mixing single, multi and numeric", () => {
  for (const quiz of QUIZZES) {
    assert.deepEqual(quiz.questions.map((q) => q.id), ["q1", "q2", "q3", "q4", "q5"], quiz.id);
    const types = new Set(quiz.questions.map((q) => q.type));
    for (const t of QUESTION_TYPES) assert.ok(types.has(t), `${quiz.id} has no ${t} question`);
  }
});

test("QUIZZES: every question has a prompt, an explanation and a well-formed answer key", () => {
  for (const quiz of QUIZZES) {
    for (const q of quiz.questions) {
      const where = `${quiz.id}/${q.id}`;
      assert.ok(QUESTION_TYPES.includes(q.type), `${where} type`);
      assert.ok(isNonEmptyString(q.prompt), `${where} prompt`);
      assert.ok(isNonEmptyString(q.explanation), `${where} explanation`);
      noKets(q.prompt, `${where} prompt`);
      noKets(q.explanation, `${where} explanation`);
      if (q.type === "numeric") {
        assert.equal(q.choices, null, `${where} numeric has choices`);
        assert.ok(typeof q.answer === "number" && Number.isFinite(q.answer), `${where} numeric answer`);
        assert.ok(typeof q.tolerance === "number" && q.tolerance > 0, `${where} tolerance`);
        continue;
      }
      assert.ok(Array.isArray(q.choices) && q.choices.length >= 3 && q.choices.length <= 5, `${where} choice count`);
      const ids = q.choices.map((c) => c.id);
      assert.equal(new Set(ids).size, ids.length, `${where} duplicate choice ids`);
      for (const c of q.choices) {
        assert.ok(isNonEmptyString(c.id) && isNonEmptyString(c.text), `${where} choice shape`);
        noKets(c.text, `${where} choice ${c.id}`);
      }
      if (q.type === "single") {
        assert.equal(typeof q.answer, "string", `${where} single answer type`);
        assert.ok(ids.includes(q.answer), `${where} single answer is not a choice id`);
      } else {
        assert.ok(Array.isArray(q.answer) && q.answer.length >= 1, `${where} multi answer`);
        assert.equal(new Set(q.answer).size, q.answer.length, `${where} multi answer duplicates`);
        assert.ok(q.answer.every((a) => ids.includes(a)), `${where} multi answer not a subset of choices`);
        assert.ok(q.answer.length < ids.length, `${where} multi answer selects every choice`);
      }
    }
  }
});

test("QUIZZES: the answer key is not trivially positional", () => {
  const singles = QUIZZES.flatMap((qz) => qz.questions).filter((q) => q.type === "single");
  const counts = {};
  for (const q of singles) counts[q.answer] = (counts[q.answer] || 0) + 1;
  assert.ok(Object.keys(counts).length >= 3, `single answers use only ${Object.keys(counts)}`);
  for (const [id, n] of Object.entries(counts)) {
    assert.ok(n <= Math.ceil(singles.length * 0.45), `answer ${id} is correct ${n}/${singles.length} times`);
  }
});

// ---------- challenges ----------

test("CHALLENGES: the twelve challenges from the plan, ids unique, moduleIds valid", () => {
  assert.ok(Array.isArray(CHALLENGES));
  assert.equal(CHALLENGES.length, 12);
  assert.deepEqual(CHALLENGES.map((c) => c.id).sort(), [...CHALLENGE_IDS].sort());
  assert.equal(new Set(CHALLENGES.map((c) => c.id)).size, CHALLENGES.length);
  for (const ch of CHALLENGES) {
    assert.ok(MODULE_IDS.includes(ch.moduleId), `${ch.id} moduleId`);
  }
  const byId = Object.fromEntries(CHALLENGES.map((c) => [c.id, c]));
  const expectModule = {
    "prepare-minus": "qubits", "z-from-hx": "gates", "uniform-3": "superposition",
    "bell-phi-plus": "entanglement", "quarter-one": "measurement", "dj-mask": "deutsch-jozsa",
    "bv-secret": "bernstein-vazirani", "grover-2q": "grover", "qft-3": "qft", "qpe-t": "qpe",
    "qaoa-maxcut": "qaoa", "vqe-two-qubit": "vqe",
  };
  for (const [id, mod] of Object.entries(expectModule)) assert.equal(byId[id].moduleId, mod, id);
  const expectCheck = {
    "prepare-minus": "state", "z-from-hx": "unitary", "uniform-3": "state", "bell-phi-plus": "state",
    "quarter-one": "distribution", "dj-mask": "outcome", "bv-secret": "outcome", "grover-2q": "outcome",
    "qft-3": "unitary", "qpe-t": "outcome", "qaoa-maxcut": "expected_cut", "vqe-two-qubit": "energy",
  };
  for (const [id, type] of Object.entries(expectCheck)) assert.equal(byId[id].checkType, type, id);
});

test("CHALLENGES: every challenge has the declared fields", () => {
  for (const ch of CHALLENGES) {
    const where = ch.id;
    assert.ok(isNonEmptyString(ch.title), `${where} title`);
    assert.ok(DIFFICULTIES.includes(ch.difficulty), `${where} difficulty`);
    assert.ok(isNonEmptyString(ch.prompt), `${where} prompt`);
    noKets(ch.prompt, `${where} prompt`);
    assert.ok(Array.isArray(ch.kinds) && ch.kinds.length >= 1, `${where} kinds`);
    assert.ok(ch.kinds.every((k) => k === "circuit" || k === "code"), `${where} kinds values`);
    assert.ok(CHECK_TYPES.includes(ch.checkType), `${where} checkType`);
    assert.equal(typeof ch.qubits, "function", `${where} qubits(params)`);
    assert.equal(typeof ch.check, "function", `${where} check(params)`);
    assert.equal(typeof ch.solution, "function", `${where} solution(params)`);
    assert.ok(Array.isArray(ch.forbiddenGates) && ch.forbiddenGates.every(isNonEmptyString), `${where} forbiddenGates`);
    assert.ok(ch.maxGates === null || (Number.isInteger(ch.maxGates) && ch.maxGates > 0), `${where} maxGates`);
    assert.ok(ch.starter && typeof ch.starter === "object", `${where} starter`);
    assert.ok(ch.starter.circuit === null || Array.isArray(ch.starter.circuit.cols), `${where} starter.circuit`);
    assert.ok(ch.starter.code === null || typeof ch.starter.code === "string", `${where} starter.code`);
    if (ch.kinds.includes("code")) {
      assert.match(ch.starter.code, new RegExp(`def ${ch.function}\\(`), `${where} starter code defines ${ch.function}`);
      if (ch.entry === "build") assert.match(ch.starter.code, /QuantumCircuit/, `${where} starter code builds a QuantumCircuit`);
    }
    if (ch.kinds.includes("circuit")) assert.ok(ch.starter.circuit, `${where} needs a circuit starter`);
    assert.equal(typeof ch.expected, ch.checkType === "outcome" ? "function" : "undefined", `${where} expected`);
  }
});

test("CHALLENGES: cases have id and params, exactly one visible; param challenges add 2 to 3 hidden", () => {
  for (const ch of CHALLENGES) {
    assert.ok(Array.isArray(ch.cases) && ch.cases.length >= 1 && ch.cases.length <= 10, `${ch.id} cases`);
    const ids = ch.cases.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length, `${ch.id} duplicate case ids`);
    for (const c of ch.cases) {
      assert.ok(isNonEmptyString(c.id), `${ch.id} case id`);
      assert.ok(c.params && typeof c.params === "object" && !Array.isArray(c.params), `${ch.id}/${c.id} params`);
      assert.equal(typeof c.visible, "boolean", `${ch.id}/${c.id} visible flag`);
    }
    assert.equal(ch.cases.filter((c) => c.visible).length, 1, `${ch.id} must have exactly one visible case`);
    const hidden = ch.cases.filter((c) => !c.visible).length;
    if (PARAM_CHALLENGES.includes(ch.id)) assert.ok(hidden >= 2 && hidden <= 3, `${ch.id} hidden cases: ${hidden}`);
    else assert.equal(hidden, 0, `${ch.id} has hidden cases but no params`);
  }
});

test("CHALLENGES: starters and prompts do not leak hidden-case params or the solution", () => {
  for (const ch of CHALLENGES) {
    for (const c of ch.cases.filter((x) => !x.visible)) {
      for (const [k, v] of Object.entries(c.params)) {
        if (typeof v === "string" && v.length >= 3) {
          assert.ok(!ch.prompt.includes(v) || ch.cases.find((x) => x.visible).params[k] === v, `${ch.id} prompt leaks ${k}=${v}`);
          for (const [fw, code] of Object.entries(ch.starter.codeByFramework)) {
            assert.ok(!code.includes(`"${v}"`), `${ch.id} ${fw} starter leaks ${k}`);
          }
        }
      }
    }
  }
});

test("CHALLENGES: concepts, frameworks, entry and function are declared on every challenge", () => {
  for (const ch of CHALLENGES) {
    assert.ok(Array.isArray(ch.concepts) && ch.concepts.length >= 1 && ch.concepts.length <= 3, `${ch.id} concepts`);
    assert.equal(new Set(ch.concepts).size, ch.concepts.length, `${ch.id} duplicate concepts`);
    for (const id of ch.concepts) assert.ok(isConceptId(id), `${ch.id} unknown concept ${id}`);
    assert.ok(ch.concepts.some((id) => conceptById(id).moduleId === ch.moduleId), `${ch.id} has no concept from its own module`);
    assert.deepEqual([...ch.frameworks].sort(), [...ALL_FRAMEWORKS].sort(), `${ch.id} frameworks`);
    assert.ok(ch.frameworks.every((f) => FRAMEWORKS.includes(f)), `${ch.id} framework ids`);
    assert.ok(ENTRIES.includes(ch.entry), `${ch.id} entry`);
    assert.match(ch.function, /^[A-Za-z_][A-Za-z0-9_]{0,31}$/, `${ch.id} function`);
    assert.equal(ch.function, ch.entry === "build" ? "build" : ch.function);
  }
});

test("CHALLENGES: a starter exists for every framework and declares the entry function", () => {
  const marker = { qiskit: /QuantumCircuit/, cirq: /import cirq/, pennylane: /import pennylane as qml/ };
  for (const ch of CHALLENGES) {
    const by = ch.starter.codeByFramework;
    assert.deepEqual(Object.keys(by).sort(), [...ch.frameworks].sort(), `${ch.id} codeByFramework keys`);
    assert.equal(ch.starter.code, by.qiskit, `${ch.id} starter.code is the Qiskit text`);
    for (const fw of ch.frameworks) {
      assert.ok(isNonEmptyString(by[fw]), `${ch.id}/${fw} starter`);
      assert.match(by[fw], new RegExp(`def ${ch.function}\\(`), `${ch.id}/${fw} defines ${ch.function}`);
      if (ch.entry === "build") assert.match(by[fw], marker[fw], `${ch.id}/${fw} starter imports its framework`);
    }
  }
});

function declaredQubits(ch, params) {
  const n = ch.qubits(params);
  assert.ok(Number.isInteger(n) && n >= 1 && n <= 10, `${ch.id} qubits(${JSON.stringify(params)}) = ${n}`);
  return n;
}

function sim(circuit, qubits) {
  const r = simulateCircuit({ circuit, qubits });
  assert.equal(r.status, 200, `simulate failed: ${JSON.stringify(r.body)}`);
  return r.body;
}

test("CHALLENGES: every solution(params) simulates with the declared qubit count", () => {
  for (const ch of buildOnly()) {
    for (const c of ch.cases) {
      const n = declaredQubits(ch, c.params);
      const circuit = ch.solution(c.params);
      assert.ok(Array.isArray(circuit.cols), `${ch.id}/${c.id} solution cols`);
      const body = sim(circuit, n);
      assert.equal(body.qubits, n, `${ch.id}/${c.id} simulated qubit count`);
      assert.deepEqual(body.measuredWires, [], `${ch.id}/${c.id} solution measures`);
    }
  }
});

test("CHALLENGES: solutions are fresh objects (no shared mutable state)", () => {
  for (const ch of buildOnly()) {
    const params = ch.cases[0].params;
    const a = ch.solution(params);
    a.cols.push(["H"]);
    assert.notDeepEqual(ch.solution(params), a, ch.id);
  }
});

function entryId(e) {
  return typeof e === "string" ? e : e && typeof e === "object" ? e.id : null;
}
function forbiddenHit(id, forbidden) {
  return forbidden.some((f) => (f.endsWith("*") ? id.startsWith(f.slice(0, -1)) : id === f));
}

test("CHALLENGES: solutions respect forbiddenGates and maxGates", () => {
  const NOT_COUNTED = new Set(["•", "◦", "Measure", "Bloch", "Chance", "Density", "…"]);
  for (const ch of buildOnly()) {
    for (const c of ch.cases) {
      let gates = 0;
      for (const col of ch.solution(c.params).cols) {
        for (const entry of col) {
          const id = entryId(entry);
          if (id === null) continue;
          assert.ok(!forbiddenHit(id, ch.forbiddenGates), `${ch.id}/${c.id} solution uses forbidden ${id}`);
          if (!NOT_COUNTED.has(id) && !/^(Chance|Amps|Density)\d+$/.test(id)) gates++;
        }
      }
      if (ch.maxGates !== null) assert.ok(gates <= ch.maxGates, `${ch.id}/${c.id} solution uses ${gates} > ${ch.maxGates} gates`);
    }
  }
});

test("CHALLENGES: check(params) returns a config object", () => {
  for (const ch of CHALLENGES) {
    for (const c of ch.cases) {
      const cfg = ch.check(c.params);
      assert.ok(cfg && typeof cfg === "object" && !Array.isArray(cfg), `${ch.id} check config`);
      const n = declaredQubits(ch, c.params);
      if (cfg.wires !== undefined) {
        assert.ok(Array.isArray(cfg.wires) && cfg.wires.length >= 1, `${ch.id} wires`);
        assert.ok(cfg.wires.every((w) => Number.isInteger(w) && w >= 0 && w < n), `${ch.id} wires in range`);
        assert.equal(new Set(cfg.wires).size, cfg.wires.length, `${ch.id} wires unique`);
      }
      for (const key of ["tol", "minProbability"]) {
        if (cfg[key] !== undefined) assert.ok(typeof cfg[key] === "number" && cfg[key] > 0 && cfg[key] < 1, `${ch.id} ${key}`);
      }
      if (ch.checkType === "outcome") assert.ok(cfg.wires, `${ch.id} outcome check needs wires`);
      if (cfg.reference !== undefined) {
        assert.equal(typeof cfg.reference, "function", `${ch.id} reference`);
        sim(cfg.reference(c.params), n);
      }
    }
  }
});

// ---------- semantic self-tests: the reference really does what the prompt says ----------

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

function marginalProb(body, wires, bits) {
  // bits: highest listed wire leftmost, matching expected(params)
  const n = body.qubits;
  let total = 0;
  body.probabilities.forEach((p, idx) => {
    let ok = true;
    wires.forEach((w, j) => {
      const want = bits[bits.length - 1 - j]; // wires[0] is rightmost char
      if (String((idx >> w) & 1) !== want) ok = false;
    });
    if (ok) total += p;
  });
  assert.ok(n >= wires.length);
  return total;
}

test("outcome challenges: expected(params) is a bit string and the solution produces it with p >= 0.99", () => {
  for (const ch of CHALLENGES.filter((c) => c.checkType === "outcome")) {
    for (const c of ch.cases) {
      const n = declaredQubits(ch, c.params);
      const { wires, minProbability } = ch.check(c.params);
      const bits = ch.expected(c.params);
      assert.match(bits, /^[01]+$/, `${ch.id}/${c.id} expected bits`);
      assert.equal(bits.length, wires.length, `${ch.id}/${c.id} expected length vs wires`);
      const p = marginalProb(sim(ch.solution(c.params), n), wires, bits);
      assert.ok(p >= (minProbability ?? 0.99), `${ch.id}/${c.id} P(${bits}) = ${p}`);
    }
  }
});

test("outcome challenges: a wrong outcome is not accepted by the same reference (expected is specific)", () => {
  for (const ch of CHALLENGES.filter((c) => c.checkType === "outcome")) {
    for (const c of ch.cases) {
      const n = declaredQubits(ch, c.params);
      const { wires } = ch.check(c.params);
      const bits = ch.expected(c.params);
      const flipped = bits.slice(0, -1) + (bits.endsWith("0") ? "1" : "0");
      const p = marginalProb(sim(ch.solution(c.params), n), wires, flipped);
      assert.ok(p < 0.01, `${ch.id}/${c.id} wrong outcome has P=${p}`);
    }
  }
});

test("the empty circuit does not satisfy any outcome challenge by accident", () => {
  for (const ch of CHALLENGES.filter((c) => c.checkType === "outcome")) {
    for (const c of ch.cases) {
      const n = declaredQubits(ch, c.params);
      const { wires, minProbability } = ch.check(c.params);
      const bits = ch.expected(c.params);
      const p = marginalProb(sim({ cols: [], init: Array(n).fill(0) }, n), wires, bits);
      if (/^0+$/.test(bits)) continue; // all-zero answers (dj-mask with mask 0) are the empty circuit's output by design
      assert.ok(p < (minProbability ?? 0.99), `${ch.id}/${c.id} empty circuit passes`);
    }
  }
});

function amps(circuit, n) {
  return sim(circuit, n).amplitudes; // [re, im] per basis index
}
function fidelity(a, b) {
  let re = 0, im = 0;
  for (let i = 0; i < a.length; i++) {
    // conj(a) * b
    re += a[i][0] * b[i][0] + a[i][1] * b[i][1];
    im += a[i][0] * b[i][1] - a[i][1] * b[i][0];
  }
  return re * re + im * im;
}

test("prepare-minus: solution is the |-> state", () => {
  const ch = CHALLENGES.find((c) => c.id === "prepare-minus");
  const s = Math.SQRT1_2;
  const f = fidelity([[s, 0], [-s, 0]], amps(ch.solution({}), 1));
  assert.ok(f >= 1 - 1e-9, `fidelity ${f}`);
});

test("uniform-3: solution is the uniform superposition over 8 states", () => {
  const ch = CHALLENGES.find((c) => c.id === "uniform-3");
  const u = Array.from({ length: 8 }, () => [Math.sqrt(1 / 8), 0]);
  assert.ok(fidelity(u, amps(ch.solution({}), 3)) >= 1 - 1e-9);
});

test("bell-phi-plus: solution is (|00> + |11>)/sqrt2", () => {
  const ch = CHALLENGES.find((c) => c.id === "bell-phi-plus");
  const s = Math.SQRT1_2;
  const f = fidelity([[s, 0], [0, 0], [0, 0], [s, 0]], amps(ch.solution({}), 2));
  assert.ok(f >= 1 - 1e-9, `fidelity ${f}`);
});

test("quarter-one: P(1) = 0.25 on wire 0", () => {
  const ch = CHALLENGES.find((c) => c.id === "quarter-one");
  const body = sim(ch.solution({}), 1);
  assert.ok(close(body.probabilities[1], 0.25, 1e-9), `P(1) = ${body.probabilities[1]}`);
});

// unitary of a measurement-free circuit on n qubits: columns by init basis state
function unitaryOf(circuit, n) {
  const dim = 1 << n;
  const cols = [];
  for (let k = 0; k < dim; k++) {
    const init = Array.from({ length: n }, (_, w) => (k >> w) & 1);
    cols.push(sim({ ...circuit, init }, n).amplitudes);
  }
  return cols; // cols[k][row] = [re, im]
}
function maxDiffUpToPhase(ref, sub) {
  let sr = 0, si = 0; // sum conj(ref) * sub
  for (let k = 0; k < ref.length; k++) {
    for (let r = 0; r < ref[k].length; r++) {
      sr += ref[k][r][0] * sub[k][r][0] + ref[k][r][1] * sub[k][r][1];
      si += ref[k][r][0] * sub[k][r][1] - ref[k][r][1] * sub[k][r][0];
    }
  }
  const phi = Math.atan2(si, sr);
  const c = Math.cos(phi), s = Math.sin(phi);
  let worst = 0;
  for (let k = 0; k < ref.length; k++) {
    for (let r = 0; r < ref[k].length; r++) {
      const [rr, ri] = ref[k][r];
      const er = c * rr - s * ri, ei = s * rr + c * ri;
      worst = Math.max(worst, Math.hypot(sub[k][r][0] - er, sub[k][r][1] - ei));
    }
  }
  return worst;
}

test("z-from-hx: solution equals Z up to global phase and uses only H and X", () => {
  const ch = CHALLENGES.find((c) => c.id === "z-from-hx");
  const sol = ch.solution({});
  for (const col of sol.cols) for (const e of col) {
    const id = entryId(e);
    assert.ok(id === null || id === 1 || id === "H" || id === "X", `solution uses ${id}`);
  }
  const d = maxDiffUpToPhase(unitaryOf({ cols: [["Z"]] }, 1), unitaryOf(sol, 1));
  assert.ok(d <= 1e-9, `distance to Z = ${d}`);
  // the forbidden list must block every other single-qubit gate id the engine knows
  const others = ["Z", "Y", "Z^½", "Z^-½", "Z^¼", "Z^-¼", "X^½", "X^-½", "Y^½", "Y^-½", "Rxft", "Ryft", "Rzft", "X^ft", "Y^ft", "Z^ft", "Swap", "QFT2", "QFT†2", "inc2", "dec2", "+=A2", "-=A2"];
  for (const id of others) assert.ok(forbiddenHit(id, ch.forbiddenGates), `${id} is not forbidden`);
  assert.ok(!forbiddenHit("H", ch.forbiddenGates) && !forbiddenHit("X", ch.forbiddenGates));
});

test("qft-3: the check reference is the QFT3 gate, forbidden list blocks it, solution matches it", () => {
  const ch = CHALLENGES.find((c) => c.id === "qft-3");
  assert.ok(forbiddenHit("QFT3", ch.forbiddenGates) && forbiddenHit("QFT†3", ch.forbiddenGates));
  assert.ok(!forbiddenHit("H", ch.forbiddenGates));
  const ref = ch.check({}).reference({});
  assert.deepEqual(ref.cols, [["QFT3"]]);
  const d = maxDiffUpToPhase(unitaryOf(ref, 3), unitaryOf(ch.solution({}), 3));
  assert.ok(d <= 1e-6, `distance to QFT3 = ${d}`);
});

test("qft-3: the unitary check is not satisfied by the identity or by a wrong gate order", () => {
  const ch = CHALLENGES.find((c) => c.id === "qft-3");
  const ref = unitaryOf(ch.check({}).reference({}), 3);
  assert.ok(maxDiffUpToPhase(ref, unitaryOf({ cols: [["H", "H", "H"]] }, 3)) > 0.1);
  const noSwap = { cols: ch.solution({}).cols.slice(0, -1) };
  assert.ok(maxDiffUpToPhase(ref, unitaryOf(noSwap, 3)) > 0.1, "dropping the final swap must fail");
});

test("qpe-t: 4 qubits, the counting register reads eighths on wires 0-2 (visible 001)", () => {
  const ch = byId("qpe-t");
  const vis = ch.cases.find((c) => c.visible).params;
  assert.equal(ch.qubits(vis), 4);
  assert.deepEqual(ch.check(vis).wires, [0, 1, 2]);
  assert.equal(ch.expected(vis), "001");
  assert.deepEqual(ch.circuitVariants.map((v) => ch.expected(v.params)).sort(), ["011", "101"]);
});

test("param challenges: qubit count follows params and hidden cases differ from the visible one", () => {
  const dj = CHALLENGES.find((c) => c.id === "dj-mask");
  assert.equal(dj.qubits({ n: 3, mask: 5 }), 4);
  const bv = CHALLENGES.find((c) => c.id === "bv-secret");
  assert.equal(bv.qubits({ n: 4, secret: "1101" }), 5);
  assert.equal(bv.expected({ secret: "0110" }), "0110");
  const gr = CHALLENGES.find((c) => c.id === "grover-2q");
  assert.equal(gr.qubits({ marked: 2 }), 2);
  assert.equal(gr.expected({ marked: 2 }), "10");
  for (const id of PARAM_CHALLENGES) {
    const ch = CHALLENGES.find((c) => c.id === id);
    const seen = new Set(ch.cases.map((c) => JSON.stringify(c.params)));
    assert.equal(seen.size, ch.cases.length, `${id} has duplicate param sets`);
  }
});

// ---------- oracle challenges (grader-owned oracle, circuit variants) ----------

const QUIRK_ONE_QUBIT = { h: "H", x: "X", y: "Y", z: "Z", s: "Z^½", sdg: "Z^-½", t: "Z^¼", tdg: "Z^-¼" };

/** OpSpec[] -> Quirk circuit. OpSpec params are turns, so p(u) is Z^(2u). */
function opsToCircuit(ops, n) {
  const cols = ops.map((op) => {
    const col = Array(Math.max(...op.wires) + 1).fill(1);
    if (QUIRK_ONE_QUBIT[op.gate]) col[op.wires[0]] = QUIRK_ONE_QUBIT[op.gate];
    else if (op.gate === "p") col[op.wires[0]] = { id: "Z^ft", arg: 2 * op.params[0] };
    else if (op.gate === "cx") { col[op.wires[0]] = "•"; col[op.wires[1]] = "X"; }
    else if (op.gate === "cz") { col[op.wires[0]] = "•"; col[op.wires[1]] = "Z"; }
    else if (op.gate === "swap") { col[op.wires[0]] = "Swap"; col[op.wires[1]] = "Swap"; }
    else assert.fail(`unmapped oracle gate ${op.gate}`);
    return col;
  });
  return { cols, init: Array(n).fill(0) };
}

const trimCol = (col) => {
  const out = [...col];
  while (out.length && (out[out.length - 1] === 1 || out[out.length - 1] == null)) out.pop();
  return JSON.stringify(out);
};
const trimCols = (cols) => cols.map(trimCol);

/** Start indices where `block` appears as a contiguous run of columns. */
function findBlock(cols, block) {
  const hay = trimCols(cols);
  const needle = trimCols(block);
  const hits = [];
  for (let i = 0; i + needle.length <= hay.length; i++) {
    if (needle.every((c, j) => hay[i + j] === c)) hits.push(i);
  }
  return hits;
}

const visibleOf = (ch) => ch.cases.find((c) => c.visible).params;
const withInit = (circuit, n) => ({ ...circuit, init: Array(n).fill(0) });

test("oracle challenges: declared with ops, columns, publicParams and circuit variants", () => {
  for (const id of ORACLE_CHALLENGES) {
    const ch = byId(id);
    assert.ok(ch.oracle && typeof ch.oracle === "object", `${id} oracle`);
    assert.equal(typeof ch.oracle.ops, "function", `${id} oracle.ops`);
    assert.equal(typeof ch.oracle.columns, "function", `${id} oracle.columns`);
    assert.ok(Array.isArray(ch.oracle.publicParams) && ch.oracle.publicParams.every(isNonEmptyString), `${id} publicParams`);
    const vis = visibleOf(ch);
    for (const k of ch.oracle.publicParams) assert.ok(k in vis, `${id} public param ${k} missing from the visible case`);
    assert.ok(Array.isArray(ch.circuitVariants) && ch.circuitVariants.length >= 2, `${id} circuitVariants`);
    const seen = new Set([JSON.stringify(vis)]);
    for (const v of ch.circuitVariants) {
      assert.ok(isNonEmptyString(v.id) && v.params && typeof v.params === "object", `${id} variant shape`);
      assert.equal(ch.qubits(v.params), ch.qubits(vis), `${id}/${v.id} qubit count differs from the visible case`);
      for (const k of ch.oracle.publicParams) assert.deepEqual(v.params[k], vis[k], `${id}/${v.id} changes public param ${k}`);
      assert.ok(!seen.has(JSON.stringify(v.params)), `${id}/${v.id} repeats a param set`);
      seen.add(JSON.stringify(v.params));
    }
  }
  for (const ch of CHALLENGES.filter((c) => !ORACLE_CHALLENGES.includes(c.id))) {
    assert.equal(ch.oracle, undefined, `${ch.id} should have no oracle`);
  }
});

test("oracle challenges: oracle ops and oracle columns give the same unitary for every case and variant", () => {
  for (const id of ORACLE_CHALLENGES) {
    const ch = byId(id);
    const all = [...ch.cases.map((c) => [c.id, c.params]), ...ch.circuitVariants.map((v) => [v.id, v.params])];
    for (const [label, params] of all) {
      const n = ch.qubits(params);
      const ops = ch.oracle.ops(params);
      assert.ok(Array.isArray(ops) && ops.length <= 200, `${id}/${label} ops`);
      for (const op of ops) {
        assert.ok(["h", "x", "y", "z", "s", "sdg", "t", "tdg", "p", "cx", "cz", "swap"].includes(op.gate), `${id}/${label} gate ${op.gate}`);
        assert.ok(op.wires.length >= 1 && op.wires.length <= 2 && op.wires.every((w) => Number.isInteger(w) && w >= 0 && w < n), `${id}/${label} wires`);
        for (const p of op.params || []) assert.ok(p >= 0 && p <= 1, `${id}/${label} param ${p} outside [0, 1] turns`);
      }
      const fromOps = opsToCircuit(ops, n);
      const fromCols = withInit({ cols: ch.oracle.columns(params) }, n);
      const d = maxDiffUpToPhase(unitaryOf(fromOps, n), unitaryOf(fromCols, n));
      assert.ok(d <= 1e-9, `${id}/${label}: ops and columns differ by ${d}`);
    }
  }
});

test("oracle challenges: the starter circuit holds exactly the visible oracle block", () => {
  for (const id of ORACLE_CHALLENGES) {
    const ch = byId(id);
    const vis = visibleOf(ch);
    const block = ch.oracle.columns(vis);
    assert.ok(block.length >= 1, `${id} visible oracle block is empty`);
    assert.deepEqual(trimCols(ch.starter.circuit.cols), trimCols(block), `${id} starter circuit`);
    assert.deepEqual(ch.starter.circuit.init, Array(ch.qubits(vis)).fill(0), `${id} starter init`);
  }
});

test("oracle challenges: solution holds the oracle block once and passes the visible case and every variant", () => {
  for (const id of ORACLE_CHALLENGES) {
    const ch = byId(id);
    const vis = visibleOf(ch);
    const n = ch.qubits(vis);
    const sol = withInit(ch.solution(vis), n);
    const block = ch.oracle.columns(vis);
    const hits = findBlock(sol.cols, block);
    assert.equal(hits.length, 1, `${id} solution holds the oracle block ${hits.length} times`);
    assert.equal(runCheck(ch, vis, sol).passed, true, `${id} visible`);
    for (const v of ch.circuitVariants) {
      const swapped = {
        ...sol,
        cols: [...sol.cols.slice(0, hits[0]), ...ch.oracle.columns(v.params), ...sol.cols.slice(hits[0] + block.length)],
      };
      const r = runCheck(ch, v.params, swapped);
      assert.equal(r.passed, true, `${id}/${v.id} substituted solution: ${r.reason}`);
    }
  }
});

test("oracle challenges: a circuit hard-wired to the visible answer fails at least one variant", () => {
  for (const id of ORACLE_CHALLENGES) {
    const ch = byId(id);
    const vis = visibleOf(ch);
    const fixed = withInit(ch.solution(vis), ch.qubits(vis));
    const failed = ch.circuitVariants.filter((v) => !runCheck(ch, v.params, fixed).passed);
    assert.ok(failed.length >= 1, `${id}: the visible solution passes every variant unchanged`);
  }
});

test("oracle challenges: build() takes public params and oracle only, never the secret", () => {
  for (const id of ORACLE_CHALLENGES) {
    const ch = byId(id);
    const secretKeys = Object.keys(visibleOf(ch)).filter((k) => !ch.oracle.publicParams.includes(k));
    assert.ok(secretKeys.length >= 1, `${id} has no secret param`);
    for (const [fw, code] of Object.entries(ch.starter.codeByFramework)) {
      const m = code.match(/def build\(([^)]*)\)/);
      assert.ok(m, `${id}/${fw} has no build()`);
      const names = m[1].split(",").map((s) => s.trim()).filter(Boolean);
      assert.deepEqual(names, [...ch.oracle.publicParams, "oracle"], `${id}/${fw} build() parameters`);
      for (const k of secretKeys) assert.ok(!new RegExp(`\\b${k}\\b`).test(code), `${id}/${fw} starter names the secret "${k}"`);
    }
  }
});

test("oracle challenges: prompts and starters leak no secret of any case or variant", () => {
  for (const id of ORACLE_CHALLENGES) {
    const ch = byId(id);
    const texts = [ch.prompt, ...Object.values(ch.starter.codeByFramework)];
    const secrets = [];
    for (const params of [...ch.cases.map((c) => c.params), ...ch.circuitVariants.map((v) => v.params)]) {
      for (const [k, v] of Object.entries(params)) {
        if (ch.oracle.publicParams.includes(k)) continue;
        if (typeof v === "string") secrets.push(v);
        if (ch.checkType === "outcome") secrets.push(ch.expected(params));
      }
    }
    for (const s of new Set(secrets)) {
      if (s.length < 3) continue;
      for (const t of texts) assert.ok(!t.includes(s), `${id} text leaks "${s}"`);
    }
    // the secret is a named value only in the oracle, so the prompt must not say how to compute it
    assert.ok(!/\bsecret\s*=|\bmask\s*=|\bmarked\s*=/.test(ch.prompt), `${id} prompt gives a secret value`);
  }
});

test("oracle challenges: the oracle does not depend on the learner, only on case params", () => {
  for (const id of ORACLE_CHALLENGES) {
    const ch = byId(id);
    const p = visibleOf(ch);
    assert.deepEqual(ch.oracle.ops(p), ch.oracle.ops({ ...p }));
    const a = ch.oracle.columns(p);
    a.push(["H"]);
    assert.notDeepEqual(ch.oracle.columns(p), a, `${id} oracle.columns returns shared state`);
  }
});

test("qpe-t: variants are phases 3/8 and 5/8 and use Z^ft args", () => {
  const ch = byId("qpe-t");
  const ids = ch.circuitVariants.flatMap((v) => ch.oracle.columns(v.params).flat()).map(entryId);
  assert.ok(ids.includes("Z^ft"), "variants must carry Z^ft args");
  assert.deepEqual(ch.circuitVariants.map((v) => v.params.eighths).sort(), [3, 5]);
});

// ---------- values challenges: QAOA and VQE ----------

const floor3 = (x) => Math.floor(x * 1000 + 1e-9) / 1000;

test("values challenges: entry values, code only, no circuit starter, function name set", () => {
  for (const id of VALUES_CHALLENGES) {
    const ch = byId(id);
    assert.equal(ch.entry, "values");
    assert.deepEqual(ch.kinds, ["code"]);
    assert.equal(ch.starter.circuit, null);
    assert.equal(ch.oracle, undefined);
    assert.equal(ch.maxGates, null);
    assert.deepEqual(ch.forbiddenGates, []);
  }
  assert.equal(byId("qaoa-maxcut").function, "angles");
  assert.equal(byId("vqe-two-qubit").function, "parameters");
});

test("qaoa-maxcut: visible 4-cycle and hidden triangle, 4-path and 5-cycle", () => {
  const ch = byId("qaoa-maxcut");
  const shape = (p) => `${p.n}:${p.edges.length}`;
  assert.equal(shape(visibleOf(ch)), "4:4");
  assert.deepEqual(visibleOf(ch).edges, [[0, 1], [1, 2], [2, 3], [3, 0]]);
  assert.equal(maxCut(4, visibleOf(ch).edges), 4);
  assert.deepEqual(ch.cases.filter((c) => !c.visible).map((c) => shape(c.params)).sort(), ["3:3", "4:3", "5:5"]);
  for (const c of ch.cases) assert.equal(ch.qubits(c.params), c.params.n);
});

test("qaoa-maxcut: every threshold equals floor3(0.95 x the best grid ratio), re-derived here", () => {
  const ch = byId("qaoa-maxcut");
  for (const c of ch.cases) {
    const { n, edges } = c.params;
    const ratio = qaoaReference(n, edges).best / maxCut(n, edges);
    const want = floor3(0.95 * ratio);
    const cfg = ch.check(c.params);
    assert.equal(cfg.threshold, want, `${c.id} threshold ${cfg.threshold}, derived ${want}`);
    assert.ok(cfg.threshold > 0.5 && cfg.threshold < 1, `${c.id} threshold range`);
  }
});

test("qaoa-maxcut: the reference angles pass every case, zero angles and a swapped graph fail", () => {
  const ch = byId("qaoa-maxcut");
  for (const c of ch.cases) {
    const cfg = ch.check(c.params);
    const [gamma, beta] = ch.solution(c.params);
    assert.equal(gradeValues("expected_cut", c.params, cfg, [gamma, beta]).passed, true, `${c.id} reference`);
    const zero = gradeValues("expected_cut", c.params, cfg, [0, 0]);
    assert.equal(zero.passed, false, `${c.id} zero angles`);
    assert.equal(zero.reason, "wrong_value");
  }
  // the visible 4-cycle optimum is not an answer for the triangle
  const tri = ch.cases.find((c) => c.params.n === 3);
  const cyc = ch.solution(visibleOf(ch));
  assert.equal(gradeValues("expected_cut", tri.params, ch.check(tri.params), cyc).passed, false);
});

test("vqe-two-qubit: visible plus two hidden Hamiltonians, each real symmetric", () => {
  const ch = byId("vqe-two-qubit");
  assert.equal(ch.cases.length, 3);
  assert.equal(ch.cases.filter((c) => !c.visible).length, 2);
  const seen = new Set();
  for (const c of ch.cases) {
    const h = c.params.hamiltonian;
    assert.equal(ch.qubits(c.params), 2);
    assert.ok(Array.isArray(h) && h.length >= 2, `${c.id} hamiltonian`);
    for (const [coef, pauli] of h) {
      assert.ok(Number.isFinite(coef), `${c.id} coefficient`);
      assert.match(pauli, /^[IXYZ]{2}$/, `${c.id} pauli ${pauli}`);
      const ys = [...pauli].filter((l) => l === "Y").length;
      assert.ok(ys === 0 || pauli === "YY", `${c.id} term ${pauli} is not a YY pair`);
    }
    assert.doesNotThrow(() => groundEnergy(h), `${c.id} must be real symmetric`);
    seen.add(JSON.stringify(h));
  }
  assert.equal(seen.size, 3, "Hamiltonians repeat");
});

test("vqe-two-qubit: the ansatz reaches every ground state within 1e-4 and the reference theta passes", () => {
  const ch = byId("vqe-two-qubit");
  for (const c of ch.cases) {
    const h = c.params.hamiltonian;
    const e0 = groundEnergy(h);
    const best = minimizeAnsatz(h);
    assert.ok(best.energy - e0 <= 1e-4, `${c.id}: best ansatz energy is ${best.energy - e0} above the ground state`);
    const cfg = ch.check(c.params);
    assert.equal(cfg.tol, 1.6e-3);
    const theta = ch.solution(c.params);
    assert.equal(gradeValues("energy", c.params, cfg, theta).passed, true, `${c.id} reference theta`);
    assert.equal(gradeValues("energy", c.params, cfg, [0, 0, 0, 0]).passed, false, `${c.id} zero theta must fail`);
  }
});

test("values challenges: prompts name the function and the return shape, and carry no kets", () => {
  for (const id of VALUES_CHALLENGES) {
    const ch = byId(id);
    assert.ok(ch.prompt.includes(`\`${ch.function}`), `${id} prompt names ${ch.function}`);
    noKets(ch.prompt, `${id} prompt`);
  }
});
