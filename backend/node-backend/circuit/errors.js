const CODES = Object.freeze({
  INVALID_JSON: "INVALID_JSON",
  INVALID_REQUEST: "INVALID_REQUEST",
  TOO_MANY_QUBITS: "TOO_MANY_QUBITS",
  TOO_MANY_COLUMNS: "TOO_MANY_COLUMNS",
  UNKNOWN_GATE: "UNKNOWN_GATE",
  INVALID_ARG: "INVALID_ARG",
  GATE_OVERLAP: "GATE_OVERLAP",
  SWAP_PAIR: "SWAP_PAIR",
  MISSING_INPUT_A: "MISSING_INPUT_A",
  MEASURED_REMIX: "MEASURED_REMIX",
  CONTROLLED_MEASURE: "CONTROLLED_MEASURE",
  INTERNAL: "INTERNAL",
});

const STATUS = Object.freeze({
  INVALID_JSON: 400,
  INVALID_REQUEST: 400,
  TOO_MANY_QUBITS: 422,
  TOO_MANY_COLUMNS: 422,
  UNKNOWN_GATE: 422,
  INVALID_ARG: 422,
  GATE_OVERLAP: 422,
  SWAP_PAIR: 422,
  MISSING_INPUT_A: 422,
  MEASURED_REMIX: 422,
  CONTROLLED_MEASURE: 422,
  INTERNAL: 500,
});

class CircuitError extends Error {
  /**
   * @param {string} code one of CODES
   * @param {string} message
   * @param {{col?: number, wire?: number}} [where]
   */
  constructor(code, message, { col, wire } = {}) {
    super(message);
    this.name = "CircuitError";
    this.code = code;
    this.status = STATUS[code] ?? 500;
    if (col !== undefined) this.col = col;
    if (wire !== undefined) this.wire = wire;
  }
}

/** @returns {{error: string, code: string, col?: number, wire?: number}} */
function toErrorBody(err) {
  const body = { error: err.message, code: err.code };
  if (err.col !== undefined) body.col = err.col;
  if (err.wire !== undefined) body.wire = err.wire;
  return body;
}

module.exports = { CircuitError, CODES, STATUS, toErrorBody };
