import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { bubbleCandidates, placeBubble } from "../placement.ts";

const viewport = { w: 1200, h: 800 };
const size = { w: 320, h: 120 };

describe("bubbleCandidates", () => {
  test("order is under launcher, bottom-right, bottom-left", () => {
    const c = bubbleCandidates(viewport, size);
    assert.deepEqual(c, [
      { x: 864, y: 56, w: 320, h: 120 },
      { x: 864, y: 664, w: 320, h: 120 },
      { x: 16, y: 664, w: 320, h: 120 },
    ]);
  });

  test("a narrow viewport keeps candidates on screen", () => {
    const c = bubbleCandidates({ w: 300, h: 600 }, { w: 400, h: 100 });
    for (const r of c) {
      assert.ok(r.w <= 300 - 16);
      assert.ok(r.x >= 0);
      assert.ok(r.x + r.w <= 300);
    }
  });
});

describe("placeBubble", () => {
  const cands = bubbleCandidates(viewport, size);

  test("no avoid rects gives the first candidate", () => {
    assert.deepEqual(placeBubble(cands, []), cands[0]);
  });

  test("skips a candidate that overlaps an avoid rect", () => {
    const avoid = [{ x: 900, y: 60, w: 100, h: 50 }];
    assert.deepEqual(placeBubble(cands, avoid), cands[1]);
  });

  test("a rect within the margin counts as a collision", () => {
    const first = cands[0];
    const avoid = [{ x: first.x, y: first.y + first.h + 4, w: 50, h: 50 }];
    assert.deepEqual(placeBubble(cands, avoid), cands[1]);
    assert.deepEqual(placeBubble(cands, avoid, 0), cands[0]);
  });

  test("a rect touching an edge outside the margin does not collide", () => {
    const first = cands[0];
    const avoid = [{ x: first.x, y: first.y + first.h + 8, w: 50, h: 50 }];
    assert.deepEqual(placeBubble(cands, avoid), cands[0]);
  });

  test("returns null when every candidate collides", () => {
    const avoid = [{ x: 0, y: 0, w: 1200, h: 800 }];
    assert.equal(placeBubble(cands, avoid), null);
  });

  test("returns null with no candidates", () => {
    assert.equal(placeBubble([], []), null);
  });
});
