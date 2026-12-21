const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createRouter } = require("../lib/router");
const { createMemoryStore } = require("../lib/store-memory");
const { createCollabMemory } = require("../lib/stores/collab-memory");
const roomRoutes = require("../routes/rooms").routes;

const TOKENS = {
  tok_a: { id: "u-ann", email: "ann@example.com", displayName: "Ann", role: "learner" },
  tok_b: { id: "u-bob", email: "bob@example.com", displayName: "Bob", role: "learner" },
  tok_c: { id: "u-cat", email: "cat@example.com", displayName: "Cat", role: "learner" },
};
const b64 = (s) => Buffer.from(s).toString("base64");

async function setup(extraUsers = 0) {
  const profiles = Object.values(TOKENS);
  const tokens = { ...TOKENS };
  for (let i = 0; i < extraUsers; i++) {
    const u = { id: `u-x${i}`, email: `x${i}@example.com`, displayName: `X${i}`, role: "learner" };
    tokens[`tok_x${i}`] = u;
    profiles.push(u);
  }
  const store = Object.assign(createMemoryStore({ profiles }), createCollabMemory({ profiles }));
  const authenticate = async (req) => tokens[(req.headers.authorization || "").replace("Bearer ", "")] || null;
  const router = createRouter(roomRoutes.map((r) => ({ ...r, rate: undefined })), { authenticate, store, supabase: null, executor: null });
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
  return { store, call, close: () => new Promise((r) => server.close(r)) };
}

const mkRoom = async (s, tok = "tok_a", title = "Bell pair") => (await s.call("POST", "/api/rooms", tok, { title })).body.room;
const join = (s, tok, code) => s.call("POST", "/api/rooms/join", tok, { inviteCode: code });

test("write routes declare their rate limits and the snapshot body cap", () => {
  const find = (m, p) => roomRoutes.find((r) => r.method === m && r.path === p);
  assert.equal(find("POST", "/api/rooms").rate, 10);
  assert.equal(find("POST", "/api/rooms/join").rate, 10);
  assert.equal(find("PUT", "/api/rooms/:id/snapshot").rate, 120);
  assert.equal(find("PUT", "/api/rooms/:id/snapshot").maxBytes, 800000);
});

test("every room route needs a token", async (t) => {
  const s = await setup();
  t.after(s.close);
  for (const [m, p, b] of [
    ["POST", "/api/rooms", {}], ["GET", "/api/rooms"], ["GET", "/api/rooms/x"], ["POST", "/api/rooms/join", {}],
    ["PUT", "/api/rooms/x/snapshot", {}], ["DELETE", "/api/rooms/x/members/y"],
  ]) {
    assert.equal((await s.call(m, p, null, b)).status, 401, `${m} ${p}`);
  }
});

test("create makes the caller owner and validates the title", async (t) => {
  const s = await setup();
  t.after(s.close);
  const r = await s.call("POST", "/api/rooms", "tok_a", { title: "  Bell pair " });
  assert.equal(r.status, 200);
  assert.equal(r.body.room.title, "Bell pair");
  assert.equal(r.body.room.role, "owner");
  assert.match(r.body.room.inviteCode, /^[A-Z0-9]{8}$/);
  assert.equal(r.body.room.memberCount, 1);
  assert.equal(r.body.room.channel, `room:${r.body.room.id}`);
  for (const bad of [{}, { title: "" }, { title: "   " }, { title: 5 }, { title: "x".repeat(121) }]) {
    assert.equal((await s.call("POST", "/api/rooms", "tok_a", bad)).status, 400);
  }
  const list = await s.call("GET", "/api/rooms", "tok_a");
  assert.equal(list.body.rooms.length, 1);
  assert.equal((await s.call("GET", "/api/rooms", "tok_b")).body.rooms.length, 0);
});

test("a 21st owned room is 409", async (t) => {
  const s = await setup();
  t.after(s.close);
  for (let i = 0; i < 20; i++) await s.store.createRoom("u-ann", `r${i}`);
  const r = await s.call("POST", "/api/rooms", "tok_a", { title: "one more" });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "CONFLICT");
  assert.equal((await s.call("POST", "/api/rooms", "tok_b", { title: "mine" })).status, 200);
});

