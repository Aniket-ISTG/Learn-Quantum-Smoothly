import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { planItemHref } from "../links.ts";

function item(kind, ref) {
  return { id: "d1-i1", kind, ref, title: "t", conceptIds: [], minutes: 10, why: "w", done: false };
}

describe("planItemHref", () => {
  test("lesson links to the lesson", () => {
    assert.equal(planItemHref(item("lesson", "bell-states")), "/learn/bell-states");
  });
  test("quiz links to the module quiz", () => {
    assert.equal(planItemHref(item("quiz", "entanglement")), "/learn/entanglement/quiz");
  });
  test("challenge links to the challenge", () => {
    assert.equal(planItemHref(item("challenge", "make-bell")), "/challenges/make-bell");
  });
  test("review and practice link to the review queue", () => {
    assert.equal(planItemHref(item("review", "review")), "/dashboard#reviews");
    assert.equal(planItemHref(item("practice", "mistakes")), "/dashboard#reviews");
  });
});
