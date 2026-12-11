import { test, afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { request, setTokenProvider, ApiError, resetDataCheck } from "../client.ts";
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