test("two users join and both read the same snapshot after one PUT", async (t) => {
  const s = await setup();
  t.after(s.close);
  const room = await mkRoom(s);
  const j = await join(s, "tok_b", room.inviteCode);
  assert.equal(j.status, 200);
  assert.equal(j.body.room.role, "editor");
  assert.equal(j.body.room.id, room.id);
  assert.equal(j.body.room.memberCount, 2);

  const put = await s.call("PUT", `/api/rooms/${room.id}/snapshot`, "tok_b", { baseSeq: 0, state: b64("yjs-bytes") });
  assert.equal(put.status, 200);
  assert.equal(put.body.seq, 1);

  const a = await s.call("GET", `/api/rooms/${room.id}`, "tok_a");
  const b = await s.call("GET", `/api/rooms/${room.id}`, "tok_b");
  assert.equal(a.status, 200);
  assert.deepEqual(a.body.snapshot, b.body.snapshot);
  assert.equal(a.body.snapshot.seq, 1);
  assert.equal(a.body.snapshot.state, b64("yjs-bytes"));
  assert.ok(a.body.snapshot.updatedAt);
  assert.deepEqual(a.body.members.map((m) => [m.userId, m.role, m.displayName]), [["u-ann", "owner", "Ann"], ["u-bob", "editor", "Bob"]]);
  assert.equal(a.body.room.memberCount, 2);
});

test("a fresh room reads with a null snapshot", async (t) => {
  const s = await setup();
  t.after(s.close);
  const room = await mkRoom(s);
  const r = await s.call("GET", `/api/rooms/${room.id}`, "tok_a");
  assert.deepEqual(r.body.snapshot, { seq: 0, state: null, updatedAt: null });
});

test("a stale PUT is 409 and a retry with the new seq succeeds", async (t) => {
  const s = await setup();
  t.after(s.close);
  const room = await mkRoom(s);
  await join(s, "tok_b", room.inviteCode);
  const path = `/api/rooms/${room.id}/snapshot`;
  assert.equal((await s.call("PUT", path, "tok_a", { baseSeq: 0, state: b64("one") })).body.seq, 1);
  const stale = await s.call("PUT", path, "tok_b", { baseSeq: 0, state: b64("two") });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, "CONFLICT");
  const retry = await s.call("PUT", path, "tok_b", { baseSeq: 1, state: b64("two") });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.seq, 2);
  assert.equal((await s.call("GET", `/api/rooms/${room.id}`, "tok_a")).body.snapshot.state, b64("two"));
});

test("a non-member gets 404 on read, PUT and member removal", async (t) => {
  const s = await setup();
  t.after(s.close);
  const room = await mkRoom(s);
  assert.equal((await s.call("GET", `/api/rooms/${room.id}`, "tok_c")).status, 404);
  assert.equal((await s.call("PUT", `/api/rooms/${room.id}/snapshot`, "tok_c", { baseSeq: 0, state: b64("x") })).status, 404);
  assert.equal((await s.call("DELETE", `/api/rooms/${room.id}/members/u-ann`, "tok_c")).status, 404);
  assert.equal((await s.call("GET", "/api/rooms/not-a-uuid", "tok_a")).status, 404);
  assert.equal((await s.call("GET", "/api/rooms/00000000-0000-4000-8000-000000000000", "tok_a")).status, 404);
  assert.equal((await s.store.getSnapshot(room.id)).seq, 0);
});

test("an oversized or non-base64 state is 400 and leaves the snapshot alone", async (t) => {
  const s = await setup();
  t.after(s.close);
  const room = await mkRoom(s);
  const path = `/api/rooms/${room.id}/snapshot`;
  const big = Buffer.alloc(524289, 1).toString("base64");
  const ok = Buffer.alloc(524288, 1).toString("base64");
  for (const state of [big, "not base64!", "abc", "", 12, null, "YWJj=ZA=="]) {
    assert.equal((await s.call("PUT", path, "tok_a", { baseSeq: 0, state })).status, 400, String(state).slice(0, 12));
  }
  for (const baseSeq of [-1, 1.5, "0", undefined]) {
    assert.equal((await s.call("PUT", path, "tok_a", { baseSeq, state: b64("x") })).status, 400, String(baseSeq));
  }
  assert.equal((await s.call("PUT", path, "tok_a", [])).status, 400);
  assert.equal((await s.store.getSnapshot(room.id)).seq, 0);
  assert.equal((await s.call("PUT", path, "tok_a", { baseSeq: 0, state: ok })).status, 200);
});

test("the invite code is hidden from editors on every route", async (t) => {
  const s = await setup();
  t.after(s.close);
  const room = await mkRoom(s);
  const j = await join(s, "tok_b", room.inviteCode);
  assert.equal(j.body.room.inviteCode, null);
  const get = await s.call("GET", `/api/rooms/${room.id}`, "tok_b");
  assert.equal(get.body.room.inviteCode, null);
  const list = await s.call("GET", "/api/rooms", "tok_b");
  assert.equal(list.body.rooms[0].inviteCode, null);
  assert.ok(!JSON.stringify([j.body, get.body, list.body]).includes(room.inviteCode));
  assert.equal((await s.call("GET", `/api/rooms/${room.id}`, "tok_a")).body.room.inviteCode, room.inviteCode);
});

