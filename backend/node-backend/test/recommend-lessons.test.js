const test = require("node:test");
const assert = require("node:assert/strict");
const { recommend } = require("../ai/recommend");

const analytics = { modules: [], totals: {}, weakModules: [], nextModule: "qubits" };

async function lessonIdFor(moduleId, lessonId) {
  const gen = async () => ({ summary: "S", recommendations: [{ moduleId, lessonId, title: "T", reason: "r", priority: "high", action: "a" }] });
  const out = await recommend(analytics, {}, gen);
  assert.equal(out.source, "ai");
  return out.recommendations[0].lessonId;
}

test("path-traversal lesson id is nulled", async () => {
  assert.equal(await lessonIdFor("qubits", "qubits/../../logout?x="), null);
});

test("made-up slug in a real module is nulled", async () => {
  assert.equal(await lessonIdFor("qubits", "qubits/made-up-slug"), null);
});

test("real id under the wrong module is nulled", async () => {
  assert.equal(await lessonIdFor("gates", "qubits/bits-and-qubits"), null);
});

test("real id is kept", async () => {
  assert.equal(await lessonIdFor("qubits", "qubits/bits-and-qubits"), "qubits/bits-and-qubits");
});
