import { test } from "node:test";
import assert from "node:assert/strict";
import { phaseColor, phaseHue } from "../phase-color.ts";
import { formatPercent } from "../display-size.ts";

test("phase 0 is cobalt, not red", () => {
  const h = phaseHue(0);
  assert.equal(h, 220);
  assert.ok(!(h >= 330 || h <= 30));
  assert.equal(phaseColor(0), "hsl(220 60% 45%)");
});

test("hue wraps and 180 differs from 0", () => {
  assert.notEqual(phaseColor(180), phaseColor(0));
  assert.equal(phaseHue(180), 40);
  assert.equal(phaseHue(-90), 130);
  assert.equal(phaseHue(360), 220);
  assert.equal(phaseHue(Number.NaN), 220);
});

test("formatPercent uses one decimal and a floor label", () => {
  assert.equal(formatPercent(0.5), "50.0%");
  assert.equal(formatPercent(1), "100.0%");
  assert.equal(formatPercent(0), "0.0%");
  assert.equal(formatPercent(0.00004), "<0.1%");
  assert.equal(formatPercent(0.0004), "<0.1%");
  assert.equal(formatPercent(0.0005), "0.1%");
  assert.equal(formatPercent(Number.NaN), "0.0%");
});
