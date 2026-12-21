import test from "node:test";
import assert from "node:assert/strict";
import { layoutSkillMap, prerequisitesOf, groupByModule } from "../layout.ts";

// ids, modules and edges copied from .ccgu/plan/backend.md "Concept taxonomy"
const CONCEPTS = [
  { id: "qubit-state", moduleId: "qubits", prereqs: [] },
  { id: "dirac-notation", moduleId: "qubits", prereqs: ["qubit-state"] },
  { id: "bloch-sphere", moduleId: "qubits", prereqs: ["qubit-state"] },
  { id: "pauli-gates", moduleId: "gates", prereqs: ["qubit-state"] },
  { id: "phase-gates", moduleId: "gates", prereqs: ["pauli-gates", "bloch-sphere"] },
  { id: "rotation-gates", moduleId: "gates", prereqs: ["bloch-sphere", "pauli-gates"] },
  { id: "hadamard", moduleId: "superposition", prereqs: ["pauli-gates"] },
  { id: "multi-qubit-states", moduleId: "superposition", prereqs: ["hadamard", "dirac-notation"] },
  { id: "interference", moduleId: "superposition", prereqs: ["hadamard", "phase-gates"] },
  { id: "born-rule", moduleId: "measurement", prereqs: ["qubit-state"] },
  { id: "shots-statistics", moduleId: "measurement", prereqs: ["born-rule"] },
  { id: "measurement-bases", moduleId: "measurement", prereqs: ["born-rule", "hadamard"] },
  { id: "tensor-products", moduleId: "entanglement", prereqs: ["multi-qubit-states"] },
  { id: "cnot", moduleId: "entanglement", prereqs: ["tensor-products", "pauli-gates"] },
  { id: "bell-states", moduleId: "entanglement", prereqs: ["cnot", "hadamard"] },
  { id: "ghz-states", moduleId: "entanglement", prereqs: ["bell-states"] },
  { id: "oracles", moduleId: "deutsch-jozsa", prereqs: ["cnot"] },
  { id: "phase-kickback", moduleId: "deutsch-jozsa", prereqs: ["oracles", "interference"] },
  { id: "deutsch-jozsa", moduleId: "deutsch-jozsa", prereqs: ["phase-kickback"] },
  { id: "bernstein-vazirani", moduleId: "bernstein-vazirani", prereqs: ["phase-kickback"] },
  { id: "amplitude-amplification", moduleId: "grover", prereqs: ["interference", "oracles"] },
  { id: "grover-iterations", moduleId: "grover", prereqs: ["amplitude-amplification"] },
  { id: "fourier-transform", moduleId: "qft", prereqs: ["phase-gates", "multi-qubit-states"] },
  { id: "qft-circuit", moduleId: "qft", prereqs: ["fourier-transform", "cnot"] },
  { id: "phase-estimation", moduleId: "qpe", prereqs: ["qft-circuit", "phase-kickback"] },
  { id: "qpe-precision", moduleId: "qpe", prereqs: ["phase-estimation", "shots-statistics"] },
  { id: "maxcut-cost", moduleId: "qaoa", prereqs: ["rotation-gates", "cnot", "born-rule"] },
  { id: "qaoa-layers", moduleId: "qaoa", prereqs: ["maxcut-cost"] },
  { id: "variational-principle", moduleId: "vqe", prereqs: ["born-rule", "rotation-gates"] },
  { id: "ansatz-optimizer", moduleId: "vqe", prereqs: ["variational-principle", "cnot"] },
];
const MODULES = ["qubits", "gates", "superposition", "measurement", "entanglement", "deutsch-jozsa", "bernstein-vazirani", "grover", "qft", "qpe", "qaoa", "vqe"];
const NODES = CONCEPTS.map((c) => ({ id: c.id }));
const EDGES = CONCEPTS.flatMap((c) => c.prereqs.map((p) => ({ from: p, to: c.id })));

test("fixture has 30 concepts", () => {
  assert.equal(CONCEPTS.length, 30);
});

test("every node gets a box of the default size", () => {
  const out = layoutSkillMap(NODES, EDGES);
  assert.equal(out.nodes.length, 30);
  for (const n of NODES) {
    const box = out.nodes.find((b) => b.id === n.id);
    assert.ok(box, n.id);
    assert.equal(box.w, 168);
    assert.equal(box.h, 56);
    assert.ok(box.x >= 0 && box.y >= 0, `${n.id} inside the canvas`);
    assert.ok(box.x + box.w <= out.width && box.y + box.h <= out.height);
  }
});

test("no two boxes overlap", () => {
  const { nodes } = layoutSkillMap(NODES, EDGES);
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const apart =
        a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.ok(apart, `${a.id} overlaps ${b.id}`);
    }
  }
});

test("every edge has at least two points", () => {
  const out = layoutSkillMap(NODES, EDGES);
  assert.equal(out.edges.length, EDGES.length);
  for (const e of out.edges) {
    assert.ok(e.points.length >= 2, `${e.from} -> ${e.to}`);
  }
});

test("rankdir LR puts a prerequisite left of its dependent", () => {
  const { nodes } = layoutSkillMap(NODES, EDGES);
  const at = (id) => nodes.find((n) => n.id === id);
  for (const e of EDGES) assert.ok(at(e.from).x < at(e.to).x, `${e.from} -> ${e.to}`);
});

test("honours nodeW, nodeH and TB", () => {
  const { nodes } = layoutSkillMap(NODES, EDGES, { nodeW: 100, nodeH: 40, rankdir: "TB" });
  assert.equal(nodes[0].w, 100);
  assert.equal(nodes[0].h, 40);
  const at = (id) => nodes.find((n) => n.id === id);
  assert.ok(at("qubit-state").y < at("dirac-notation").y);
});

test("empty input gives an empty layout", () => {
  assert.deepEqual(layoutSkillMap([], []), { width: 0, height: 0, nodes: [], edges: [] });
});

test("prerequisitesOf is transitive and excludes unrelated concepts", () => {
  const pre = prerequisitesOf("phase-estimation", EDGES);
  for (const id of ["qft-circuit", "phase-kickback", "cnot", "qubit-state"]) {
    assert.ok(pre.has(id), id);
  }
  assert.ok(!pre.has("grover-iterations"));
  assert.ok(!pre.has("phase-estimation"));
  assert.equal(prerequisitesOf("qubit-state", EDGES).size, 0);
});

test("prerequisitesOf survives a cycle", () => {
  const pre = prerequisitesOf("a", [
    { from: "b", to: "a" },
    { from: "a", to: "b" },
  ]);
  assert.deepEqual([...pre], ["b"]);
});

test("groupByModule follows the given order and keeps item order", () => {
  const groups = groupByModule(CONCEPTS, MODULES);
  assert.deepEqual(groups.map((g) => g.moduleId), MODULES);
  assert.equal(groups.reduce((n, g) => n + g.items.length, 0), 30);
  assert.deepEqual(groups[0].items.map((c) => c.id), ["qubit-state", "dirac-notation", "bloch-sphere"]);
});

test("groupByModule drops empty modules and appends unknown ones last", () => {
  const groups = groupByModule(
    [{ moduleId: "x" }, { moduleId: "b" }, { moduleId: "a" }],
    ["a", "b", "c"],
  );
  assert.deepEqual(groups.map((g) => g.moduleId), ["a", "b", "x"]);
});
