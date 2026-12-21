import { test, afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { request, setTokenProvider, ApiError, resetDataCheck, errorMessage } from "../client.ts";
import { api, parseSseLines } from "../index.ts";

const realFetch = globalThis.fetch;
let calls;

beforeEach(() => {
  calls = [];
  setTokenProvider(async () => "tok123");
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function stub(status, body) {
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  };
}

test("bearer header only on auth routes", async () => {
  const data = () => calls.filter((c) => !c.url.endsWith("/health"));
  stub(200, { quizzes: [] });
  await api.quizzes.list();
  assert.equal(data()[0].init.headers.Authorization, undefined);
  calls.length = 0;
  stub(200, { user: {} });
  await api.me();
  assert.equal(data()[0].init.headers.Authorization, "Bearer tok123");
});

test("data routes are skipped when /health says data is not configured", async () => {
  resetDataCheck();
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const body = String(url).endsWith("/health") ? { status: "ok", dataConfigured: false } : { lessons: [] };
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  await assert.rejects(api.progress.list(), (e) => e instanceof ApiError && e.code === "DATA_NOT_CONFIGURED" && e.status === 503);
  await assert.rejects(api.me(), (e) => e.code === "DATA_NOT_CONFIGURED");
  assert.deepEqual(calls.map((c) => new URL(c.url).pathname), ["/health"]);
  stub(200, { quizzes: [] });
  await api.quizzes.list();
  assert.ok(calls.some((c) => c.url.endsWith("/api/quizzes")), "non-data routes still go out");
  resetDataCheck();
});

test("401 without token makes no fetch", async () => {
  setTokenProvider(async () => null);
  stub(200, {});
  await assert.rejects(api.progress.list(), (e) => e instanceof ApiError && e.status === 401 && e.code === "UNAUTHORIZED");
  assert.equal(calls.length, 0);
});

test("ErrorBody maps line and retryAfterS", async () => {
  stub(422, { error: "bad", code: "INVALID_QASM", line: 3 });
  await assert.rejects(api.circuit.import({ qasm: "x" }), (e) => e.code === "INVALID_QASM" && e.line === 3 && e.kind === "http");
  stub(429, { error: "slow", code: "RATE_LIMITED", retryAfterS: 7 });
  await assert.rejects(api.me(), (e) => e.code === "RATE_LIMITED" && e.retryAfterS === 7 && e.status === 429);
});

test("timeout gives kind timeout", async () => {
  globalThis.fetch = (url, init) =>
    new Promise((_, reject) => {
      init.signal.addEventListener("abort", () => reject(Object.assign(new Error("a"), { name: "AbortError" })));
    });
  await assert.rejects(request("/x", { timeoutMs: 20 }), (e) => e instanceof ApiError && e.kind === "timeout");
});

test("caller abort is rethrown as is", async () => {
  globalThis.fetch = (url, init) =>
    new Promise((_, reject) => {
      const fail = () => reject(Object.assign(new Error("a"), { name: "AbortError" }));
      if (init.signal.aborted) fail();
      else init.signal.addEventListener("abort", fail);
    });
  const ctrl = new AbortController();
  const p = request("/x", { signal: ctrl.signal });
  ctrl.abort();
  await assert.rejects(p, (e) => !(e instanceof ApiError) && e.name === "AbortError");
});

test("parseSseLines handles split chunks and [DONE]", () => {
  const a = parseSseLines('data: {"choices":[{"delta":{"content":"Hel"}}]}\ndata: {"choices":[{"del');
  assert.deepEqual(a.tokens, ["Hel"]);
  const b = parseSseLines(a.rest + 'ta":{"content":"lo"}}]}\n\ndata: [DONE]\n');
  assert.deepEqual(b.tokens, ["lo"]);
  assert.equal(b.rest, "");
});

test("ai.chat streams tokens and resolves full text", async () => {
  const enc = new TextEncoder();
  const parts = ['data: {"choices":[{"delta":{"content":"Hi "}}]}\ndata: {"choi', 'ces":[{"delta":{"content":"there"}}]}\ndata: [DONE]\n'];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(
      new ReadableStream({
        start(c) {
          for (const p of parts) c.enqueue(enc.encode(p));
          c.close();
        },
      }),
      { status: 200 },
    );
  };
  const got = [];
  const text = await api.ai.chat({ message: "q", messages: [], context: { page: { pathname: "/", kind: "other" } }, onToken: (t) => got.push(t) });
  assert.deepEqual(got, ["Hi ", "there"]);
  assert.equal(text, "Hi there");
});

test("ai.chat non-2xx becomes ApiError", async () => {
  stub(503, { error: "x", code: "EXECUTOR_UNAVAILABLE" });
  await assert.rejects(
    api.ai.chat({ message: "q", messages: [], context: { page: { pathname: "/", kind: "o" } }, onToken() {} }),
    (e) => e instanceof ApiError && e.code === "EXECUTOR_UNAVAILABLE",
  );
});

// Run 04

const dataCalls = () => calls.filter((c) => !c.url.endsWith("/health"));

test("every new auth route sends the bearer", async () => {
  stub(200, {});
  const cases = [
    [() => api.skillMap(), "GET", "/api/skill-map"],
    [() => api.reviews.list(), "GET", "/api/reviews"],
    [() => api.practice.create({ source: "review" }), "POST", "/api/practice"],
    [() => api.practice.list(), "GET", "/api/practice"],
    [() => api.practice.get("p1"), "GET", "/api/practice/p1"],
    [() => api.practice.answer("p1", { "q/a": "x" }), "POST", "/api/practice/p1/answers"],
    [() => api.settings.get(), "GET", "/api/me/settings"],
    [() => api.settings.update({ dailyGoal: 2 }), "PUT", "/api/me/settings"],
    [() => api.companion.state(), "GET", "/api/companion/state"],
    [() => api.studyPlan.generate({ goal: "g" }), "POST", "/api/ai/study-plan"],
    [() => api.studyPlan.latest(), "GET", "/api/study-plan"],
    [() => api.ai.generateCode({ source: { kind: "task", framework: "qiskit", text: "t" } }), "POST", "/api/ai/generate-code"],
    [() => api.shares.create({ kind: "code", framework: "qiskit", code: "x" }), "POST", "/api/shares"],
    [() => api.shares.list(), "GET", "/api/shares"],
    [() => api.shares.revoke("tk"), "DELETE", "/api/shares/tk"],
    [() => api.shares.comments("tk"), "GET", "/api/shares/tk/comments"],
    [() => api.shares.addComment("tk", { body: "hi" }), "POST", "/api/shares/tk/comments"],
    [() => api.comments.remove("c1"), "DELETE", "/api/comments/c1"],
    [() => api.classes.posts("k1"), "GET", "/api/classes/k1/posts"],
    [() => api.classes.addPost("k1", { kind: "note", title: "t", body: "b" }), "POST", "/api/classes/k1/posts"],
    [() => api.classes.removePost("k1", "p1"), "DELETE", "/api/classes/k1/posts/p1"],
    [() => api.rooms.create({ title: "r" }), "POST", "/api/rooms"],
    [() => api.rooms.list(), "GET", "/api/rooms"],
    [() => api.rooms.get("r1"), "GET", "/api/rooms/r1"],
    [() => api.rooms.join("code"), "POST", "/api/rooms/join"],
    [() => api.rooms.putSnapshot("r1", { baseSeq: 0, state: "AA==" }), "PUT", "/api/rooms/r1/snapshot"],
    [() => api.rooms.removeMember("r1", "u1"), "DELETE", "/api/rooms/r1/members/u1"],
    [() => api.challengesV4.submit("c1", { kind: "circuit", circuit: { cols: [] } }), "POST", "/api/challenges/c1/submissions"],
  ];
  for (const [fn, method, path] of cases) {
    calls.length = 0;
    await fn();
    const c = dataCalls()[0];
    assert.equal(new URL(c.url).pathname, path);
    assert.equal(c.init.method, method, path);
    assert.equal(c.init.headers.Authorization, "Bearer tok123", path);
  }
});

test("new auth routes make no fetch without a token", async () => {
  setTokenProvider(async () => null);
  stub(200, {});
  await assert.rejects(api.rooms.list(), (e) => e.status === 401);
  await assert.rejects(api.settings.update({ goal: null }), (e) => e.status === 401);
  assert.equal(dataCalls().length, 0);
});

test("GET /api/concepts and challengesV4 reads send no bearer", async () => {
  stub(200, { concepts: [], lessons: [] });
  await api.concepts.list();
  assert.equal(dataCalls()[0].init.headers.Authorization, undefined);
  assert.equal(new URL(dataCalls()[0].url).pathname, "/api/concepts");
  calls.length = 0;
  stub(200, { challenges: [] });
  await api.challengesV4.list();
  assert.equal(dataCalls()[0].init.headers.Authorization, undefined);
});

test("optional auth sends the bearer when a token exists", async () => {
  stub(200, { share: {} });
  await api.shares.get("tk");
  assert.equal(dataCalls()[0].init.headers.Authorization, "Bearer tok123");
  assert.equal(new URL(dataCalls()[0].url).pathname, "/api/shares/tk");
});

test("optional auth without a token sends none and never throws", async () => {
  setTokenProvider(async () => null);
  stub(200, { share: {} });
  await api.shares.get("tk");
  assert.equal(dataCalls().length, 1);
  assert.equal(dataCalls()[0].init.headers.Authorization, undefined);
  setTokenProvider(async () => {
    throw new Error("boom");
  });
  calls.length = 0;
  await api.shares.get("tk");
  assert.equal(dataCalls()[0].init.headers.Authorization, undefined);
});

test("PUT sends method and JSON body for settings and snapshot", async () => {
  stub(200, { settings: {} });
  await api.settings.update({ goal: "learn", ketQuiet: true });
  let c = dataCalls()[0];
  assert.equal(c.init.method, "PUT");
  assert.equal(c.init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(c.init.body), { goal: "learn", ketQuiet: true });
  calls.length = 0;
  stub(200, { seq: 2 });
  await api.rooms.putSnapshot("r1", { baseSeq: 1, state: "AAEC" });
  c = dataCalls()[0];
  assert.equal(c.init.method, "PUT");
  assert.deepEqual(JSON.parse(c.init.body), { baseSeq: 1, state: "AAEC" });
});

test("AUTH_UNAVAILABLE is a 503 ApiError with its own message", async () => {
  stub(503, { error: "auth down", code: "AUTH_UNAVAILABLE" });
  await assert.rejects(api.companion.state(), (e) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.status, 503);
    assert.equal(e.code, "AUTH_UNAVAILABLE");
    assert.equal(errorMessage(e), "Sign-in check is unavailable. You are still signed in; retry in a moment.");
    return true;
  });
});

test("challengesV4.submit sends the framework", async () => {
  stub(200, { passed: true });
  await api.challengesV4.submit("c1", { kind: "code", framework: "cirq", code: "def build(): pass" });
  assert.deepEqual(JSON.parse(dataCalls()[0].init.body), { kind: "code", framework: "cirq", code: "def build(): pass" });
});

test("new data routes are skipped when /health says data is not configured", async () => {
  resetDataCheck();
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const body = String(url).endsWith("/health") ? { dataConfigured: false } : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  for (const fn of [() => api.settings.get(), () => api.companion.state(), () => api.skillMap(), () => api.reviews.list(), () => api.practice.list(), () => api.studyPlan.latest(), () => api.shares.list(), () => api.rooms.list(), () => api.comments.remove("c")]) {
    await assert.rejects(fn(), (e) => e.code === "DATA_NOT_CONFIGURED");
  }
  resetDataCheck();
});
