const { CircuitError, CODES, toErrorBody } = require("./errors");
const { parseRequest } = require("./parse");
const { simulate } = require("./simulate");

/**
 * Parse, simulate, and map errors. Never throws.
 * @returns {{status: number, body: object}}
 */
function simulateCircuit(payload) {
  try {
    return { status: 200, body: simulate(parseRequest(payload)) };
  } catch (err) {
    if (err instanceof CircuitError) {
      return { status: err.status, body: toErrorBody(err) };
    }
    console.error("Simulation failed:", err);
    return {
      status: 500,
      body: { error: "Simulation failed.", code: CODES.INTERNAL },
    };
  }
}

module.exports = { simulateCircuit };
