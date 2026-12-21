const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createRouter, matchRoute, rateLimit, requireStore, resetAuthFailures } = require("../lib/router");
const { HttpError, CODES, STATUS } = require("../lib/http");
const { CircuitError } = require("../circuit/errors");
const types = require("../lib/types");

const ok = async (ctx) => ({ status: 200, body: { params: ctx.params, query: ctx.query, body: ctx.body, user: ctx.user && ctx.user.id } });

function routesFor() {
  return [
    { method: "GET", path: "/t/open", auth: "none", handler: ok },
    { method: "GET", path: "/t/item/:id/sub/:sid", auth: "none", handler: ok },
    { method: "POST", path: "/t/echo", auth: "none", handler: ok },
    { method: "POST", path: "/t/small", auth: "none", maxBytes: 10, handler: ok },
    { method: "GET", path: "/t/user", auth: "user", handler: ok },
    { method: "GET", path: "/t/inst", auth: "instructor", handler: ok },
    { method: "GET", path: "/t/limited", auth: "none", rate: 2, handler: ok },
    { method: "GET", path: "/t/ulimited", auth: "user", rate: 1, handler: ok },
    { method: "GET", path: "/t/http", auth: "none", handler: async () => { throw new HttpError("CONFLICT", "dup", { line: 3, bogus: 1 }); } },
    { method: "GET", path: "/t/circuit", auth: "none", handler: async () => { throw new CircuitError("UNKNOWN_GATE", "nope", { col: 1, wire: 2 }); } },
    { method: "GET", path: "/t/boom", auth: "none", handler: async () => { throw new Error("secret-db-password"); } },
    { method: "GET", path: "/t/store", auth: "user", handler: async (ctx) => ({ status: 200, body: { has: !!requireStore(ctx) } }) },
  ];
}

const users = { tok_l: { id: "u1", role: "learner" }, tok_i: { id: "u2", role: "instructor" }, tok_l2: { id: "u3", role: "learner" } };
const authenticate = async (req) => users[(req.headers.authorization || "").replace("Bearer ", "")] || null;

