const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveGate, SUPPORTED_IDS_HELP } = require("../gates");
const { CircuitError } = require("../errors");

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
const closeMat = (a, b) => {
  assert.equal(a.length, 4);
  for (let i = 0; i < 4; i++) { close(a[i][0], b[i][0]); close(a[i][1], b[i][1]); }
};
const s = Math.SQRT1_2;
const w = [s, s];

function assertUnitary(m, id) {
  // M† M = I
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      let re = 0, im = 0;
      for (let k = 0; k < 2; k++) {
        const [ar, ai] = m[k * 2 + r];
        const [br, bi] = m[k * 2 + c];
        re += ar * br + ai * bi;
        im += ar * bi - ai * br;
      }
      assert.ok(Math.abs(re - (r === c ? 1 : 0)) < 1e-9 && Math.abs(im) < 1e-9, `${id} unitary`);
    }
  }
}

const MATRIX_IDS = ["H", "X", "Y", "Z", "Z^½", "Z^-½", "Z^¼", "Z^-¼", "X^½", "X^-½", "Y^½", "Y^-½"];

test("every matrix gate is unitary", () => {
  for (const id of MATRIX_IDS) {
    const g = resolveGate(id);
    assert.equal(g.kind, "matrix");
    assert.equal(g.height, 1);
    assertUnitary(g.matrix, id);
  }
  for (const id of ["Rxft", "Ryft", "Rzft", "X^ft", "Y^ft", "Z^ft"]) {
    for (const arg of ["0", "pi/3", 1.234, "-2", "1/2"]) {
      assertUnitary(resolveGate({ id, arg }).matrix, `${id} ${arg}`);
    }
  }
});

test("effects", () => {
  const eff = (id) => resolveGate(id).effect;
  assert.equal(eff("H"), "superpose");
  assert.equal(eff("X"), "permute");
  assert.equal(eff("Y"), "permute");
  assert.equal(eff("Z"), "phase");
  assert.equal(eff("Z^½"), "phase");
  assert.equal(eff("X^½"), "superpose");
  assert.equal(eff("Y^-½"), "superpose");
  assert.equal(eff({ id: "Rxft", arg: 1 }), "superpose");
  assert.equal(eff({ id: "Rzft", arg: 1 }), "phase");
  assert.equal(eff({ id: "Z^ft", arg: 1 }), "phase");
  assert.equal(eff("Swap"), "permute");
  assert.equal(eff("QFT3"), "superpose");
  assert.equal(eff("inc3"), "permute");
  assert.equal(eff("+=A2"), "permute");
  assert.equal(eff("Measure"), "none");
});

test("known matrices", () => {
  closeMat(resolveGate("Z^½").matrix, [[1, 0], [0, 0], [0, 0], [0, 1]]);
  closeMat(resolveGate("Z^¼").matrix, [[1, 0], [0, 0], [0, 0], [s, s]]);
  closeMat(resolveGate("Z^-¼").matrix, [[1, 0], [0, 0], [0, 0], [s, -s]]);
  closeMat(resolveGate("H").matrix, [[s, 0], [s, 0], [s, 0], [-s, 0]]);
  closeMat(resolveGate("Y").matrix, [[0, 0], [0, -1], [0, 1], [0, 0]]);
  closeMat(resolveGate("X^½").matrix, [[.5, .5], [.5, -.5], [.5, -.5], [.5, .5]]);
  closeMat(resolveGate("Y^½").matrix, [[.5, .5], [-.5, -.5], [.5, .5], [.5, .5]]);
  closeMat(resolveGate("Y^-½").matrix, [[.5, -.5], [.5, -.5], [-.5, .5], [.5, -.5]]);
  closeMat(resolveGate({ id: "Rxft", arg: Math.PI / 2 }).matrix, [[s, 0], [0, -s], [0, -s], [s, 0]]);
  closeMat(resolveGate({ id: "Ryft", arg: "pi/2" }).matrix, [[s, 0], [-s, 0], [s, 0], [s, 0]]);
  closeMat(resolveGate({ id: "Rzft", arg: "pi/2" }).matrix, [[s, -s], [0, 0], [0, 0], [s, s]]);
});

