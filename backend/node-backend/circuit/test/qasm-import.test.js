const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { fromQasm } = require("../qasm-import");
const { toQasm } = require("../qasm-export");
const { simulateCircuit } = require("../index");
const { HttpError } = require("../../lib/http");
const { FIXTURE_PATH } = require("./write-fixtures");

const HEAD = 'OPENQASM 2.0;\ninclude "qelib1.inc";\n';
const amps = (r) => {
  const out = simulateCircuit(r);
  assert.equal(out.status, 200, JSON.stringify(out.body));
  return out.body.amplitudes;
};
const ampsOf = (qasm) => {
  const { circuit, qubits } = fromQasm(qasm);
  return amps({ circuit, qubits });
};
const fails = (text, code, line) =>
  assert.throws(
    () => fromQasm(text),
    (e) => e instanceof HttpError && e.code === code && (line === undefined || e.extra.line === line),
    `${code} line ${line} for ${JSON.stringify(text)}`,
  );

function equalUpToPhase(a, b, tol = 1e-9) {
  assert.equal(a.length, b.length);
  let k = 0;
  for (let i = 1; i < a.length; i++) if (Math.hypot(...a[i]) > Math.hypot(...a[k])) k = i;
  const [ar, ai] = a[k];
  const [br, bi] = b[k];
  const nb = Math.hypot(br, bi);
  assert.ok(nb > 1e-6, "reference amplitude vanished");
  const pr = (ar * br + ai * bi) / (nb * nb);
  const pi_ = (ai * br - ar * bi) / (nb * nb);
  for (let i = 0; i < a.length; i++) {
    const er = b[i][0] * pr - b[i][1] * pi_;
    const ei = b[i][0] * pi_ + b[i][1] * pr;
    assert.ok(Math.abs(a[i][0] - er) < tol && Math.abs(a[i][1] - ei) < tol, `amp ${i}: [${a[i]}] vs [${er},${ei}]`);
  }
}

test("Bell circuit imports to Quirk columns", () => {
  const out = fromQasm(HEAD + "qreg q[2];\nh q[0];\ncx q[0],q[1];\n");
  assert.deepEqual(out.circuit, { cols: [["H"], ["•", "X"]] });
  assert.equal(out.qubits, 2);
  assert.deepEqual(out.warnings, []);
});

test("missing header and bad token are INVALID_QASM with line", () => {
  fails("qreg q[1];\nh q[0];", "INVALID_QASM", 1);
  fails("\n\nOPENQASM 2.0;\nqreg q[1];\nh q[0] @;\n", "INVALID_QASM", 5);
  fails(HEAD + "qreg q[1];\nh q[3];\n", "INVALID_QASM", 4);
  fails(HEAD + "qreg q[1];\nh q[0]\n", "INVALID_QASM");
  fails(HEAD + "qreg q[2];\ncx q[0],q[0];\n", "INVALID_QASM", 4);
  fails(HEAD + "qreg q[1];\nh(1) q[0];\n", "INVALID_QASM", 4);
});

test("gate, reset, if, include, unknown gate are UNSUPPORTED_QASM with line", () => {
  fails(HEAD + "gate foo a { h a; }\nqreg q[1];\n", "UNSUPPORTED_QASM", 3);
  fails(HEAD + "qreg q[1];\nreset q[0];\n", "UNSUPPORTED_QASM", 4);
  fails(HEAD + "qreg q[1];\ncreg c[1];\nif(c==1) x q[0];\n", "UNSUPPORTED_QASM", 5);
  fails(HEAD + "qreg q[1];\nfoo q[0];\n", "UNSUPPORTED_QASM", 4);
  fails('OPENQASM 2.0;\ninclude "other.inc";\n', "UNSUPPORTED_QASM", 2);
  fails("OPENQASM 3.0;\nqreg q[1];\n", "UNSUPPORTED_QASM", 1);
});

test("comments, barrier, creg and missing include are accepted", () => {
  const out = fromQasm("OPENQASM 2.0; // hi\nqreg q[1]; creg c[1];\nbarrier q[0];\nid q[0];\nh q[0]; // done\n");
  assert.deepEqual(out.circuit.cols, [["H"]]);
});

