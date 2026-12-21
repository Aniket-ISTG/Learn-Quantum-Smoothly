const test = require("node:test");
const assert = require("node:assert/strict");
const { createCollabMemory } = require("../lib/stores/collab-memory");
const { createCollabStore } = require("../lib/stores/collab-supabase");
const { SHARE_TOKEN_RE, INVITE_CODE_RE } = require("../lib/types");

const U1 = "u1";
const U2 = "u2";

function mem() {
  return createCollabMemory({ profiles: [{ id: U1, displayName: "Ann" }, { id: U2, displayName: null }] });
}

// recorded-call fake of the supabase-js query builder
function fakeClient(respond) {
  const calls = [];
  return {
    calls,
    from(table) {
      const q = { table, ops: [] };
      calls.push(q);
      const b = new Proxy({}, {
        get(_, prop) {
          if (prop === "then") {
            const res = respond(q);
            return (ok, bad) => Promise.resolve(res).then(ok, bad);
          }
          return (...args) => { q.ops.push([prop, ...args]); return b; };
        },
      });
      return b;
    },
  };
}
const op = (q, name) => q.ops.find((o) => o[0] === name);

test("both stores expose the same method names", () => {
  const names = (s) => Object.keys(s).filter((k) => typeof s[k] === "function").sort();
  assert.deepEqual(names(createCollabMemory()), names(createCollabStore({})));
  assert.ok(names(createCollabMemory()).includes("putSnapshot"));
});

test("memory: share token is 22 base64url chars, list and revoke", async () => {
  const s = mem();
  const a = await s.createShare({ ownerId: U1, kind: "circuit", title: "T", payload: { circuit: { cols: [] } } });
  assert.match(a.token, SHARE_TOKEN_RE);
  assert.equal(a.path, `/s/${a.token}`);
  assert.equal(a.title, "T");
  const got = await s.getShareByToken(a.token);
  assert.equal(got.ownerName, "Ann");
  assert.deepEqual(got.payload, { circuit: { cols: [] } });
  assert.equal(await s.countShares(U1), 1);
  assert.equal(await s.revokeShare(U2, a.token), false);
  assert.equal(await s.revokeShare(U1, a.token), true);
  assert.equal(await s.revokeShare(U1, a.token), false);
  assert.equal(await s.getShareByToken(a.token), null);
  assert.deepEqual(await s.listShares(U1), []);
  assert.equal(await s.countShares(U1), 0);
});

test("memory: soft-deleted comments are excluded and carry author names", async () => {
  const s = mem();
  const sh = await s.createShare({ ownerId: U1, kind: "code", title: null, payload: { framework: "qiskit", code: "x" } });
  const sid = (await s.getShareByToken(sh.token)).id;
  const c1 = await s.addComment({ shareId: sid, authorId: U2, body: "one", anchor: { col: 1, wire: 0 } });
  const c2 = await s.addComment({ shareId: sid, authorId: U1, body: "two", anchor: null });
  assert.equal(c1.authorName, null);
  assert.equal((await s.getComment(c2.id)).authorName, "Ann");
  assert.deepEqual((await s.listComments(sid)).map((c) => c.body), ["one", "two"]);
  assert.equal(await s.deleteComment(c1.id), true);
  assert.equal(await s.deleteComment(c1.id), false);
  assert.equal(await s.getComment(c1.id), null);
  assert.deepEqual((await s.listComments(sid)).map((c) => c.body), ["two"]);
  assert.equal(await s.countComments(sid), 1);
});

