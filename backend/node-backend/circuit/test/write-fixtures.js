/**
 * Builds backend/fixtures/circuits.json: [{name, request, qasm, probabilities, code}].
 * Probabilities come from simulateCircuit; qasm and code from toQasm / toCode.
 * Run `node circuit/test/write-fixtures.js` to rewrite the file; the export tests
 * check that the file equals a fresh generation. Fixtures stay measure-free because
 * the executor's run-qasm rejects `measure`.
 */
const fs = require("node:fs");
const path = require("node:path");
const { toQasm } = require("../qasm-export");
const { toCode } = require("../code-export");
const { simulateCircuit } = require("../index");

const FIXTURE_PATH = path.resolve(__dirname, "../../../fixtures/circuits.json");

const r = (cols, init, qubits) => {
  const circuit = { cols };
  if (init) circuit.init = init;
  return qubits ? { circuit, qubits } : { circuit };
};
const rot = (id, arg) => ({ id, arg });

const CASES = [
  ["bell", r([["H"], ["•", "X"]])],
  ["x-wire0", r([["X"]], null, 2)],
  ["ghz3", r([["H"], ["•", "X"], ["•", 1, "X"]])],
  ["pauli-mix", r([["H", "X", "Y"], ["Z", "H", "H"]])],
  ["s-t-gates", r([["H", "H", "H", "H"], ["Z^½", "Z^-½", "Z^¼", "Z^-¼"], ["H", "H", "H", "H"]])],
  ["rx", r([[rot("Rxft", "pi/3")]])],
  ["ry", r([[rot("Ryft", "-pi/4")]])],
  ["rz", r([["H"], [rot("Rzft", "pi/2")], ["H"]])],
  ["rx-decimal", r([[rot("Rxft", 0.7)]])],
  ["phase-ft", r([["H"], [rot("Z^ft", 0.3)], ["H"]])],
  ["xy-powers", r([[rot("X^ft", 0.37), rot("Y^ft", -0.61)], ["X^½", "Y^-½"]])],
  ["controlled-rx", r([["H"], ["•", rot("Rxft", "pi/2")]])],
  ["controlled-ry", r([["H"], ["•", rot("Ryft", 1.1)]])],
  ["controlled-rz", r([["H", "H"], ["•", rot("Rzft", "pi/3")], [1, "H"]])],
  ["controlled-hyz", r([["H"], ["•", "H"], ["•", 1, "Y"], [1, "•", "Z"], [1, "H", "•"]])],
  ["controlled-sqrt-x", r([["H"], ["•", "X^½"]])],
  ["anti-control", r([["◦", "X"]])],
  ["toffoli", r([["H", "H"], ["•", "•", "X"]])],
  ["ccz", r([["H", "H", "H"], ["•", "•", "Z"], ["H", "H", "H"]])],
  ["swap", r([["X"], ["Swap", "Swap"]])],
  ["swap-control", r([["H", "X"], ["•", "Swap", "Swap"]])],
  ["qft3", r([["X", "H", "Z^¼"], ["QFT3"]])],
  ["iqft3", r([["H", 1, "X"], ["QFT†3"]])],
  ["init-values", r([["H", "H", "H", "H"]], [1, "+", "i", "-i"])],
  ["init-minus", r([["H", "H"]], ["-", 1])],
];

function buildFixtures() {
  return CASES.map(([name, request]) => {
    const out = simulateCircuit(request);
    if (out.status !== 200) throw new Error(`fixture ${name}: ${JSON.stringify(out.body)}`);
    const exported = toQasm(request);
    return {
      name,
      request,
      qasm: exported.qasm,
      probabilities: out.body.probabilities,
      code: toCode(exported),
    };
  });
}

function writeFixtures() {
  fs.mkdirSync(path.dirname(FIXTURE_PATH), { recursive: true });
  fs.writeFileSync(FIXTURE_PATH, JSON.stringify(buildFixtures(), null, 2) + "\n");
}

if (require.main === module) {
  writeFixtures();
  console.log(`wrote ${FIXTURE_PATH}`);
}

module.exports = { buildFixtures, writeFixtures, FIXTURE_PATH };