async function serve(deps) {
  const router = createRouter(routesFor(), deps);
  const server = http.createServer(async (req, res) => {
    if (!(await router(req, res))) { res.writeHead(418); res.end("unhandled"); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, close: () => new Promise((r) => server.close(r)) };
}

test("matchRoute: params, method, length", () => {
  const routes = routesFor();
  const m = matchRoute(routes, "GET", "/t/item/a%20b/sub/9");
  assert.deepEqual(m.params, { id: "a b", sid: "9" });
  assert.equal(matchRoute(routes, "POST", "/t/open"), null);
  assert.equal(matchRoute(routes, "GET", "/t/item/1"), null);
});

test("router behaviours", async (t) => {
  const s = await serve({ authenticate, store: null });
  t.after(s.close);
  const get = (p, h) => fetch(s.base + p, { headers: h });

  await t.test("no match returns false", async () => {
    const r = await get("/nothing");
    assert.equal(r.status, 418);
  });
  await t.test("params and query", async () => {
    const r = await get("/t/item/x/sub/y?a=1");
    assert.deepEqual((await r.json()).params, { id: "x", sid: "y" });
    assert.equal(r.headers.get("access-control-allow-origin"), "http://localhost:3000");
  });
  await t.test("OPTIONS preflight", async () => {
    const r = await fetch(s.base + "/t/echo", { method: "OPTIONS" });
    assert.equal(r.status, 204);
    assert.match(r.headers.get("access-control-allow-headers"), /Authorization/);
  });
  await t.test("JSON body", async () => {
    const r = await fetch(s.base + "/t/echo", { method: "POST", body: JSON.stringify({ a: 1 }) });
    assert.deepEqual((await r.json()).body, { a: 1 });
  });
  await t.test("invalid JSON", async () => {
    const r = await fetch(s.base + "/t/echo", { method: "POST", body: "{nope" });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).code, "INVALID_JSON");
  });
  await t.test("body cap", async () => {
    const r = await fetch(s.base + "/t/small", { method: "POST", body: JSON.stringify({ a: "x".repeat(50) }) });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).code, "INVALID_REQUEST");
  });
  await t.test("401 without or with bad token", async () => {
    assert.equal((await get("/t/user")).status, 401);
    const r = await get("/t/user", { authorization: "Bearer bad" });
    assert.equal((await r.json()).code, "UNAUTHORIZED");
  });
  await t.test("user ok, instructor 403 for learner, ok for instructor", async () => {
    assert.equal((await get("/t/user", { authorization: "Bearer tok_l" })).status, 200);
    const r = await get("/t/inst", { authorization: "Bearer tok_l" });
    assert.equal(r.status, 403);
    assert.equal((await r.json()).code, "FORBIDDEN");
    assert.equal((await get("/t/inst", { authorization: "Bearer tok_i" })).status, 200);
  });
  await t.test("authenticate is not called for public routes", async () => {
    let called = 0;
    const s2 = await serve({ authenticate: async () => { called++; return null; } });
    await fetch(s2.base + "/t/open");
    await s2.close();
    assert.equal(called, 0);
  });
  await t.test("rate limit per IP with retryAfterS", async () => {
    assert.equal((await get("/t/limited")).status, 200);
    assert.equal((await get("/t/limited")).status, 200);
    const r = await get("/t/limited");
    assert.equal(r.status, 429);
    const b = await r.json();
    assert.equal(b.code, "RATE_LIMITED");
    assert.ok(b.retryAfterS >= 1);
  });
  await t.test("rate limit is per user", async () => {
    assert.equal((await get("/t/ulimited", { authorization: "Bearer tok_l" })).status, 200);
    assert.equal((await get("/t/ulimited", { authorization: "Bearer tok_l" })).status, 429);
    assert.equal((await get("/t/ulimited", { authorization: "Bearer tok_l2" })).status, 200);
  });
  await t.test("HttpError keeps only allowed extras", async () => {
    const r = await get("/t/http");
    assert.equal(r.status, 409);
    assert.deepEqual(await r.json(), { error: "dup", code: "CONFLICT", line: 3 });
  });
  await t.test("CircuitError mapped", async () => {
    const r = await get("/t/circuit");
    assert.equal(r.status, 422);
    assert.deepEqual(await r.json(), { error: "nope", code: "UNKNOWN_GATE", col: 1, wire: 2 });
  });
  await t.test("plain Error is hidden", async () => {
    const orig = console.error;
    console.error = () => {};
    const r = await get("/t/boom");
    console.error = orig;
    const text = await r.text();
    assert.equal(r.status, 500);
    assert.ok(!text.includes("secret-db-password"));
    assert.deepEqual(JSON.parse(text), { error: "Internal server error.", code: "INTERNAL" });
  });
  await t.test("requireStore gives 503 when no store", async () => {
    const r = await get("/t/store", { authorization: "Bearer tok_l" });
    assert.equal(r.status, 503);
    assert.equal((await r.json()).code, "DATA_NOT_CONFIGURED");
  });
});

test("missing authenticate gives 503 DATA_NOT_CONFIGURED on user routes only", async (t) => {
  const s = await serve({});
  t.after(s.close);
  const r = await fetch(s.base + "/t/user");
  assert.equal(r.status, 503);
  assert.equal((await r.json()).code, "DATA_NOT_CONFIGURED");
  assert.equal((await fetch(s.base + "/t/open")).status, 200);
});

