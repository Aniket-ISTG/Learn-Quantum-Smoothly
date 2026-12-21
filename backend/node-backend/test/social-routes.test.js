const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createRouter } = require("../lib/router");
const { createMemoryStore } = require("../lib/store-memory");
const { createCollabMemory } = require("../lib/stores/collab-memory");
const socialRoutes = require("../routes/social").routes;
const classRoutes = require("../routes/classes").routes;

const TOKENS = {
  tok_a: { id: "u-ann", email: "ann@example.com", displayName: "Ann", role: "learner" },
  tok_b: { id: "u-bob", email: "bob@example.com", displayName: "Bob", role: "learner" },
  tok_c: { id: "u-cat", email: "cat@example.com", displayName: "Cat", role: "learner" },
  tok_i1: { id: "i-one", email: "one@example.com", displayName: "Inst One", role: "instructor" },
  tok_i2: { id: "i-two", email: "two@example.com", displayName: "Inst Two", role: "instructor" },
};
const CIRCUIT = { cols: [["H"], ["•", "X"]] };

async function setup() {
  const profiles = Object.values(TOKENS);
  const store = Object.assign(createMemoryStore({ profiles }), createCollabMemory({ profiles }));
  const calls = [];
  for (const name of ["getShareByToken", "revokeShare", "listComments", "addComment"]) {
    const orig = store[name];
    store[name] = (...a) => { calls.push(name); return orig(...a); };
  }
  const authenticate = async (req) => TOKENS[(req.headers.authorization || "").replace("Bearer ", "")] || null;
  const router = createRouter([...socialRoutes, ...classRoutes], { authenticate, store, supabase: null, executor: null });
  const server = http.createServer(async (req, res) => {
    if (!(await router(req, res))) { res.writeHead(418); res.end("unhandled"); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, tok, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(tok ? { Authorization: `Bearer ${tok}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { store, calls, call, close: () => new Promise((r) => server.close(r)) };
}

const mkShare = async (s, tok = "tok_a") => (await s.call("POST", "/api/shares", tok, { kind: "circuit", title: "Bell", circuit: CIRCUIT })).body.share;

test("share routes need a token except the public read", async (t) => {
  const s = await setup();
  t.after(s.close);
  for (const [m, p, b] of [
    ["POST", "/api/shares", {}], ["GET", "/api/shares"], ["DELETE", "/api/shares/x"],
    ["GET", "/api/shares/x/comments"], ["POST", "/api/shares/x/comments", {}], ["DELETE", "/api/comments/x"],
    ["GET", "/api/classes/x/posts"], ["POST", "/api/classes/x/posts", {}], ["DELETE", "/api/classes/x/posts/y"],
  ]) {
    const r = await s.call(m, p, null, b);
    assert.equal(r.status, 401, `${m} ${p}`);
  }
});

test("create, list and anonymous read of a share", async (t) => {
  const s = await setup();
  t.after(s.close);
  const share = await mkShare(s);
  assert.match(share.token, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(share.path, `/s/${share.token}`);
  assert.equal(share.kind, "circuit");
  const list = await s.call("GET", "/api/shares", "tok_a");
  assert.equal(list.body.shares.length, 1);
  assert.equal((await s.call("GET", "/api/shares", "tok_b")).body.shares.length, 0);

  const anon = await s.call("GET", `/api/shares/${share.token}`);
  assert.equal(anon.status, 200);
  assert.deepEqual(anon.body.share.payload, { circuit: CIRCUIT });
  assert.equal(anon.body.share.ownerName, "Ann");
  assert.equal(anon.body.share.mine, false);
  assert.equal(JSON.stringify(anon.body).includes("u-ann"), false, "owner id must not leak");
  assert.equal((await s.call("GET", `/api/shares/${share.token}`, "tok_a")).body.share.mine, true);
  assert.equal((await s.call("GET", `/api/shares/${share.token}`, "tok_b")).body.share.mine, false);
});

test("share validation", async (t) => {
  const s = await setup();
  t.after(s.close);
  const wide = { cols: [Array(11).fill("H")] };
  const bad = [
    {}, [], { kind: "x" },
    { kind: "circuit" }, { kind: "circuit", circuit: {} }, { kind: "circuit", circuit: { cols: "no" } },
    { kind: "circuit", circuit: { cols: ["H"] } }, { kind: "circuit", circuit: wide },
    { kind: "circuit", circuit: { cols: [] }, title: "t".repeat(121) },
    { kind: "circuit", circuit: { cols: [] }, title: 5 },
    { kind: "circuit", circuit: { cols: Array(40000).fill(["H"]) } },
    { kind: "code", framework: "qiskit" }, { kind: "code", framework: "nope", code: "x" },
    { kind: "code", framework: "qiskit", code: "" }, { kind: "code", framework: "qiskit", code: "x".repeat(100001) },
  ];
  for (const b of bad) {
    const r = await s.call("POST", "/api/shares", "tok_a", b);
    assert.equal(r.status, 400, JSON.stringify(b).slice(0, 80));
  }
  const ok = await s.call("POST", "/api/shares", "tok_a", { kind: "code", framework: "cirq", code: "print(1)" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.share.title, null);
  assert.deepEqual((await s.call("GET", `/api/shares/${ok.body.share.token}`)).body.share.payload, { framework: "cirq", code: "print(1)" });
});

test("409 after 500 shares", async (t) => {
  const s = await setup();
  t.after(s.close);
  for (let i = 0; i < 500; i++) await s.store.createShare({ ownerId: "u-ann", kind: "circuit", payload: { circuit: CIRCUIT } });
  const r = await s.call("POST", "/api/shares", "tok_a", { kind: "circuit", circuit: CIRCUIT });
  assert.equal(r.status, 409);
  assert.equal((await s.call("POST", "/api/shares", "tok_b", { kind: "circuit", circuit: CIRCUIT })).status, 200);
});

test("a revoked share is 404 and only the owner can revoke", async (t) => {
  const s = await setup();
  t.after(s.close);
  const share = await mkShare(s);
  assert.equal((await s.call("DELETE", `/api/shares/${share.token}`, "tok_b")).status, 404);
  assert.equal((await s.call("GET", `/api/shares/${share.token}`)).status, 200);
  const del = await s.call("DELETE", `/api/shares/${share.token}`, "tok_a");
  assert.deepEqual(del.body, { revoked: true });
  assert.equal((await s.call("GET", `/api/shares/${share.token}`)).status, 404);
  assert.equal((await s.call("GET", `/api/shares/${share.token}/comments`, "tok_a")).status, 404);
  assert.equal((await s.call("GET", "/api/shares", "tok_a")).body.shares.length, 0);
});

test("a bad token format never reaches the store", async (t) => {
  const s = await setup();
  t.after(s.close);
  for (const tok of ["short", "a".repeat(23), "a".repeat(21) + "!", "..%2F..%2Fetc"]) {
    assert.equal((await s.call("GET", `/api/shares/${tok}`)).status, 404);
    assert.equal((await s.call("DELETE", `/api/shares/${tok}`, "tok_a")).status, 404);
    assert.equal((await s.call("GET", `/api/shares/${tok}/comments`, "tok_a")).status, 404);
    assert.equal((await s.call("POST", `/api/shares/${tok}/comments`, "tok_a", { body: "hi" })).status, 404);
  }
  assert.equal((await s.call("DELETE", "/api/comments/not-a-uuid", "tok_a")).status, 404);
  assert.deepEqual(s.calls, []);
});

test("comments: add, list, anchor and validation", async (t) => {
  const s = await setup();
  t.after(s.close);
  const share = await mkShare(s);
  const base = `/api/shares/${share.token}/comments`;
  for (const b of [{}, { body: 5 }, { body: "   " }, { body: "x".repeat(2001) }, { body: "hi", anchor: { col: -1, wire: 0 } }, { body: "hi", anchor: { col: 1.5, wire: 0 } }, { body: "hi", anchor: "x" }]) {
    assert.equal((await s.call("POST", base, "tok_b", b)).status, 400, JSON.stringify(b));
  }
  const c1 = await s.call("POST", base, "tok_b", { body: "  nice  ", anchor: { col: 1, wire: 0 } });
  assert.equal(c1.status, 200);
  assert.equal(c1.body.comment.body, "nice");
  assert.deepEqual(c1.body.comment.author, { id: "u-bob", displayName: "Bob" });
  assert.equal(c1.body.comment.mine, true);
  await s.call("POST", base, "tok_a", { body: "thanks" });
  const asOwner = (await s.call("GET", base, "tok_a")).body.comments;
  assert.deepEqual(asOwner.map((c) => c.body), ["nice", "thanks"]);
  assert.deepEqual(asOwner.map((c) => [c.mine, c.canDelete]), [[false, true], [true, true]]);
  const asThird = (await s.call("GET", base, "tok_c")).body.comments;
  assert.deepEqual(asThird.map((c) => [c.mine, c.canDelete]), [[false, false], [false, false]]);
  assert.equal(asThird[1].anchor, null);
});

test("409 after 500 comments on one share", async (t) => {
  const s = await setup();
  t.after(s.close);
  const share = await mkShare(s);
  const full = await s.store.getShareByToken(share.token);
  for (let i = 0; i < 500; i++) await s.store.addComment({ shareId: full.id, authorId: "u-bob", body: "x" });
  assert.equal((await s.call("POST", `/api/shares/${share.token}/comments`, "tok_b", { body: "one more" })).status, 409);
  assert.equal((await s.call("GET", `/api/shares/${share.token}/comments`, "tok_b")).body.comments.length, 500);
});

test("comment delete: author and share owner yes, third user no", async (t) => {
  const s = await setup();
  t.after(s.close);
  const share = await mkShare(s);
  const post = async (tok, body) => (await s.call("POST", `/api/shares/${share.token}/comments`, tok, { body })).body.comment.id;
  const byBob = await post("tok_b", "from bob");
  assert.equal((await s.call("DELETE", `/api/comments/${byBob}`, "tok_c")).status, 404);
  assert.deepEqual((await s.call("DELETE", `/api/comments/${byBob}`, "tok_b")).body, { deleted: true });
  assert.equal((await s.call("DELETE", `/api/comments/${byBob}`, "tok_b")).status, 404);

  const byBob2 = await post("tok_b", "again");
  assert.deepEqual((await s.call("DELETE", `/api/comments/${byBob2}`, "tok_a")).body, { deleted: true });
  const byCat = await post("tok_c", "cat");
  assert.equal((await s.call("DELETE", `/api/comments/${byCat}`, "tok_b")).status, 404);
  assert.equal((await s.call("GET", `/api/shares/${share.token}/comments`, "tok_a")).body.comments.length, 1);
  // an unrelated share owner cannot delete either
  const other = await mkShare(s, "tok_b");
  assert.ok(other.token);
  assert.equal((await s.call("DELETE", `/api/comments/${byCat}`, "tok_b")).status, 404);
});

async function classWithMember(s) {
  const cls = (await s.call("POST", "/api/classes", "tok_i1", { name: "QC 101" })).body.class;
  await s.call("POST", "/api/classes/join", "tok_b", { joinCode: cls.joinCode });
  return cls;
}

test("class posts: note, circuit and challenge; member reads, outsider 404, learner 403", async (t) => {
  const s = await setup();
  t.after(s.close);
  const cls = await classWithMember(s);
  const url = `/api/classes/${cls.id}/posts`;

  assert.equal((await s.call("POST", url, "tok_b", { kind: "note", title: "hi", body: "x" })).status, 403);
  assert.equal((await s.call("POST", url, "tok_i2", { kind: "note", title: "hi", body: "x" })).status, 404);
  assert.equal((await s.call("GET", url, "tok_c")).status, 404);
  assert.equal((await s.call("GET", url, "tok_i2")).status, 404);

  const note = await s.call("POST", url, "tok_i1", { kind: "note", title: "Week 1", body: "Read the lesson" });
  assert.equal(note.status, 200);
  assert.equal(note.body.post.share, null);
  assert.deepEqual(note.body.post.author, { id: "i-one", displayName: "Inst One" });
  assert.equal(note.body.post.classId, cls.id);

  const share = await mkShare(s, "tok_i1");
  const circ = await s.call("POST", url, "tok_i1", { kind: "circuit", title: "Bell demo", shareToken: share.token });
  assert.equal(circ.status, 200);
  assert.equal(circ.body.post.share.token, share.token);
  assert.equal(circ.body.post.share.path, `/s/${share.token}`);

  const ch = await s.call("POST", url, "tok_i1", { kind: "challenge", title: "Try this", challengeId: "z-from-hx" });
  assert.equal(ch.body.post.challengeId, "z-from-hx");

  const asMember = await s.call("GET", url, "tok_b");
  assert.equal(asMember.status, 200);
  assert.deepEqual(asMember.body.posts.map((p) => p.kind), ["challenge", "circuit", "note"]);
  assert.equal((await s.call("GET", url, "tok_i1")).body.posts.length, 3);
});

test("class post validation", async (t) => {
  const s = await setup();
  t.after(s.close);
  const cls = await classWithMember(s);
  const url = `/api/classes/${cls.id}/posts`;
  const theirs = await mkShare(s, "tok_a"); // a learner's share, not the poster's
  const mine = await mkShare(s, "tok_i1");
  await s.call("DELETE", `/api/shares/${mine.token}`, "tok_i1");
  const bad = [
    {}, { kind: "x", title: "t" },
    { kind: "note", title: "", body: "x" }, { kind: "note", title: "t".repeat(121), body: "x" },
    { kind: "note", title: "t" }, { kind: "note", title: "t", body: "x".repeat(4001) },
    { kind: "challenge", title: "t" }, { kind: "challenge", title: "t", challengeId: "nope" },
    { kind: "circuit", title: "t" }, { kind: "circuit", title: "t", shareToken: "short" },
    { kind: "circuit", title: "t", shareToken: "a".repeat(22) },
    { kind: "circuit", title: "t", shareToken: theirs.token },
    { kind: "circuit", title: "t", shareToken: mine.token },
  ];
  for (const b of bad) assert.equal((await s.call("POST", url, "tok_i1", b)).status, 400, JSON.stringify(b));
  assert.equal((await s.call("POST", "/api/classes/not-a-uuid/posts", "tok_i1", { kind: "note", title: "t", body: "b" })).status, 404);
});

test("class posts: caps at 100 and delete is owner only", async (t) => {
  const s = await setup();
  t.after(s.close);
  const cls = await classWithMember(s);
  const url = `/api/classes/${cls.id}/posts`;
  for (let i = 0; i < 105; i++) await s.store.addClassPost({ classId: cls.id, authorId: "i-one", kind: "note", title: `n${i}`, body: "b" });
  const list = (await s.call("GET", url, "tok_b")).body.posts;
  assert.equal(list.length, 100);
  assert.equal(list[0].title, "n104");

  const id = list[0].id;
  assert.equal((await s.call("DELETE", `${url}/${id}`, "tok_b")).status, 403);
  assert.equal((await s.call("DELETE", `${url}/${id}`, "tok_i2")).status, 404);
  assert.equal((await s.call("DELETE", `${url}/not-a-uuid`, "tok_i1")).status, 404);
  assert.deepEqual((await s.call("DELETE", `${url}/${id}`, "tok_i1")).body, { deleted: true });
  assert.deepEqual((await s.call("DELETE", `${url}/${id}`, "tok_i1")).body, { deleted: false });
});

test("a post whose share is later revoked drops the share summary", async (t) => {
  const s = await setup();
  t.after(s.close);
  const cls = await classWithMember(s);
  const share = await mkShare(s, "tok_i1");
  await s.call("POST", `/api/classes/${cls.id}/posts`, "tok_i1", { kind: "circuit", title: "c", shareToken: share.token });
  await s.call("DELETE", `/api/shares/${share.token}`, "tok_i1");
  const posts = (await s.call("GET", `/api/classes/${cls.id}/posts`, "tok_b")).body.posts;
  assert.equal(posts[0].kind, "circuit");
  assert.equal(posts[0].share, null);
});
