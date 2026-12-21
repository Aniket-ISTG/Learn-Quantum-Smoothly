const test = require("node:test");
const assert = require("node:assert/strict");
const { authenticate, clearAuthCache } = require("../lib/auth");
const { getAuthClient } = require("../lib/supabase");
const { HttpError } = require("../lib/http");

function jwt(payload) {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b({ alg: "HS256" })}.${b(payload)}.sig`;
}

function fakeDeps({ user, error = null, profile } = {}) {
  const calls = { getUser: 0, getProfile: 0 };
  const authClient = {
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
      if (profile instanceof Error) throw profile;
      return profile ?? null;
    },
  };
  return { deps: { authClient, store }, calls };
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

test("getUser rejection or null user is 401", async () => {
  await rejects(authenticate(reqWith("Bearer t1"), fakeDeps({ error: { message: "x", status: 401 } }).deps), "UNAUTHORIZED", 401);
  await rejects(authenticate(reqWith("Bearer t3"), fakeDeps({ error: { message: "x" } }).deps), "UNAUTHORIZED", 401);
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

test("no auth client is 503 with and without header", async () => {
  const deps = { authClient: null, store: null };
  await rejects(authenticate(reqWith(), deps), "DATA_NOT_CONFIGURED", 503);
  await rejects(authenticate(reqWith("Bearer x"), deps), "DATA_NOT_CONFIGURED", 503);
});

test("a service client alone does not verify tokens", async () => {
  const keep = { u: process.env.SUPABASE_URL, a: process.env.SUPABASE_ANON_KEY };
  try {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;
    const deps = { supabase: { auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) } }, store: null };
    await rejects(authenticate(reqWith("Bearer x"), deps), "DATA_NOT_CONFIGURED", 503);
  } finally {
    for (const [n, v] of [["SUPABASE_URL", keep.u], ["SUPABASE_ANON_KEY", keep.a]]) {
      if (v === undefined) delete process.env[n]; else process.env[n] = v;
    }
  }
});

test("a throwing getProfile gives a learner with null displayName", async () => {
  const { deps } = fakeDeps({ user: { id: "u1", email: "a@b.c" }, profile: Object.assign(new Error("relation missing"), { code: "42P01" }) });
  const origErr = console.error;
  const logged = [];
  console.error = (...a) => logged.push(a.join(" "));
  try {
    const u = await authenticate(reqWith("Bearer tok"), deps);
    assert.equal(u.id, "u1");
    assert.equal(u.role, "learner");
    assert.equal(u.displayName, null);
  } finally {
    console.error = origErr;
  }
  assert.ok(logged.some((l) => l.includes("42P01")));
  assert.ok(!logged.some((l) => l.includes("relation missing")));
});

test("getAuthClient needs url and anon key, ignores the service key, and caches", () => {
  const names = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
  const keep = Object.fromEntries(names.map((n) => [n, process.env[n]]));
  try {
    for (const n of names) delete process.env[n];
    assert.equal(getAuthClient(), null);
    process.env.SUPABASE_URL = "http://localhost:1";
    assert.equal(getAuthClient(), null);
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    assert.equal(getAuthClient(), null);
    process.env.SUPABASE_ANON_KEY = "anon";
    const c = getAuthClient();
    assert.ok(c && typeof c.auth.getUser === "function");
    assert.equal(getAuthClient(), c);
  } finally {
    for (const n of names) {
      if (keep[n] === undefined) delete process.env[n]; else process.env[n] = keep[n];
    }
  }
});

test("outage is 503 AUTH_UNAVAILABLE, not 401", async () => {
  const mk = (getUser) => ({ authClient: { auth: { getUser } } });
  await rejects(authenticate(reqWith("Bearer o1"), mk(async () => { throw new Error("fetch failed"); })), "AUTH_UNAVAILABLE", 503);
  await rejects(authenticate(reqWith("Bearer o2"), mk(async () => ({ data: { user: null }, error: { status: 502, message: "bad gateway" } }))), "AUTH_UNAVAILABLE", 503);
  await rejects(authenticate(reqWith("Bearer o3"), mk(async () => ({ data: { user: null }, error: { name: "AuthRetryableFetchError", message: "x" } }))), "AUTH_UNAVAILABLE", 503);
  // a rejected token stays 401
  await rejects(authenticate(reqWith("Bearer o4"), mk(async () => ({ data: { user: null }, error: { status: 401, message: "bad jwt" } }))), "UNAUTHORIZED", 401);
});