test("X-Forwarded-For only trusted with TRUST_PROXY=1", async (t) => {
  const s = await serve({ authenticate });
  t.after(s.close);
  const hit = (ip) => fetch(s.base + "/t/limited", { headers: { "x-forwarded-for": ip } }).then((r) => r.status);
  rateLimit("ip:reset-guard", 1);
  delete process.env.TRUST_PROXY;
  // untrusted: all share the socket IP, so spoofing does not escape the limit
  const a = [await hit("9.9.9.1"), await hit("9.9.9.2"), await hit("9.9.9.3")];
  assert.ok(a.includes(429));
  process.env.TRUST_PROXY = "1";
  t.after(() => delete process.env.TRUST_PROXY);
  // rightmost entry is the trusted proxy's view; the leftmost is client-controlled
  assert.equal(await hit("7.7.7.1, 1.1.1.1"), 200);
  assert.equal(await hit("7.7.7.2, 1.1.1.1"), 200);
  assert.equal(await hit("7.7.7.3, 1.1.1.1"), 429);
  // a different rightmost entry gets its own bucket
  assert.equal(await hit("7.7.7.1, 2.2.2.2"), 200);
});

test("rateLimit window", () => {
  assert.equal(rateLimit("k-win", 1).ok, true);
  assert.equal(rateLimit("k-win", 1).ok, false);
});

test("constants", () => {
  assert.equal(types.MODULES.length, 12);
  assert.deepEqual(types.MODULES[0], { id: "qubits", title: "Qubits", order: 0 });
  assert.ok(types.LESSON_ID_RE.test("grover/oracle-basics"));
  assert.ok(!types.LESSON_ID_RE.test("nope/x"));
  assert.ok(!types.LESSON_ID_RE.test("grover/Bad_Slug"));
  assert.ok(!types.LESSON_ID_RE.test("grover/" + "a".repeat(120)));
  assert.equal(types.LIMITS.maxShots, 8192);
  assert.equal(types.GRADER_VERSION, "2026-12-11.1");
  assert.equal(STATUS.RATE_LIMITED, 429);
  assert.equal(CODES.TIMEOUT, "TIMEOUT");
});

test("a handler that returns nothing and writes nothing gets 500 INTERNAL and is logged with its path", async (t) => {
  const routes = [
    { method: "GET", path: "/t/silent", auth: "none", handler: async () => {} },
    { method: "GET", path: "/t/self", auth: "none", handler: async ({ req }) => { req.res.writeHead(204); req.res.end(); } },
  ];
  const router = createRouter(routes, {});
  const server = http.createServer(async (req, res) => { req.res = res; await router(req, res); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const logged = [];
  const orig = console.error;
  console.error = (...a) => logged.push(a.join(" "));
  try {
    const r = await fetch(base + "/t/silent");
    assert.equal(r.status, 500);
    assert.equal((await r.json()).code, "INTERNAL");
    assert.ok(logged.some((l) => l.includes("/t/silent")));
    assert.equal((await fetch(base + "/t/self")).status, 204);
  } finally {
    console.error = orig;
  }
});

test("failed-auth throttle: 30 per minute per IP, then 429 before authenticate; 503 does not count", async (t) => {
  resetAuthFailures();
  t.after(resetAuthFailures);
  let calls = 0;
  let mode = "reject";
  const deps = {
    authenticate: async () => {
      calls++;
      if (mode === "outage") throw new HttpError(CODES.AUTH_UNAVAILABLE, "down");
      return null;
    },
  };
  const s = await serve(deps);
  t.after(s.close);
  const bearer = { authorization: "Bearer junk" };
  mode = "outage";
  for (let i = 0; i < 35; i++) assert.equal((await fetch(s.base + "/t/user", { headers: bearer })).status, 503);
  mode = "reject";
  for (let i = 0; i < 30; i++) assert.equal((await fetch(s.base + "/t/user", { headers: bearer })).status, 401);
  const before = calls;
  const r = await fetch(s.base + "/t/user", { headers: bearer });
  assert.equal(r.status, 429);
  assert.equal((await r.json()).code, "RATE_LIMITED");
  assert.equal(calls, before);
  // no bearer token: not throttled by this limiter
  assert.equal((await fetch(s.base + "/t/user")).status, 401);
});
