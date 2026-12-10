/**
 * Request parser: validates a SimulateRequest and returns a NormalizedCircuit.
 * Semantics: .ccgu/plan/backend.md, "API". No eval; types are checked before use.
 */
const { CircuitError, CODES } = require("./errors");
const { resolveGate } = require("./gates");
const { MAX_QUBITS, MAX_COLUMNS, INIT_VALUES } = require("./types");

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isEmpty = (e) => e === 1 || e === null || e === undefined;

/** Cap on total display output values per request (4^span density, 2^span chance/amps). */
const MAX_DISPLAY_VALUES = 1 << 20;

const DISPLAY_KINDS = new Set(["bloch", "chance", "amps", "density"]);

function bad(message, where) {
  return new CircuitError(CODES.INVALID_REQUEST, message, where);
}

/** @param {unknown} payload @returns {import("./types").NormalizedCircuit} */
function parseRequest(payload) {
  if (!isObject(payload)) throw bad("Request body must be a JSON object.");
  const { circuit, qubits } = payload;
  if (!isObject(circuit)) throw bad('"circuit" must be an object.');
  const { cols, init } = circuit;
  if (!Array.isArray(cols)) throw bad('"circuit.cols" must be an array.');
  if (init !== undefined && !Array.isArray(init)) throw bad('"circuit.init" must be an array.');
  if (qubits !== undefined && !(typeof qubits === "number" && Number.isInteger(qubits) && qubits >= 1)) {
    throw bad('"qubits" must be an integer >= 1.');
  }
  if (cols.length > MAX_COLUMNS) {
    throw new CircuitError(CODES.TOO_MANY_COLUMNS, `At most ${MAX_COLUMNS} columns are allowed.`);
  }
  const initIn = init || [];
  initIn.forEach((v, wire) => {
    if (!INIT_VALUES.includes(v)) throw bad(`Invalid init value at wire ${wire}.`, { wire });
  });
  const tooMany = (where) =>
    new CircuitError(CODES.TOO_MANY_QUBITS, `At most ${MAX_QUBITS} qubits are allowed.`, where);
  if ((qubits || 0) > MAX_QUBITS || initIn.length > MAX_QUBITS) throw tooMany();

  let used = 0;
  let measured = new Set();
  let displayValues = 0;
  const columns = [];

  cols.forEach((entries, index) => {
    if (!Array.isArray(entries)) throw bad(`Column ${index} must be an array.`, { col: index });

    const covered = [];
    const controls = [];
    const swaps = [];
    const ops = [];
    const measures = [];
    const displays = [];
    const inputAs = [];

    entries.forEach((entry, wire) => {
      if (isEmpty(entry)) return;
      let gate;
      try {
        gate = resolveGate(entry);
      } catch (err) {
        if (err instanceof CircuitError) throw new CircuitError(err.code, err.message, { col: index, wire });
        throw err;
      }
      if (covered[wire]) {
        throw new CircuitError(CODES.GATE_OVERLAP, `Gate overlaps another gate at wire ${wire}.`, { col: index, wire });
      }
      if (wire + gate.height > MAX_QUBITS) throw tooMany({ col: index, wire });
      for (let k = 0; k < gate.height; k++) covered[wire + k] = true;
      for (let k = 1; k < gate.height; k++) {
        if (!isEmpty(entries[wire + k])) {
          throw new CircuitError(CODES.GATE_OVERLAP, `Gate at wire ${wire} overlaps wire ${wire + k}.`, {
            col: index,
            wire: wire + k,
          });
        }
      }
      used = Math.max(used, wire + gate.height);

      switch (gate.kind) {
        case "control": controls.push({ wire, value: 1 }); break;
        case "anti_control": controls.push({ wire, value: 0 }); break;
        case "swap": swaps.push(wire); break;
        case "measure": measures.push(wire); break;
        case "input_a": inputAs.push({ wire, height: gate.height }); break;
        case "spacer": break;
        default:
          if (DISPLAY_KINDS.has(gate.kind)) {
            if (gate.kind !== "bloch") {
              displayValues += (gate.kind === "density" ? 4 : 2) ** gate.height;
              if (displayValues > MAX_DISPLAY_VALUES) {
                throw bad(
                  `Display output is limited to ${MAX_DISPLAY_VALUES} values per request; remove some Density/Chance/Amps displays.`,
                  { col: index, wire }
                );
              }
            }
            displays.push({ wire, gate });
          }
          else ops.push({ wire, gate });
      }
    });

    if (swaps.length) {
      if (swaps.length !== 2) {
        throw new CircuitError(CODES.SWAP_PAIR, "A column needs exactly two Swap gates.", { col: index, wire: swaps[0] });
      }
      const swapGate = resolveGate("Swap");
      ops.push({ wire: swaps[0], gate: swapGate, partner: swaps[1] });
      ops.sort((a, b) => a.wire - b.wire);
    }

    const inputA = inputAs.length === 1 ? inputAs[0] : null;
    const inRange = (wire, height) => Array.from({ length: height }, (_, k) => wire + k);
    const covers = (wires, set) => wires.every((w) => set.has(w));

    for (const op of ops) {
      const { gate, wire } = op;
      const where = { col: index, wire };
      if (gate.kind === "add_a" || gate.kind === "sub_a") {
        if (!inputA) {
          throw new CircuitError(CODES.MISSING_INPUT_A, `${gate.id} needs exactly one inputA gate in its column.`, where);
        }
      }
      const span = op.partner !== undefined ? [wire, op.partner] : inRange(wire, gate.height);
      if (!span.some((w) => measured.has(w))) continue;
      const remix = () =>
        new CircuitError(CODES.MEASURED_REMIX, `${gate.id} would mix a measured wire.`, where);
      if (gate.effect === "phase") continue;
      if (gate.effect === "superpose") throw remix();
      // permute
      if (!covers(span, measured) || !controls.every((c) => measured.has(c.wire))) throw remix();
      if ((gate.kind === "add_a" || gate.kind === "sub_a") && !covers(inRange(inputA.wire, inputA.height), measured)) {
        throw remix();
      }
    }

    if (controls.length) {
      for (const wire of measures) {
        if (!measured.has(wire)) {
          throw new CircuitError(CODES.CONTROLLED_MEASURE, "Measure cannot sit in a column with a control.", { col: index, wire });
        }
      }
    }
    measured = new Set([...measured, ...measures]);

    if (controls.length || ops.length || inputA || inputAs.length || measures.length || displays.length) {
      columns.push({ index, controls, ops, inputA, measures, displays });
    }
  });

  const n = Math.max(qubits || 0, used, initIn.length, 1);
  if (n > MAX_QUBITS) throw tooMany();
  const fullInit = Array.from({ length: n }, (_, w) => (w < initIn.length ? initIn[w] : 0));
  return { qubits: n, init: fullInit, columns };
}

module.exports = { parseRequest };
