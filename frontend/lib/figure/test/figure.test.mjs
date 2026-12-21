import test from "node:test";
import assert from "node:assert/strict";
import { FIGURE_COLOURS, layoutFigure, layoutQuirk } from "../layout.ts";
import { figureToSvg } from "../svg.ts";

const bell = { cols: [["H"], ["•", "X"]] };

const vertical = (m) => m.prims.filter((p) => p.k === "line" && p.x1 === p.x2);
const diagonal = (m) => m.prims.filter((p) => p.k === "line" && p.x1 !== p.x2 && p.y1 !== p.y2);
const circles = (m, r) => m.prims.filter((p) => p.k === "circle" && p.r === r);
const texts = (m) => m.prims.filter((p) => p.k === "text").map((p) => p.s);

test("Bell: one filled control, one target circle with a cross, one link, text H", () => {
  const m = layoutQuirk(bell);
  assert.ok(!("error" in m));
  const dots = circles(m, 4);
  assert.equal(dots.length, 1);
  assert.equal(dots[0].fill, "ink");
  const targets = circles(m, 14);
  assert.equal(targets.length, 1);
  const t = targets[0];
  const cross = m.prims.filter(
    (p) =>
      p.k === "line" &&
      ((p.y1 === p.y2 && p.y1 === t.cy && Math.abs(p.x2 - p.x1) === 28) ||
        (p.x1 === p.x2 && p.x1 === t.cx && Math.abs(p.y2 - p.y1) === 28)),
  );
  assert.equal(cross.length, 2);
  const links = vertical(m).filter((p) => Math.abs(p.y2 - p.y1) >= 48);
  assert.equal(links.length, 1);
  assert.deepEqual(texts(m).filter((s) => s === "H"), ["H"]);
});

test("swap draws two crosses", () => {
  const m = layoutQuirk({ cols: [["Swap", "Swap"]] });
  assert.ok(!("error" in m));
  assert.equal(diagonal(m).length, 4);
  assert.equal(vertical(m).filter((p) => Math.abs(p.y2 - p.y1) >= 48).length, 1);
});

test("a measure adds the double classical wire", () => {
  const plain = layoutQuirk({ cols: [["H"], [1], [1]] });
  const measured = layoutQuirk({ cols: [["H"], ["Measure"], [1]] });
  const wires = (m) => m.prims.filter((p) => p.k === "line" && p.y1 === p.y2 && p.x2 - p.x1 > 40);
  assert.ok(wires(measured).length > wires(plain).length);
  const paths = measured.prims.filter((p) => p.k === "path");
  assert.equal(paths.length, 2);
  const y0 = wires(plain)[0].y1;
  const ys = new Set(wires(measured).filter((p) => p.y1 !== y0 && Math.abs(p.y1 - y0) < 4).map((p) => p.y1));
  assert.equal(ys.size, 2);
  const [a, b] = [...ys];
  assert.equal(Math.abs(a - b), 3);
});

test("display gates are dashed boxes with a short label", () => {
  const m = layoutQuirk({ cols: [["Chance"]] });
  const box = m.prims.find((p) => p.k === "rect" && p.dash);
  assert.ok(box);
  assert.ok(texts(m).includes("%"));
});

test("anti-control is an open dot, args print under the label", () => {
  const m = layoutQuirk({ cols: [["◦", { id: "Rzft", arg: "pi/2" }]] });
  assert.ok(!("error" in m));
  assert.equal(circles(m, 4)[0].fill, "card");
  assert.ok(texts(m).includes("pi/2"));
});

test("text is escaped in the SVG", () => {
  const m = layoutQuirk({ cols: [[{ id: "Rzft", arg: "<a&b>" }]] });
  const svg = figureToSvg(m, { title: 'Bell "pair" <1> & more' });
  assert.ok(svg.includes("&lt;a&amp;b&gt;"));
  assert.ok(svg.includes("<title>Bell &quot;pair&quot; &lt;1&gt; &amp; more</title>"));
  assert.ok(!svg.includes("<a&b>"));
});

test("width and height are integers and the SVG is standalone", () => {
  for (const q of [{ cols: [] }, bell, { cols: [["H", "H", "H"], ["Chance"]] }]) {
    const m = layoutQuirk(q);
    assert.ok(Number.isInteger(m.width) && Number.isInteger(m.height));
    const svg = figureToSvg(m);
    assert.match(svg, /^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.ok(svg.includes(`width="${m.width}"`));
    assert.ok(svg.includes(`height="${m.height}"`));
    assert.ok(svg.includes(`viewBox="0 0 ${m.width} ${m.height}"`));
    assert.ok(svg.includes("<title>"));
    assert.ok(!svg.includes("foreignObject"));
  }
});

test("markers are numbered accent circles at the cell's top right", () => {
  const m = layoutQuirk(bell, 2, { markers: [{ col: 1, wire: 0, label: "1" }] });
  const cell = m.cells.find((c) => c.col === 1 && c.wire === 0);
  const dot = m.prims.find((p) => p.k === "circle" && p.fill === "accent");
  assert.ok(dot && cell);
  assert.ok(dot.cx > cell.x + cell.w / 2 && dot.cy < cell.y + cell.h / 2);
  assert.ok(texts(m).includes("1"));
});

test("wire labels can be turned off and wire 0 is on top", () => {
  const withLabels = layoutQuirk(bell);
  const without = layoutQuirk(bell, 2, { wireLabels: false });
  assert.ok(texts(withLabels).includes("q0") && texts(withLabels).includes("q1"));
  assert.ok(!texts(without).includes("q0"));
  assert.ok(without.width < withLabels.width);
  const q0 = withLabels.prims.find((p) => p.k === "text" && p.s === "q0");
  const q1 = withLabels.prims.find((p) => p.k === "text" && p.s === "q1");
  assert.ok(q0.y < q1.y);
  assert.equal(q0.anchor, "end");
});

test("the qubits argument adds wires", () => {
  const m = layoutQuirk({ cols: [["H"]] }, 4);
  assert.ok(texts(m).includes("q3"));
});

test("an invalid Quirk circuit returns an error", () => {
  const r = layoutQuirk({ cols: [["NotAGate"]] });
  assert.ok("error" in r);
  assert.equal(typeof r.error, "string");
});

test("colours are literal hex", () => {
  assert.equal(FIGURE_COLOURS.ink, "#1c1917");
  assert.equal(FIGURE_COLOURS.accent, "#1d4ed8");
  assert.ok(layoutFigure({ qubits: 1, init: [0], columns: [] }).width > 0);
});
