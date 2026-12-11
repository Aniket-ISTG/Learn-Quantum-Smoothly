import test from "node:test";
import assert from "node:assert/strict";
import {
  DIFF_EPS,
  diffResults,
  formatDelta,
  formatProb,
  headerLabel,
  partitionRows,
} from "../results-diff.ts";

const S = Math.SQRT1_2;

function sim(qubits, probabilities, amplitudes) {
  return {
    qubits,
    probabilities,
    amplitudes: amplitudes ?? probabilities.map((p) => [Math.sqrt(p), 0]),
    bloch: [],
    displays: [],
    measurements: [],
    measuredWires: [],
    measurementDistribution: {},
  };
}

const ground = sim(2, [1, 0, 0, 0]);
const bell = sim(2, [0.5, 0, 0, 0.5], [[S, 0], [0, 0], [0, 0], [S, 0]]);

test("Bell from |00> changes rows 00 and 11", () => {
  const d = diffResults(ground, bell);
  assert.equal(d.comparable, true);
  assert.equal(d.changes, 2);
  assert.equal(d.phaseOnly, 0);
  assert.deepEqual(d.rows.map((r) => r.bits), ["00", "01", "10", "11"]);
  assert.equal(formatDelta(d.rows[0].delta), "−0.500");
  assert.equal(formatDelta(d.rows[3].delta), "+0.500");
  assert.equal(d.rows[1].changed, false);
  assert.equal(d.rows[0].prevP, 1);
  assert.equal(headerLabel(d), "Updated · 2 changes");
});

test("Z on |+> is phase only", () => {
  const plus = sim(1, [0.5, 0.5], [[S, 0], [S, 0]]);
  const minus = sim(1, [0.5, 0.5], [[S, 0], [-S, 0]]);
  const d = diffResults(plus, minus);
  assert.equal(d.changes, 0);
  assert.equal(d.phaseOnly, 1);
  assert.equal(d.rows[1].ampChanged, true);
  assert.equal(d.rows[0].ampChanged, false);
  assert.equal(headerLabel(d), "Updated · phase only");
});

test("identical input is no change", () => {
  const d = diffResults(bell, bell);
  assert.equal(d.changes, 0);
  assert.equal(d.phaseOnly, 0);
  assert.equal(headerLabel(d), "Updated · no change");
});

test("a 0.0004 change is below the epsilon", () => {
  assert.equal(DIFF_EPS, 0.0005);
  const a = sim(1, [0.5, 0.5]);
  const b = sim(1, [0.5004, 0.4996]);
  const d = diffResults(a, b);
  assert.equal(d.changes, 0);
  assert.equal(d.rows[0].changed, false);
  assert.equal(headerLabel(d), "Updated · no change");
});

test("one change uses the singular", () => {
  const d = diffResults(sim(1, [0.5, 0.5]), sim(1, [0.6, 0.5]));
  assert.equal(d.changes, 1);
  assert.equal(headerLabel(d), "Updated · 1 change");
});

test("a qubit count change is not comparable", () => {
  const d = diffResults(sim(1, [1, 0]), ground);
  assert.equal(d.comparable, false);
  assert.equal(d.prevQubits, 1);
  assert.equal(d.changes, 0);
  assert.equal(d.rows.length, 4);
  assert.equal(d.rows[0].prevP, null);
  assert.equal(d.rows[0].changed, false);
  assert.equal(headerLabel(d), "Updated");
});

test("no previous result is Ready", () => {
  const d = diffResults(null, bell);
  assert.equal(d.comparable, false);
  assert.equal(d.prevQubits, null);
  assert.equal(headerLabel(d), "Ready");
  assert.equal(headerLabel(null), "Ready");
});

test("3-qubit bits put the highest wire leftmost and pad", () => {
  const p = [0, 1, 0, 0, 0, 0, 0, 0];
  const d = diffResults(null, sim(3, p));
  assert.deepEqual(d.rows.map((r) => r.bits), ["000", "001", "010", "011", "100", "101", "110", "111"]);
  assert.equal(d.rows[1].p, 1);
});

test("a missing amplitude counts as zero", () => {
  const a = sim(1, [1, 0], [[1, 0]]);
  const b = sim(1, [1, 0], [[1, 0], [0, 0]]);
  const d = diffResults(a, b);
  assert.equal(d.rows[1].ampChanged, false);
});

test("formatProb and formatDelta", () => {
  assert.equal(formatProb(0.5), "0.500");
  assert.equal(formatProb(1), "1.000");
  assert.equal(formatProb(0), "0.000");
  assert.equal(formatDelta(0.25), "+0.250");
  assert.equal(formatDelta(-0.25), "−0.250");
  assert.equal(formatDelta(0), "0.000");
});

test("partitionRows collapses zero rows unless expanded", () => {
  const d = diffResults(ground, bell);
  const c = partitionRows(d.rows, false);
  assert.deepEqual(c.shown.map((r) => r.bits), ["00", "11"]);
  assert.equal(c.hiddenZero, 2);
  const e = partitionRows(d.rows, true);
  assert.equal(e.shown.length, 4);
  assert.equal(e.hiddenZero, 0);
  // a zero row that changed stays visible
  const d2 = diffResults(sim(1, [0.5, 0.5]), sim(1, [1, 0]));
  const c2 = partitionRows(d2.rows, false);
  assert.deepEqual(c2.shown.map((r) => r.bits), ["0", "1"]);
  assert.equal(c2.hiddenZero, 0);
});