test("two qregs are concatenated in order", () => {
  const out = fromQasm(HEAD + "qreg a[1];\nqreg b[2];\nx b[1];\ncx a[0],b[0];\n");
  assert.equal(out.qubits, 3);
  assert.deepEqual(out.circuit.cols, [[1, 1, "X"], ["•", "X"]]);
});

test("whole-register gates and measure", () => {
  const out = fromQasm(HEAD + "qreg q[3];\ncreg c[3];\nh q;\nmeasure q -> c;\n");
  assert.deepEqual(out.circuit.cols, [["H", "H", "H"], ["Measure", "Measure", "Measure"]]);
  const one = fromQasm(HEAD + "qreg q[2];\ncreg c[2];\nmeasure q[1] -> c[0];\n");
  assert.deepEqual(one.circuit.cols, [[1, "Measure"]]);
  fails(HEAD + "qreg q[2];\ncx q,q;\n", "INVALID_QASM", 4);
  fails(HEAD + "qreg q[2];\ncreg c[1];\nmeasure q -> c;\n", "INVALID_QASM", 5);
});

test("single-qubit gates go to the earliest free column; controlled gates get their own", () => {
  const out = fromQasm(HEAD + "qreg q[2];\nh q[0];\nx q[1];\ncx q[0],q[1];\nz q[0];\nt q[1];\n");
  assert.deepEqual(out.circuit.cols, [["H", "X"], ["•", "X"], ["Z", "Z^¼"]]);
});

test("rotations, phase gates and named gates", () => {
  const out = fromQasm(HEAD + "qreg q[1];\nrx(pi/2) q[0];\nry(-pi/4) q[0];\nrz(0.5) q[0];\nu1(pi/2) q[0];\np(pi) q[0];\nsx q[0];\nsxdg q[0];\ns q[0];\nsdg q[0];\ntdg q[0];\n");
  const ids = out.circuit.cols.map((c) => c[0]);
  assert.equal(ids[0].id, "Rxft");
  assert.ok(Math.abs(ids[0].arg - Math.PI / 2) < 1e-12);
  assert.equal(ids[1].id, "Ryft");
  assert.equal(ids[2].id, "Rzft");
  assert.deepEqual(ids[3], { id: "Z^ft", arg: 0.5 });
  assert.deepEqual(ids[4], { id: "Z^ft", arg: 1 });
  assert.deepEqual(ids.slice(5), ["X^½", "X^-½", "Z^½", "Z^-½", "Z^-¼"]);
});

test("u3 and u2 match their matrices", () => {
  const [th, ph, la] = [0.7, 1.1, -0.4];
  const c = Math.cos(th / 2), s = Math.sin(th / 2);
  const e = (a) => [Math.cos(a), Math.sin(a)];
  const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  const r2 = Math.SQRT1_2;
  // U (1,1)/sqrt2 with U = [[c, -e^{i la} s], [e^{i ph} s, e^{i(ph+la)} c]]
  const u00 = [c, 0], u01 = mul([-s, 0], e(la)), u10 = mul([s, 0], e(ph)), u11 = mul([c, 0], e(ph + la));
  const want = [[(u00[0] + u01[0]) * r2, (u00[1] + u01[1]) * r2], [(u10[0] + u11[0]) * r2, (u10[1] + u11[1]) * r2]];
  equalUpToPhase(ampsOf(HEAD + `qreg q[1];\nh q[0];\nu3(${th},${ph},${la}) q[0];\n`), want);
  equalUpToPhase(ampsOf(HEAD + `qreg q[1];\nh q[0];\nu(${th},${ph},${la}) q[0];\n`), want);
  const viaU3 = ampsOf(HEAD + "qreg q[1];\nh q[0];\nu3(pi/2,0.3,0.9) q[0];\n");
  equalUpToPhase(ampsOf(HEAD + "qreg q[1];\nh q[0];\nu2(0.3,0.9) q[0];\n"), viaU3);
});

