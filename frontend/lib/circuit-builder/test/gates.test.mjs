import test from "node:test";
import assert from "node:assert/strict";
import { GATES, quirkIdFor, parseQuirkId } from "../gates.ts";

test("every gate round-trips at min and max span", () => {
  for (const def of Object.values(GATES)) {
    for (const span of new Set([def.minSpan, def.maxSpan])) {
      const id = quirkIdFor({ gate: def.key, span });
      assert.deepEqual(
        parseQuirkId(id),
        { gate: def.key, span },
        `${def.key} span ${span} via ${id}`,
      );
    }
  }
});

test("exact Quirk IDs", () => {
  assert.equal(quirkIdFor({ gate: "S", span: 1 }), "Z^½");
  assert.equal(quirkIdFor({ gate: "Tdg", span: 1 }), "Z^-¼");
  assert.equal(quirkIdFor({ gate: "QFTdg", span: 3 }), "QFT†3");
  assert.equal(quirkIdFor({ gate: "Chance", span: 1 }), "Chance");
  assert.equal(quirkIdFor({ gate: "Density", span: 2 }), "Density2");
});

test("unknown or out-of-range IDs parse to null", () => {
  assert.equal(parseQuirkId("Nope"), null);
  assert.equal(parseQuirkId("Density9"), null);
  assert.equal(parseQuirkId("QFT11"), null);
});