test("memory: class posts newest first, delete scoped to the class", async () => {
  const s = mem();
  const a = await s.addClassPost({ classId: "c1", authorId: U1, kind: "note", title: "A", body: "b" });
  const b = await s.addClassPost({ classId: "c1", authorId: U1, kind: "challenge", title: "B", challengeId: "ch" });
  assert.equal(a.authorName, "Ann");
  assert.deepEqual((await s.listClassPosts("c1")).map((p) => p.title), ["B", "A"]);
  assert.deepEqual(await s.listClassPosts("c2"), []);
  assert.equal(await s.deleteClassPost("c2", a.id), false);
  assert.equal(await s.deleteClassPost("c1", a.id), true);
  assert.equal((await s.listClassPosts("c1")).length, 1);
  assert.equal(b.challengeId, "ch");
});

test("memory: rooms add the owner as a member, invite code format, join and leave", async () => {
  const s = mem();
  const r = await s.createRoom(U1, "Lab");
  assert.match(r.inviteCode, INVITE_CODE_RE);
  assert.equal(r.role, "owner");
  assert.equal(r.memberCount, 1);
  assert.equal(r.channel, `room:${r.id}`);
  assert.equal(await s.countOwnedRooms(U1), 1);
  assert.equal(await s.countOwnedRooms(U2), 0);
  const found = await s.findRoomByInvite(r.inviteCode);
  assert.equal(found.id, r.id);
  assert.equal(await s.findRoomByInvite("NOPE"), null);
  await s.addRoomMember(r.id, U2, "editor");
  await s.addRoomMember(r.id, U2, "editor");
  const room = await s.getRoom(r.id);
  assert.deepEqual(room.members.map((m) => [m.userId, m.role, m.displayName]), [[U1, "owner", "Ann"], [U2, "editor", null]]);
  const mine = await s.listRooms(U2);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].role, "editor");
  assert.equal(mine[0].inviteCode, null);
  assert.equal(mine[0].memberCount, 2);
  assert.equal((await s.listRooms(U1))[0].inviteCode, r.inviteCode);
  assert.equal(await s.removeRoomMember(r.id, U2), true);
  assert.equal(await s.removeRoomMember(r.id, U2), false);
  assert.equal(await s.getRoom("missing"), null);
});

test("memory: snapshot compare-and-set returns null on a seq mismatch", async () => {
  const s = mem();
  const r = await s.createRoom(U1, "Lab");
  assert.deepEqual(await s.getSnapshot(r.id), { seq: 0, state: null, updatedAt: null });
  assert.equal(await s.putSnapshot(r.id, 0, Buffer.from([1, 2, 3])), 1);
  assert.equal(await s.putSnapshot(r.id, 0, Buffer.from([9])), null);
  assert.equal(await s.putSnapshot("missing", 0, Buffer.from([9])), null);
  const snap = await s.getSnapshot(r.id);
  assert.equal(snap.seq, 1);
  assert.deepEqual([...snap.state], [1, 2, 3]);
  assert.ok(snap.updatedAt);
  assert.equal(await s.putSnapshot(r.id, 1, Buffer.from([4])), 2);
});

test("supabase: putSnapshot writes bytea as \\x hex, filters on seq, null on zero rows", async () => {
  const client = fakeClient(() => ({ data: [{ snapshot_seq: 5 }], error: null }));
  const s = createCollabStore(client);
  assert.equal(await s.putSnapshot("r1", 4, Buffer.from([0xde, 0xad, 0x00])), 5);
  const q = client.calls[0];
  assert.equal(q.table, "rooms");
  const row = op(q, "update")[1];
  assert.equal(row.snapshot, "\\xdead00");
  assert.equal(row.snapshot_seq, 5);
  assert.ok(row.snapshot_updated_at && row.updated_at);
  const eqs = q.ops.filter((o) => o[0] === "eq").map((o) => [o[1], o[2]]);
  assert.deepEqual(eqs, [["id", "r1"], ["snapshot_seq", 4]]);
  assert.deepEqual(op(q, "select").slice(1), ["snapshot_seq"]);

  const none = createCollabStore(fakeClient(() => ({ data: [], error: null })));
  assert.equal(await none.putSnapshot("r1", 4, Buffer.from([1])), null);
});

