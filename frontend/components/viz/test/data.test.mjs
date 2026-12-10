import test from "node:test";
import assert from "node:assert/strict";
import { countsToProbs, probsToRecord, topOutcomes, formatPct } from "../data.ts";

test("probsToRecord keys put the highest wire leftmost", () => {
  const r = probsToRecord([0, 1, 0, 0], 2);
  assert.deepEqual(r, { "01": 1 });
  // JS orders integer-like keys ("10", "100") numerically, so compare as a set
  assert.deepEqual(Object.keys(probsToRecord(Array(8).fill(0.125), 3)).sort(), ["000", "001", "010", "011", "100", "101", "110", "111"]);
  assert.deepEqual(probsToRecord([0, 0, 0, 0, 1, 0, 0, 0], 3), { "100": 1 });
});

test("probsToRecord drops values below min and honours a custom min", () => {
  assert.deepEqual(probsToRecord([1, 1e-12], 1), { "0": 1 });
  assert.deepEqual(probsToRecord([0.9, 0.05, 0.05, 0], 2, 0.1), { "00": 0.9 });
  assert.deepEqual(probsToRecord([0.5, 0.5], 1, 0), { "0": 0.5, "1": 0.5 });
});

test("countsToProbs normalises and survives a zero total", () => {
  assert.deepEqual(countsToProbs({ "00": 1, "11": 3 }), { "00": 0.25, "11": 0.75 });
  assert.deepEqual(countsToProbs({ "00": 0, "11": 0 }), { "00": 0, "11": 0 });
  assert.deepEqual(countsToProbs({}), {});
});

test("topOutcomes unions series, ranks by max value, ties by key", () => {
  const a = { "00": 0.5, "01": 0.1 };
  const b = { "11": 0.5, "10": 0.3 };
  assert.deepEqual(topOutcomes([a, b], 10), ["00", "11", "10", "01"]);
  assert.deepEqual(topOutcomes([a, b], 2), ["00", "11"]);
  assert.deepEqual(topOutcomes([], 5), []);
});

test("formatPct", () => {
  assert.equal(formatPct(0.5), "50.0%");
  assert.equal(formatPct(1 / 3, 2), "33.33%");
});