test("join is idempotent, case-insensitive, 404 on unknown or malformed codes", async (t) => {
  const s = await setup();
  t.after(s.close);
  const room = await mkRoom(s);
  await join(s, "tok_b", room.inviteCode);
  const again = await join(s, "tok_b", room.inviteCode.toLowerCase());
  assert.equal(again.status, 200);
  assert.equal(again.body.room.memberCount, 2);
  // the owner joining their own room does not downgrade the role
  assert.equal((await join(s, "tok_a", room.inviteCode)).body.room.role, "owner");
  assert.equal((await join(s, "tok_c", "ABCDEFGH")).status, 404);
  assert.equal((await join(s, "tok_c", "bad")).status, 404);
  assert.equal((await s.call("POST", "/api/rooms/join", "tok_c", {})).status, 400);
  assert.equal((await s.call("POST", "/api/rooms/join", "tok_c", { inviteCode: 5 })).status, 400);
});

test("the ninth member is 409, an existing member still re-joins", async (t) => {
  const s = await setup(6);
  t.after(s.close);
  const room = await mkRoom(s);
  for (let i = 0; i < 6; i++) assert.equal((await join(s, `tok_x${i}`, room.inviteCode)).status, 200);
  assert.equal((await join(s, "tok_b", room.inviteCode)).status, 200); // 8th with the owner
  const ninth = await join(s, "tok_c", room.inviteCode);
  assert.equal(ninth.status, 409);
  assert.equal(ninth.body.code, "CONFLICT");
  assert.equal((await join(s, "tok_b", room.inviteCode)).status, 200);
  assert.equal((await s.store.getRoom(room.id)).members.length, 8);
});

test("member removal: owner removes others, members only themselves", async (t) => {
  const s = await setup();
  t.after(s.close);
  const room = await mkRoom(s);
  await join(s, "tok_b", room.inviteCode);
  await join(s, "tok_c", room.inviteCode);
  const base = `/api/rooms/${room.id}/members`;

  // editor cannot remove another editor or the owner
  assert.equal((await s.call("DELETE", `${base}/u-cat`, "tok_b")).status, 403);
  assert.equal((await s.call("DELETE", `${base}/u-ann`, "tok_b")).status, 403);
  // owner cannot remove themself
  assert.equal((await s.call("DELETE", `${base}/u-ann`, "tok_a")).status, 400);
  // owner removes an editor
  const r = await s.call("DELETE", `${base}/u-cat`, "tok_a");
  assert.deepEqual(r.body, { removed: true });
  assert.equal((await s.call("GET", `/api/rooms/${room.id}`, "tok_c")).status, 404);
  assert.deepEqual((await s.call("DELETE", `${base}/u-cat`, "tok_a")).body, { removed: false });
  // an editor leaves on their own (no code rotation for a self-leave)
  const codeBeforeLeave = (await s.store.getRoom(room.id)).inviteCode;
  assert.deepEqual((await s.call("DELETE", `${base}/u-bob`, "tok_b")).body, { removed: true });
  assert.equal((await s.store.getRoom(room.id)).inviteCode, codeBeforeLeave);
  assert.equal((await s.call("GET", "/api/rooms", "tok_b")).body.rooms.length, 0);
  assert.equal((await s.store.getRoom(room.id)).members.length, 1);
});

test("owner removal rotates the invite code, so the old code is dead for everyone (b07-A1)", async (t) => {
  const s = await setup();
  t.after(s.close);
  const room = await mkRoom(s);
  const oldCode = room.inviteCode;
  assert.equal((await join(s, "tok_c", oldCode)).status, 200);
  assert.deepEqual((await s.call("DELETE", `/api/rooms/${room.id}/members/u-cat`, "tok_a")).body, { removed: true });

  const fresh = await s.store.getRoom(room.id);
  assert.notEqual(fresh.inviteCode, oldCode);
  // The removed editor cannot come back with the code they know ...
  assert.equal((await join(s, "tok_c", oldCode)).status, 404);
  // ... and the old code is dead for a brand-new user too, so this does not rely on the in-process ban map.
  assert.equal((await join(s, "tok_b", oldCode)).status, 404);
  // The owner sees the new code, and it works for invited people.
  assert.equal((await s.call("GET", `/api/rooms/${room.id}`, "tok_a")).body.inviteCode ?? (await s.call("GET", `/api/rooms/${room.id}`, "tok_a")).body.room?.inviteCode, fresh.inviteCode);
  assert.equal((await join(s, "tok_b", fresh.inviteCode)).status, 200);
});
