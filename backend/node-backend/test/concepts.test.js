"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const types = require("../lib/types");
const c = require("../content/concepts");

// Contract regex (contracts.md): lowercase words joined by single hyphens, max 48.
const CONCEPT_ID_RE = types.CONCEPT_ID_RE || /^(?=.{1,48}$)[a-z0-9]+(-[a-z0-9]+)*$/;

const lessonsDir = path.join(__dirname, "..", "..", "..", "frontend", "content", "lessons");

function frontendLessonIds() {
  const ids = [];
  for (const file of fs.readdirSync(lessonsDir).filter((f) => f.endsWith(".ts"))) {
    const src = fs.readFileSync(path.join(lessonsDir, file), "utf8");
    for (const m of src.matchAll(/^ {4}id: "([a-z0-9-]+\/[a-z0-9-]+)",/gm)) ids.push(m[1]);
  }
  return ids;
}

test("there are 30 concepts with valid, unique ids", () => {
  assert.equal(c.CONCEPTS.length, 30);
  assert.equal(new Set(c.CONCEPT_IDS).size, 30);
  for (const id of c.CONCEPT_IDS) assert.match(id, CONCEPT_ID_RE);
  assert.deepEqual(c.CONCEPT_IDS, c.CONCEPTS.map((x) => x.id));
});

test("every concept has title, summary, module, lessons and prereqs", () => {
  for (const x of c.CONCEPTS) {
    assert.ok(x.title && x.summary, x.id);
    assert.ok(types.MODULE_IDS.includes(x.moduleId), x.id);
    assert.ok(x.lessonIds.length >= 1, x.id);
    for (const l of x.lessonIds) {
      assert.ok(c.lessonById(l), `${x.id}: unknown lesson ${l}`);
      assert.ok(l.startsWith(`${x.moduleId}/`), `${x.id}: lesson ${l} outside module`);
    }
    assert.ok(!/[.]$/.test(x.title), `${x.id}: title ends with a period`);
  }
});

test("every prereq exists and the graph is acyclic", () => {
  for (const x of c.CONCEPTS) for (const p of x.prereqs) assert.ok(c.isConceptId(p), `${x.id} <- ${p}`);
  // Kahn's algorithm
  const indeg = new Map(c.CONCEPTS.map((x) => [x.id, x.prereqs.length]));
  const queue = [...indeg].filter(([, n]) => n === 0).map(([id]) => id);
  let seen = 0;
  while (queue.length) {
    const id = queue.shift();
    seen++;
    for (const x of c.CONCEPTS) if (x.prereqs.includes(id)) {
      indeg.set(x.id, indeg.get(x.id) - 1);
      if (indeg.get(x.id) === 0) queue.push(x.id);
    }
  }
  assert.equal(seen, 30, "cycle detected");
});

test("PREREQ_EDGES matches prereqs", () => {
  const fromPrereqs = c.CONCEPTS.flatMap((x) => x.prereqs.map((p) => `${p}>${x.id}`)).sort();
  assert.deepEqual(c.PREREQ_EDGES.map((e) => `${e.from}>${e.to}`).sort(), fromPrereqs);
  assert.equal(c.PREREQ_EDGES.length, 46);
});

test("LESSONS has 31 entries equal to the frontend lesson ids", () => {
  assert.equal(c.LESSONS.length, 31);
  assert.deepEqual([...c.LESSONS.map((l) => l.id)].sort(), frontendLessonIds().sort());
  for (const l of c.LESSONS) {
    assert.match(l.id, types.LESSON_ID_RE);
    assert.equal(l.moduleId, l.id.split("/")[0]);
    assert.ok(l.title);
  }
});

test("LESSON titles equal the frontend titles", () => {
  const titles = {};
  for (const file of fs.readdirSync(lessonsDir).filter((f) => f.endsWith(".ts"))) {
    const src = fs.readFileSync(path.join(lessonsDir, file), "utf8");
    for (const m of src.matchAll(/^ {4}id: "([a-z0-9-]+\/[a-z0-9-]+)",\n(?:.*\n){0,3}? {4}title: "([^"]+)",/gm)) titles[m[1]] = m[2];
  }
  for (const l of c.LESSONS) assert.equal(l.title, titles[l.id], l.id);
});

test("every lesson is covered by at least one concept", () => {
  for (const l of c.LESSONS) assert.ok(c.conceptsForLesson(l.id).length >= 1, l.id);
});

test("helpers", () => {
  assert.equal(c.conceptById("cnot").moduleId, "entanglement");
  assert.equal(c.conceptById("nope"), null);
  assert.equal(c.lessonById("qft/circuit").title, "The QFT circuit");
  assert.equal(c.lessonById("nope/x"), null);
  assert.equal(c.isConceptId("hadamard"), true);
  assert.equal(c.isConceptId("Hadamard"), false);
  assert.equal(c.isConceptId(5), false);
  assert.deepEqual(c.ancestors("qubit-state"), []);
  const a = c.ancestors("bell-states");
  for (const id of ["cnot", "hadamard", "tensor-products", "pauli-gates", "multi-qubit-states", "dirac-notation", "qubit-state"]) assert.ok(a.includes(id), id);
  assert.ok(!a.includes("bell-states"));
  assert.equal(new Set(a).size, a.length);
  assert.deepEqual(c.conceptsForLesson("entanglement/cnot-and-bell").sort(), ["bell-states", "cnot"]);
  assert.deepEqual(c.conceptsForLesson("nope/x"), []);
});

test("exports are frozen", () => {
  assert.ok(Object.isFrozen(c.CONCEPTS) && Object.isFrozen(c.LESSONS) && Object.isFrozen(c.CONCEPT_IDS));
});