test("Z^ft and X^ft/Y^ft match fixed gates", () => {
  closeMat(resolveGate({ id: "Z^ft", arg: "1/2" }).matrix, resolveGate("Z^½").matrix);
  closeMat(resolveGate({ id: "Z^ft", arg: "-1/4" }).matrix, resolveGate("Z^-¼").matrix);
  closeMat(resolveGate({ id: "X^ft", arg: "1/2" }).matrix, resolveGate("X^½").matrix);
  closeMat(resolveGate({ id: "X^ft", arg: "-1/2" }).matrix, resolveGate("X^-½").matrix);
  closeMat(resolveGate({ id: "Y^ft", arg: "1/2" }).matrix, resolveGate("Y^½").matrix);
  closeMat(resolveGate({ id: "Y^ft", arg: "-1/2" }).matrix, resolveGate("Y^-½").matrix);
  closeMat(resolveGate({ id: "X^ft", arg: 1 }).matrix, resolveGate("X").matrix);
});

test("formula gates without arg use 0", () => {
  closeMat(resolveGate({ id: "Rxft" }).matrix, [[1, 0], [0, 0], [0, 0], [1, 0]]);
  closeMat(resolveGate({ id: "Z^ft" }).matrix, [[1, 0], [0, 0], [0, 0], [1, 0]]);
  closeMat(resolveGate("Rzft").matrix, [[1, 0], [0, 0], [0, 0], [1, 0]]);
});

test("bad formula arg throws INVALID_ARG", () => {
  assert.throws(() => resolveGate({ id: "Rxft", arg: "pi/" }), (e) => e instanceof CircuitError && e.code === "INVALID_ARG");
  assert.throws(() => resolveGate({ id: "Z^ft", arg: "1/0" }), { code: "INVALID_ARG" });
});

test("heights and kinds come from suffixes", () => {
  const cases = [
    ["QFT3", "qft", 3], ["QFT†3", "qft_inv", 3], ["QFT1", "qft", 1], ["QFT16", "qft", 16],
    ["inc5", "inc", 5], ["dec2", "dec", 2], ["+=A4", "add_a", 4], ["-=A1", "sub_a", 1],
    ["inputA3", "input_a", 3], ["Swap", "swap", 1], ["Measure", "measure", 1],
    ["•", "control", 1], ["◦", "anti_control", 1], ["Bloch", "bloch", 1],
    ["Chance", "chance", 1], ["Chance4", "chance", 4], ["Amps3", "amps", 3], ["Amps16", "amps", 16],
    ["Density", "density", 1], ["Density8", "density", 8], ["Density2", "density", 2], ["…", "spacer", 1],
  ];
  for (const [id, kind, height] of cases) {
    const g = resolveGate(id);
    assert.equal(g.id, id);
    assert.equal(g.kind, kind, id);
    assert.equal(g.height, height, id);
    assert.equal(g.matrix, undefined, id);
  }
  assert.equal(resolveGate("QFT3").effect, "superpose");
  assert.equal(resolveGate("•").effect, "none");
});

test("unknown IDs throw UNKNOWN_GATE", () => {
  const bad = ["S", "T", "QFT0", "QFT17", "QFT", "QFT†0", "inc0", "inc17", "+=A0", "inputA0", "Chance1", "Chance17",
    "Amps0", "Amps17", "Amps", "Density9", "Density1", "~abc", "~", "", "Phase", "h", "Z^1/2", "Z^-1/2",
    "__proto__", "constructor", "toString", "hasOwnProperty", "QFT01", "Rx", "revinputA2"];
  for (const id of bad) {
    assert.throws(() => resolveGate(id), (e) => e instanceof CircuitError && e.code === "UNKNOWN_GATE", id);
  }
  for (const e of [1, null, undefined, {}, { id: 5 }, [], true]) {
    assert.throws(() => resolveGate(e), { code: "UNKNOWN_GATE" });
  }
  assert.equal(typeof SUPPORTED_IDS_HELP, "string");
  assert.ok(!SUPPORTED_IDS_HELP.includes("\n"));
});

test("arg on a non-formula gate is ignored", () => {
  assert.equal(resolveGate({ id: "H", arg: "garbage(" }).id, "H");
});
