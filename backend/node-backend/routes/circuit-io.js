/**
 * Public circuit I/O: Quirk circuit -> OpenQASM 2 + Qiskit/Cirq/PennyLane code, and OpenQASM 2 -> Quirk circuit.
 * Shapes: .ccgu/contracts.md "Run and circuit I/O". Engine errors (CircuitError) and HttpError pass through.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { LIMITS } = require("../lib/types");
const { toQasm } = require("../circuit/qasm-export");
const { toCode } = require("../circuit/code-export");
const { fromQasm } = require("../circuit/qasm-import");

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** @type {Route[]} */
const routes = [
  {
    method: "POST",
    path: "/api/circuit/export",
    auth: "none",
    rate: LIMITS.rates.public,
    handler: async ({ body }) => {
      if (!isObject(body)) throw new HttpError(CODES.INVALID_REQUEST, "Body must be a JSON object.");
      const exported = toQasm(body);
      const code = toCode(exported);
      return {
        status: 200,
        body: {
          qubits: exported.qubits,
          qasm: exported.qasm,
          code: { qiskit: code.qiskit, cirq: code.cirq, pennylane: code.pennylane },
          measuredWires: exported.measuredWires,
          warnings: exported.warnings,
        },
      };
    },
  },
  {
    method: "POST",
    path: "/api/circuit/import",
    auth: "none",
    rate: LIMITS.rates.public,
    handler: async ({ body }) => {
      if (!isObject(body) || typeof body.qasm !== "string" || body.qasm.length === 0) {
        throw new HttpError(CODES.INVALID_REQUEST, '"qasm" must be a non-empty string.');
      }
      if (Buffer.byteLength(body.qasm, "utf8") > LIMITS.maxQasmBytes) {
        throw new HttpError(CODES.INVALID_REQUEST, `"qasm" must be at most ${LIMITS.maxQasmBytes} bytes.`);
      }
      const { circuit, qubits, warnings } = fromQasm(body.qasm);
      return { status: 200, body: { circuit, qubits, warnings } };
    },
  },
];

module.exports = { routes };
