import { test } from "node:test";
import assert from "node:assert/strict";
import { poseFor } from "../pose.ts";

const MOODS = ["idle", "listening", "thinking", "happy", "concerned", "celebrating"];

test("six moods give six distinct poses", () => {
  const keys = new Set(MOODS.map((m) => JSON.stringify(poseFor(m))));
  assert.equal(keys.size, 6);
});

test("arrow angles sit in [0, 360)", () => {
  for (const m of MOODS) {
    const { arrowDeg } = poseFor(m);
    assert.ok(arrowDeg >= 0 && arrowDeg < 360, m);
  }
});

test("only open-eye moods blink", () => {
  for (const m of MOODS) {
    const p = poseFor(m);
    assert.equal(p.blink, p.eyes === "open", m);
  }
  assert.deepEqual(MOODS.filter((m) => poseFor(m).blink), ["idle", "listening", "concerned"]);
});

test("plan values for angle, brows and ticks", () => {
  assert.equal(poseFor("idle").arrowDeg, 0);
  assert.equal(poseFor("listening").arrowDeg, 30);
  assert.equal(poseFor("thinking").arrowDeg, 90);
  assert.equal(poseFor("thinking").eyes, "raised");
  assert.equal(poseFor("concerned").arrowDeg, 150);
  assert.equal(poseFor("concerned").brows, true);
  assert.equal(poseFor("celebrating").ticks, true);
  assert.equal(poseFor("happy").ticks, false);
  assert.equal(poseFor("happy").eyes, "arc");
});