test("cu3 matches its matrix; cu adds the phase on the control", () => {
  const [th, ph, la] = [0.7, 1.1, -0.4];
  const c = Math.cos(th / 2), s = Math.sin(th / 2);
  const e = (a) => [Math.cos(a), Math.sin(a)];
  const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  const u00 = [c, 0], u01 = mul([-s, 0], e(la)), u10 = mul([s, 0], e(ph)), u11 = mul([c, 0], e(ph + la));
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const sc = (a, k) => [a[0] * k, a[1] * k];
  // wires: control q0, target q1, both start in |+>; index = b0 + 2 b1
  // index 2 = (b0=0,b1=1) -> 0.5; index 1 = (b0=1,b1=0) -> upper component of U(1,1)
  const exp = [[0.5, 0], sc(add(u00, u01), 0.5), [0.5, 0], sc(add(u10, u11), 0.5)];
  equalUpToPhase(ampsOf(HEAD + `qreg q[2];\nh q[0];\nh q[1];\ncu3(${th},${ph},${la}) q[0],q[1];\n`), exp);
  const g = 0.8;
  const withGamma = exp.map((a, i) => (i & 1 ? mul(a, e(g)) : a));
  equalUpToPhase(ampsOf(HEAD + `qreg q[2];\nh q[0];\nh q[1];\ncu(${th},${ph},${la},${g}) q[0],q[1];\n`), withGamma);
});

test("controlled rotations, swap, cswap, ccx", () => {
  const out = fromQasm(HEAD + "qreg q[3];\ncrx(1) q[0],q[1];\nswap q[1],q[2];\ncswap q[0],q[1],q[2];\nccx q[0],q[1],q[2];\ncp(pi/2) q[2],q[0];\n");
  assert.equal(out.circuit.cols[0][0], "•");
  assert.equal(out.circuit.cols[0][1].id, "Rxft");
  assert.deepEqual(out.circuit.cols[1], [1, "Swap", "Swap"]);
  assert.deepEqual(out.circuit.cols[2], ["•", "Swap", "Swap"]);
  assert.deepEqual(out.circuit.cols[3], ["•", "•", "X"]);
  assert.deepEqual(out.circuit.cols[4], [{ id: "Z^ft", arg: 0.5 }, 1, "•"]);
});

test("11 qubits is TOO_MANY_QUBITS", () => {
  assert.throws(() => fromQasm(HEAD + "qreg q[11];\n"), (e) => e.code === "TOO_MANY_QUBITS");
  assert.throws(() => fromQasm(HEAD + "qreg a[6];\nqreg b[5];\n"), (e) => e.code === "TOO_MANY_QUBITS");
});

test("engine errors pass through", () => {
  assert.throws(() => fromQasm(HEAD + "qreg q[1];\nmeasure q[0] -> c[0];\n"), (e) => e.code === "INVALID_QASM");
  assert.throws(
    () => fromQasm(HEAD + "qreg q[1];\ncreg c[1];\nmeasure q[0] -> c[0];\nh q[0];\n"),
    (e) => e.name === "CircuitError" && e.code === "MEASURED_REMIX",
  );
});

test("every fixture round-trips through toQasm and fromQasm", () => {
  const fixtures = JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf8"));
  assert.ok(fixtures.length >= 12);
  for (const f of fixtures) {
    const exported = toQasm(f.request);
    const back = fromQasm(exported.qasm);
    assert.equal(back.qubits, exported.qubits, f.name);
    const want = amps(f.request);
    const got = amps({ circuit: back.circuit, qubits: back.qubits });
    equalUpToPhase(got, want, 1e-9);
    got.forEach((a, i) => {
      assert.ok(Math.abs(a[0] ** 2 + a[1] ** 2 - f.probabilities[i]) < 1e-9, `${f.name} prob ${i}`);
    });
  }
});

test("leading empty statements are INVALID_QASM, never a TypeError", () => {
  fails(";", "INVALID_QASM", 1);
  fails(";OPENQASM 2.0;", "INVALID_QASM", 1);
  fails("\n;\nOPENQASM 2.0;", "INVALID_QASM", 2);
});

test("inherited Object.prototype names are unknown gates", () => {
  for (const name of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) {
    fails(`${HEAD}qreg q[1];\n${name} q[0];`, "UNSUPPORTED_QASM", 4);
  }
});
