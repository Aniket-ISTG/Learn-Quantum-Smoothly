const test = require("node:test");
const assert = require("node:assert/strict");
const { authenticate, clearAuthCache } = require("../lib/auth");
const { getServiceClient } = require("../lib/supabase");
const { HttpError } = require("../lib/http");

function jwt(payload) {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b({ alg: "HS256" })}.${b(payload)}.sig`;
}

function fakeDeps({ user, error = null, profile } = {}) {
  const calls = { getUser: 0, getProfile: 0 };
  const supabase = {
    auth: {
      getUser: async () => {
        calls.getUser++;
        return { data: { user: user ?? null }, error };
      },
    },
  };
  const store = {
    getProfile: async () => {
      calls.getProfile++;
      return profile ?? null;
    },
  };
  return { deps: { supabase, store }, calls };
}
const reqWith = (h) => ({ headers: h ? { authorization: h } : {} });
const rejects = (p, code, status) =>
  assert.rejects(p, (e) => e instanceof HttpError && e.code === code && e.status === status);

test.beforeEach(() => clearAuthCache());

test("no header returns null", async () => {
  const { deps } = fakeDeps();
  assert.equal(await authenticate(reqWith(), deps), null);
});

test("bad scheme is 401", async () => {
  const { deps } = fakeDeps();
  await rejects(authenticate(reqWith("Basic abc"), deps), "UNAUTHORIZED", 401);
});

test("getUser error or null user is 401", async () => {
  await rejects(authenticate(reqWith("Bearer t1"), fakeDeps({ error: { message: "x" } }).deps), "UNAUTHORIZED", 401);
  await rejects(authenticate(reqWith("Bearer t2"), fakeDeps({ user: null }).deps), "UNAUTHORIZED", 401);
});

test("valid token returns id, email, role; defaults to learner", async () => {
  const { deps } = fakeDeps({ user: { id: "u1", email: "a@b.c" } });
  const u = await authenticate(reqWith("Bearer tok"), deps);
  assert.equal(u.id, "u1");
  assert.equal(u.email, "a@b.c");
  assert.equal(u.role, "learner");
  const f = fakeDeps({ user: { id: "u2", email: "i@b.c" }, profile: { id: "u2", email: "i@b.c", displayName: "I", role: "instructor" } });
  assert.equal((await authenticate(reqWith("Bearer tok2"), f.deps)).role, "instructor");
});

test("second call within 60 s does not call getUser", async () => {
  const { deps, calls } = fakeDeps({ user: { id: "u1", email: "a@b.c" } });
  await authenticate(reqWith("Bearer tok"), deps);
  const u = await authenticate(reqWith("Bearer tok"), deps);
  assert.equal(u.id, "u1");
  assert.equal(calls.getUser, 1);
});

test("expired token is not served from cache", async () => {
  const { deps, calls } = fakeDeps({ user: { id: "u1", email: "a@b.c" } });
  const now = Date.now();
  const tok = jwt({ exp: Math.floor(now / 1000) + 2 });
  const real = Date.now;
  try {
    await authenticate(reqWith(`Bearer ${tok}`), deps);
    Date.now = () => now + 5000;
    await authenticate(reqWith(`Bearer ${tok}`), deps);
  } finally {
    Date.now = real;
  }
  assert.equal(calls.getUser, 2);
});

test("cache lasts at most 60 s", async () => {
  const { deps, calls } = fakeDeps({ user: { id: "u1", email: "a@b.c" } });
  const now = Date.now();
  const real = Date.now;
  try {
    await authenticate(reqWith("Bearer tok"), deps);
    Date.now = () => now + 61000;
    await authenticate(reqWith("Bearer tok"), deps);
  } finally {
    Date.now = real;
  }
  assert.equal(calls.getUser, 2);
});

test("null supabase is 503 with and without header", async () => {
  const deps = { supabase: null, store: null };
  await rejects(authenticate(reqWith(), deps), "DATA_NOT_CONFIGURED", 503);
  await rejects(authenticate(reqWith("Bearer x"), deps), "DATA_NOT_CONFIGURED", 503);
});

test("getServiceClient is null without env", () => {
  const keep = { u: process.env.SUPABASE_URL, k: process.env.SUPABASE_SERVICE_ROLE_KEY };
  try {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    assert.equal(getServiceClient(), null);
    process.env.SUPABASE_URL = "http://localhost:1";
    assert.equal(getServiceClient(), null);
    process.env.SUPABASE_SERVICE_ROLE_KEY = "k";
    const c = getServiceClient();
    assert.ok(c && typeof c.from === "function");
    assert.equal(getServiceClient(), c);
  } finally {
    for (const [n, v] of [["SUPABASE_URL", keep.u], ["SUPABASE_SERVICE_ROLE_KEY", keep.k]]) {
      if (v === undefined) delete process.env[n]; else process.env[n] = v;
    }
  }
});
