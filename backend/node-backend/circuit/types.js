/**
 * Shared constants and JSDoc typedefs for the circuit engine.
 * Semantics: .ccgu/plan/backend.md, sections "API" and "Contracts".
 */

/** @typedef {[number, number]} Complex  [re, im] */
/** @typedef {[Complex, Complex, Complex, Complex]} Matrix2  row-major [m00, m01, m10, m11], out x in */
/** @typedef {0 | 1 | "+" | "-" | "i" | "-i"} InitValue */
/** @typedef {1 | null | string | {id: string, arg?: string | number}} GateEntry */

/**
 * @typedef {Object} GateSpec
 * @property {string} id
 * @property {string} kind
 * @property {number} height
 * @property {string} effect
 * @property {Matrix2} [matrix]
 */

/**
 * @typedef {Object} Op
 * @property {number} wire
 * @property {GateSpec} gate
 * @property {number} [partner] second Swap wire
 */

/**
 * @typedef {Object} Column
 * @property {number} index original position in circuit.cols
 * @property {{wire: number, value: 0 | 1}[]} controls
 * @property {Op[]} ops
 * @property {{wire: number, height: number} | null} inputA
 * @property {number[]} measures
 * @property {{wire: number, gate: GateSpec}[]} displays
 */

/**
 * @typedef {Object} NormalizedCircuit
 * @property {number} qubits
 * @property {InitValue[]} init length qubits
 * @property {Column[]} columns empty columns dropped
 */

/**
 * @typedef {Object} SimulateRequest
 * @property {{cols: GateEntry[][], init?: InitValue[]}} circuit
 * @property {number} [qubits]
 */

/** @typedef {{x: number, y: number, z: number}} Bloch */

/**
 * @typedef {Object} Display
 * @property {number} col
 * @property {number} wire
 * @property {number} span
 * @property {"bloch" | "chance" | "amps" | "density"} kind
 * @property {number} conditionProbability
 * @property {Bloch | null} [bloch]
 * @property {number[] | null} [probabilities]
 * @property {boolean | null} [pure]
 * @property {Complex[] | null} [amplitudes]
 * @property {Complex[][] | null} [density]
 */

/**
 * @typedef {Object} SimulateResponse
 * @property {number} qubits
 * @property {number[]} probabilities
 * @property {Complex[]} amplitudes
 * @property {Bloch[]} bloch
 * @property {Display[]} displays
 * @property {{col: number, wire: number, p1: number}[]} measurements
 * @property {number[]} measuredWires
 * @property {Object<string, number>} measurementDistribution
 */

const MAX_QUBITS = 10;
const MAX_COLUMNS = 256;
const MAX_FORMULA_LENGTH = 200;
const EPS = 1e-12;
const INIT_VALUES = Object.freeze([0, 1, "+", "-", "i", "-i"]);

module.exports = { MAX_QUBITS, MAX_COLUMNS, MAX_FORMULA_LENGTH, EPS, INIT_VALUES };