test("supabase: getSnapshot parses the \\x hex string back to a Buffer", async () => {
  const client = fakeClient(() => ({ data: { snapshot: "\\xdead00", snapshot_seq: 3, snapshot_updated_at: "t" }, error: null }));
  const snap = await createCollabStore(client).getSnapshot("r1");
  assert.equal(snap.seq, 3);
  assert.equal(snap.updatedAt, "t");
  assert.ok(Buffer.isBuffer(snap.state));
  assert.deepEqual([...snap.state], [0xde, 0xad, 0x00]);
  const empty = fakeClient(() => ({ data: { snapshot: null, snapshot_seq: 0, snapshot_updated_at: null }, error: null }));
  assert.deepEqual(await createCollabStore(empty).getSnapshot("r1"), { seq: 0, state: null, updatedAt: null });
});

test("supabase: createShare writes a 22-char token and snake_case columns", async () => {
  const client = fakeClient((q) => ({ data: { token: op(q, "insert")[1].token, kind: "circuit", title: null, created_at: "t" }, error: null }));
  const r = await createCollabStore(client).createShare({ ownerId: U1, kind: "circuit", payload: { circuit: { cols: [] } } });
  const row = op(client.calls[0], "insert")[1];
  assert.match(row.token, SHARE_TOKEN_RE);
  assert.equal(row.owner_id, U1);
  assert.equal(row.title, null);
  assert.equal(r.path, `/s/${row.token}`);
});

test("supabase: comments list filters out soft-deleted rows", async () => {
  const client = fakeClient((q) => (q.table === "profiles"
    ? { data: [{ id: U1, display_name: "Ann" }], error: null }
    : { data: [{ id: "c1", share_id: "s1", author_id: U1, body: "hi", anchor: null, created_at: "t" }], error: null }));
  const list = await createCollabStore(client).listComments("s1");
  const q = client.calls[0];
  assert.equal(q.table, "share_comments");
  assert.ok(q.ops.some((o) => o[0] === "is" && o[1] === "deleted_at" && o[2] === null));
  assert.deepEqual(list, [{ id: "c1", shareId: "s1", authorId: U1, authorName: "Ann", body: "hi", anchor: null, createdAt: "t" }]);
});

test("supabase: revokeShare checks the returned rows", async () => {
  const none = createCollabStore(fakeClient(() => ({ data: [], error: null })));
  assert.equal(await none.revokeShare(U1, "tok"), false);
  const one = createCollabStore(fakeClient(() => ({ data: [{ id: "s1" }], error: null })));
  assert.equal(await one.revokeShare(U1, "tok"), true);
});

test("supabase: createRoom retries an invite collision, then adds the owner member", async () => {
  let n = 0;
  const client = fakeClient((q) => {
    if (q.table === "rooms") {
      n++;
      if (n < 2) return { data: null, error: { code: "23505", message: "dup" } };
      const r = op(q, "insert")[1];
      return { data: { id: "r1", owner_id: r.owner_id, title: r.title, invite_code: r.invite_code, created_at: "t", updated_at: "t" }, error: null };
    }
    return { data: null, error: null };
  });
  const room = await createCollabStore(client, { log: () => {} }).createRoom(U1, "Lab");
  assert.equal(n, 2);
  assert.match(room.inviteCode, INVITE_CODE_RE);
  assert.equal(room.memberCount, 1);
  const m = client.calls.find((c) => c.table === "room_members");
  assert.deepEqual(op(m, "insert")[1], { room_id: "r1", user_id: U1, role: "owner" });
});

test("supabase: an error maps to DATA_ERROR without leaking detail", async () => {
  const client = fakeClient(() => ({ data: null, error: { message: "secret detail", code: "XX" } }));
  await assert.rejects(createCollabStore(client, { log: () => {} }).getRoom("r1"), (e) => e.code === "DATA_ERROR" && !/secret/.test(e.message));
});
