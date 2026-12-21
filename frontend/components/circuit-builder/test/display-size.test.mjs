import { test } from "node:test";
import assert from "node:assert/strict";
import { ampsLayout, densitySide, displayWidth } from "../display-size.ts";

test("amplitude grid follows Quirk's 2^ceil(n/2) by 2^floor(n/2) layout", () => {
  assert.deepEqual([ampsLayout(1).cols, ampsLayout(1).rows], [2, 1]);
  assert.deepEqual([ampsLayout(2).cols, ampsLayout(2).rows], [2, 2]);
  assert.deepEqual([ampsLayout(3).cols, ampsLayout(3).rows], [4, 2]);
  assert.deepEqual([ampsLayout(4).cols, ampsLayout(4).rows], [4, 4]);
});

test("amplitude grid stays within 192px wide and fits its wires", () => {
  for (let n = 1; n <= 10; n++) {
    const l = ampsLayout(n);
    assert.ok(l.width <= 192, `span ${n} width ${l.width}`);
    assert.ok(l.height <= n * 56 - 8, `span ${n} height ${l.height}`);
    assert.equal(l.width, l.cols * l.cell);
    assert.equal(l.rows * l.cols, 2 ** n);
  }
});

test("only wide displays change the cell width", () => {
  assert.equal(densitySide(2), 104);
  assert.equal(displayWidth("Density", 2), 104);
  assert.equal(displayWidth("Amps", 1), ampsLayout(1).width);
  assert.equal(displayWidth("H", 1), null);
  assert.equal(displayWidth("Bloch", 1), null);
});

test("chance display picks box, rows or bars by span", async () => {
  const { chanceLayout } = await import("../display-size.ts");
  assert.equal(chanceLayout(1).mode, "box");
  assert.equal(chanceLayout(2).mode, "rows");
  assert.equal(chanceLayout(3).mode, "rows");
  assert.equal(chanceLayout(4).mode, "bars");
  for (let n = 1; n <= 4; n++) {
    const l = chanceLayout(n);
    assert.equal(l.height, n * 56 - 8);
    assert.equal(l.rows, 2 ** n);
  }
  assert.equal(chanceLayout(2).showPercent, true);
  assert.equal(chanceLayout(3).showPercent, chanceLayout(3).rowHeight >= 14);
});
