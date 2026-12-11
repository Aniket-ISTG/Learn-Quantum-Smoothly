import test from "node:test";
import assert from "node:assert/strict";
import { glyphFor, columnLink } from "../notation-layout.ts";

const g = (gate, span = 1, arg) => (arg === undefined ? { gate, span } : { gate, span, arg });
const glyphs = (column) =>
  column.map((p) => (p === null ? null : glyphFor(p, column)));

test("CNOT: control is a dot, X is a target, link spans both wires", () => {
  const column = [g("Control"), g("X")];
  assert.deepEqual(glyphs(column), ["control", "target"]);
  assert.deepEqual(columnLink(column), { from: 0, to: 1 });
});

test("lone X stays a box and has no link", () => {
  const column = [g("X"), null];
  assert.deepEqual(glyphs(column), ["box", null]);
  assert.equal(columnLink(column), null);
});

test("two swaps draw crosses and a link", () => {
  const column = [g("Swap"), g("Swap")];
  assert.deepEqual(glyphs(column), ["swap", "swap"]);
  assert.deepEqual(columnLink(column), { from: 0, to: 1 });
});

test("one swap has no partner and no link", () => {
  const column = [g("Swap"), null, null];
  assert.deepEqual(glyphs(column), ["swap", null, null]);
  assert.equal(columnLink(column), null);
});

test("control, gap, H: the link crosses the empty wire", () => {
  const column = [g("Control"), null, g("H")];
  assert.deepEqual(glyphs(column), ["control", null, "box"]);
  assert.deepEqual(columnLink(column), { from: 0, to: 2 });
});

test("anti-control with X gives an open dot and a target", () => {
  const column = [g("AntiControl"), g("X")];
  assert.deepEqual(glyphs(column), ["anti-control", "target"]);
  assert.deepEqual(columnLink(column), { from: 0, to: 1 });
});

test("control with Z keeps Z as a box", () => {
  const column = [g("Control"), g("Z")];
  assert.deepEqual(glyphs(column), ["control", "box"]);
  assert.deepEqual(columnLink(column), { from: 0, to: 1 });
});

test("an X below a lone control still becomes a target, above too", () => {
  assert.deepEqual(glyphs([g("X"), g("Control")]), ["target", "control"]);
});

test("Measure is the meter glyph", () => {
  const column = [g("Measure")];
  assert.deepEqual(glyphs(column), ["measure"]);
  assert.equal(columnLink(column), null);
});

test("Bloch and the other displays use the display glyph", () => {
  for (const key of ["Bloch", "Chance", "Amps", "Density"]) {
    const column = [g(key)];
    assert.deepEqual(glyphs(column), ["display"], key);
  }
  assert.equal(columnLink([g("Bloch")]), null);
});

test("Control above a 2-wire QFT links wire 0 to wire 2", () => {
  const column = [g("Control"), g("QFT", 2), null];
  assert.deepEqual(glyphs(column), ["control", "box", null]);
  assert.deepEqual(columnLink(column), { from: 0, to: 2 });
  assert.deepEqual(columnLink([g("Control"), null, g("QFT", 2), null]), { from: 0, to: 3 });
});

test("an empty column has no link", () => {
  assert.equal(columnLink([null, null]), null);
  assert.equal(columnLink([]), null);
});

test("a column of plain gates has no link", () => {
  assert.equal(columnLink([g("H"), g("X"), g("Z")]), null);
});
