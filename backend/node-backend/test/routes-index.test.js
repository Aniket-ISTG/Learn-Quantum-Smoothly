const test = require("node:test");
const assert = require("node:assert/strict");
const { allRoutes } = require("../routes");

// Contracts.md "Backend · Run 04 additions": method, path, auth.
const RUN04 = [
  ["GET", "/api/concepts", "none"],
  ["GET", "/api/skill-map", "user"],
  ["GET", "/api/reviews", "user"],
  ["POST", "/api/practice", "user"],
  ["GET", "/api/practice", "user"],
  ["GET", "/api/practice/:id", "user"],
  ["POST", "/api/practice/:id/answers", "user"],
  ["GET", "/api/me/settings", "user"],
  ["PUT", "/api/me/settings", "user"],
  ["GET", "/api/companion/state", "user"],
  ["POST", "/api/ai/study-plan", "user"],
  ["GET", "/api/study-plan", "user"],
  ["POST", "/api/ai/generate-code", "user"],
  ["POST", "/api/shares", "user"],
  ["GET", "/api/shares", "user"],
  ["GET", "/api/shares/:token", "none"],
  ["DELETE", "/api/shares/:token", "user"],
  ["GET", "/api/shares/:token/comments", "user"],
  ["POST", "/api/shares/:token/comments", "user"],
  ["DELETE", "/api/comments/:id", "user"],
  ["GET", "/api/classes/:id/posts", "user"],
  ["POST", "/api/classes/:id/posts", "instructor"],
  ["DELETE", "/api/classes/:id/posts/:postId", "instructor"],
  ["POST", "/api/rooms", "user"],
  ["GET", "/api/rooms", "user"],
  ["GET", "/api/rooms/:id", "user"],
  ["POST", "/api/rooms/join", "user"],
  ["PUT", "/api/rooms/:id/snapshot", "user"],
  ["DELETE", "/api/rooms/:id/members/:userId", "user"],
];

for (const [method, path, auth] of RUN04) {
  test(`${method} ${path} registered once with auth ${auth}`, () => {
    const hits = allRoutes.filter((r) => r.method === method && r.path === path);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].auth, auth);
  });
}

test("no two routes collide, including param-shaped paths", () => {
  const shape = (r) => `${r.method} ${r.path.replace(/:[^/]+/g, ":")}`;
  const seen = new Map();
  for (const r of allRoutes) {
    const k = shape(r);
    assert.ok(!seen.has(k), `collision: ${r.method} ${r.path} vs ${seen.get(k)}`);
    seen.set(k, `${r.method} ${r.path}`);
  }
});

test("literal paths are not shadowed by an earlier param route", () => {
  const parts = (p) => p.split("/").filter(Boolean);
  allRoutes.forEach((r, i) => {
    if (r.path.includes(":")) return;
    for (const earlier of allRoutes.slice(0, i)) {
      if (earlier.method !== r.method) continue;
      const a = parts(earlier.path);
      const b = parts(r.path);
      if (a.length !== b.length) continue;
      const shadows = a.every((seg, j) => seg.startsWith(":") || seg === b[j]);
      assert.ok(!shadows, `${earlier.method} ${earlier.path} shadows ${r.path}`);
    }
  });
});
