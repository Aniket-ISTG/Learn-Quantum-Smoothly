import test from "node:test";
import assert from "node:assert/strict";
import { parseIpynb, joinCells, splitCells, locateLine, detectFramework } from "../ipynb.ts";

const nb = (cells, nbformat = 4) => JSON.stringify({ nbformat, nbformat_minor: 5, metadata: {}, cells });
const code = (source) => ({ cell_type: "code", metadata: {}, outputs: [], execution_count: null, source });

const fixture = nb([
  code(["%matplotlib inline\n", "from qiskit import QuantumCircuit\n", "qc = QuantumCircuit(2)"]),
  { cell_type: "markdown", metadata: {}, source: "# Notes" },
  code("qc.h(0)\nqc.cx(0, 1)\nprint(qc)"),
  code(["!pip install foo\n", "print('done')"]),
]);

test("parses a 3-cell notebook, skipping markdown and magics", () => {
  const r = parseIpynb(fixture, "bell.ipynb");
  assert.equal(r.ok, true);
  const n = r.notebook;
  assert.equal(n.name, "bell.ipynb");
  assert.equal(n.cells.length, 3);
  assert.equal(n.cells[0].split("\n")[0], "# skipped: %matplotlib inline");
  assert.equal(n.cells[2].split("\n")[0], "# skipped: !pip install foo");
  assert.deepEqual(n.skipped, { markdown: 1, raw: 0, magics: 2 });
  assert.equal(n.framework, "qiskit");
});

test("join then split round trips", () => {
  const cells = ["a = 1\nb = 2", "c = 3", "d = 4\n\ne = 5"];
  const text = joinCells(cells);
  assert.ok(text.startsWith("# %% [cell 1]\na = 1"));
  assert.deepEqual(splitCells(text), cells);
});

test("text without markers is one cell", () => {
  assert.deepEqual(splitCells("import cirq\nprint(1)"), ["import cirq\nprint(1)"]);
});

test("locateLine maps a script line in cell 2 to the editor line", () => {
  const cells = ["a = 1\nb = 2", "c = 3\nd = 4\ne = 5", "f = 6"];
  const text = joinCells(cells);
  // backend script: cell 1 lines 1-2, marker line 3, cell 2 starts line 4, cell 3 marker line 7
  const offsets = [1, 4, 8];
  const hit = locateLine(text, offsets, 6);
  assert.deepEqual(hit && { cell: hit.cell, cellLine: hit.cellLine }, { cell: 2, cellLine: 3 });
  assert.equal(text.split("\n")[hit.editorLine - 1], "e = 5");
  assert.equal(locateLine(text, null, 6), null);
  assert.equal(locateLine(text, offsets, 0), null);
});

test("invalid JSON and nbformat 3 give errors", () => {
  const bad = parseIpynb("{nope", "x.ipynb");
  assert.equal(bad.ok, false);
  assert.equal(typeof bad.error, "string");
  const old = parseIpynb(nb([code("x=1")], 3), "x.ipynb");
  assert.equal(old.ok, false);
  assert.match(old.error, /nbformat/);
});

test("limits: no code, too many cells, too large", () => {
  assert.equal(parseIpynb(nb([{ cell_type: "markdown", source: "hi" }]), "x").ok, false);
  const many = Array.from({ length: 51 }, (_, i) => code(`x = ${i}`));
  assert.equal(parseIpynb(nb(many), "x").ok, false);
  assert.equal(parseIpynb(nb([code("x = '" + "a".repeat(100001) + "'")]), "x").ok, false);
});

test("detectFramework reads imports", () => {
  assert.equal(detectFramework(["import pennylane as qml"]), "pennylane");
  assert.equal(detectFramework(["x = 1", "from cirq import Circuit"]), "cirq");
  assert.equal(detectFramework(["import numpy"]), null);
});
