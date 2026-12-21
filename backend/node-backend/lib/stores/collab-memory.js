/**
 * In-memory CollabStore for tests. Same method names and shapes as collab-supabase.js.
 * @typedef {import("../types").CollabStore} CollabStore
 */
const crypto = require("node:crypto");

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_COMMENTS = 500;

function newInviteCode() {
  let s = "";
  for (let i = 0; i < 8; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return s;
}
const newToken = () => crypto.randomBytes(16).toString("base64url");
const now = () => new Date().toISOString();

/**
 * @param {{profiles?: Array<{id: string, displayName?: string | null}>}} [seed]
 * @returns {CollabStore}
 */
function createCollabMemory(seed = {}) {
  const names = new Map((seed.profiles || []).map((p) => [p.id, p.displayName ?? null]));
  const nameOf = (id) => names.get(id) ?? null;
  const shares = new Map(); // id -> row
  const comments = []; // rows
  const posts = []; // rows
  const rooms = new Map(); // id -> row
  const members = []; // {roomId, userId, role, joinedAt}
  let tick = 0;
  const stamp = () => `${now()}#${String(tick++).padStart(8, "0")}`; // keeps order stable within one ms
  const iso = (s) => s.split("#")[0];

  const toSummary = (s) => ({ token: s.token, kind: s.kind, title: s.title, path: `/s/${s.token}`, createdAt: iso(s.createdAt) });
  const toComment = (c) => ({ id: c.id, shareId: c.shareId, authorId: c.authorId, authorName: nameOf(c.authorId), body: c.body, anchor: c.anchor, createdAt: iso(c.createdAt) });
  const toPost = (p) => ({
    id: p.id, classId: p.classId, authorId: p.authorId, authorName: nameOf(p.authorId), kind: p.kind, title: p.title, body: p.body,
    shareId: p.shareId, shareToken: p.shareId && shares.has(p.shareId) ? shares.get(p.shareId).token : null,
    challengeId: p.challengeId, createdAt: iso(p.createdAt),
  });
  const roomMembers = (roomId) => members.filter((m) => m.roomId === roomId);
  const summarize = (r, userId) => {
    const mine = members.find((m) => m.roomId === r.id && m.userId === userId);
    const role = mine ? mine.role : "editor";
    return {
      id: r.id, title: r.title, role, inviteCode: role === "owner" ? r.inviteCode : null,
      memberCount: roomMembers(r.id).length, channel: `room:${r.id}`, createdAt: iso(r.createdAt), updatedAt: iso(r.updatedAt),
    };
  };
  const toRoom = (r) => ({
    id: r.id, ownerId: r.ownerId, title: r.title, inviteCode: r.inviteCode, snapshotSeq: r.snapshotSeq,
    createdAt: iso(r.createdAt), updatedAt: iso(r.updatedAt),
    members: roomMembers(r.id).map((m) => ({ userId: m.userId, displayName: nameOf(m.userId), role: m.role, joinedAt: iso(m.joinedAt) })),
  });

  return {
    async createShare(row) {
      const s = { id: crypto.randomUUID(), token: newToken(), ownerId: row.ownerId, kind: row.kind, title: row.title ?? null, payload: row.payload, createdAt: stamp(), revokedAt: null };
      shares.set(s.id, s);
      return toSummary(s);
    },
    async getShareByToken(token) {
      const s = [...shares.values()].find((x) => x.token === token && !x.revokedAt);
      return s ? { ...toSummary(s), id: s.id, ownerId: s.ownerId, payload: s.payload, ownerName: nameOf(s.ownerId) } : null;
    },
    async listShares(userId) {
      return [...shares.values()].filter((s) => s.ownerId === userId && !s.revokedAt).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).map(toSummary);
    },
    async countShares(userId) {
      return [...shares.values()].filter((s) => s.ownerId === userId && !s.revokedAt).length;
    },
    async revokeShare(userId, token) {
      const s = [...shares.values()].find((x) => x.token === token && x.ownerId === userId && !x.revokedAt);
      if (!s) return false;
      s.revokedAt = now();
      return true;
    },
    async listComments(shareId) {
      return comments.filter((c) => c.shareId === shareId && !c.deletedAt).slice(0, MAX_COMMENTS).map(toComment);
    },
    async countComments(shareId) {
      return comments.filter((c) => c.shareId === shareId && !c.deletedAt).length;
    },
    async addComment(row) {
      const c = { id: crypto.randomUUID(), shareId: row.shareId, authorId: row.authorId, body: row.body, anchor: row.anchor ?? null, createdAt: stamp(), deletedAt: null };
      comments.push(c);
      return toComment(c);
    },
    async getComment(id) {
      const c = comments.find((x) => x.id === id && !x.deletedAt);
      return c ? toComment(c) : null;
    },
    async deleteComment(id) {
      const c = comments.find((x) => x.id === id && !x.deletedAt);
      if (!c) return false;
      c.deletedAt = now();
      return true;
    },
    async listClassPosts(classId) {
      return posts.filter((p) => p.classId === classId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).map(toPost);
    },
    async addClassPost(row) {
      const p = {
        id: crypto.randomUUID(), classId: row.classId, authorId: row.authorId, kind: row.kind, title: row.title, body: row.body ?? null,
        shareId: row.shareId ?? null, challengeId: row.challengeId ?? null, createdAt: stamp(),
      };
      posts.push(p);
      return toPost(p);
    },
    async deleteClassPost(classId, postId) {
      const i = posts.findIndex((p) => p.id === postId && p.classId === classId);
      if (i < 0) return false;
      posts.splice(i, 1);
      return true;
    },
    async createRoom(userId, title) {
      let inviteCode = newInviteCode();
      while ([...rooms.values()].some((r) => r.inviteCode === inviteCode)) inviteCode = newInviteCode();
      const t = stamp();
      const r = { id: crypto.randomUUID(), ownerId: userId, title, inviteCode, snapshot: null, snapshotSeq: 0, snapshotUpdatedAt: null, createdAt: t, updatedAt: t };
      rooms.set(r.id, r);
      members.push({ roomId: r.id, userId, role: "owner", joinedAt: t });
      return summarize(r, userId);
    },
    async listRooms(userId) {
      return members
        .filter((m) => m.userId === userId && rooms.has(m.roomId))
        .map((m) => rooms.get(m.roomId))
        .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
        .map((r) => summarize(r, userId));
    },
    async countOwnedRooms(userId) {
      return [...rooms.values()].filter((r) => r.ownerId === userId).length;
    },
    async getRoom(roomId) {
      const r = rooms.get(roomId);
      return r ? toRoom(r) : null;
    },
    async findRoomByInvite(inviteCode) {
      const r = [...rooms.values()].find((x) => x.inviteCode === inviteCode);
      return r ? toRoom(r) : null;
    },
    async addRoomMember(roomId, userId, role) {
      let m = members.find((x) => x.roomId === roomId && x.userId === userId);
      if (!m) {
        m = { roomId, userId, role, joinedAt: stamp() };
        members.push(m);
      }
      return { userId: m.userId, displayName: nameOf(userId), role: m.role, joinedAt: iso(m.joinedAt) };
    },
    /** New invite code for a room, so a code an owner-removed member knows stops working. */
    async rotateInviteCode(roomId) {
      const r = rooms.get(roomId);
      if (!r) return null;
      let inviteCode = newInviteCode();
      while ([...rooms.values()].some((x) => x.inviteCode === inviteCode)) inviteCode = newInviteCode();
      r.inviteCode = inviteCode;
      r.updatedAt = new Date().toISOString();
      return inviteCode;
    },
    async removeRoomMember(roomId, userId) {
      const i = members.findIndex((x) => x.roomId === roomId && x.userId === userId);
      if (i < 0) return false;
      members.splice(i, 1);
      return true;
    },
    async getSnapshot(roomId) {
      const r = rooms.get(roomId);
      if (!r) return { seq: 0, state: null, updatedAt: null };
      return { seq: r.snapshotSeq, state: r.snapshot, updatedAt: r.snapshotUpdatedAt };
    },
    async putSnapshot(roomId, baseSeq, bytes) {
      const r = rooms.get(roomId);
      if (!r || r.snapshotSeq !== baseSeq) return null;
      r.snapshot = Buffer.from(bytes);
      r.snapshotSeq = baseSeq + 1;
      r.snapshotUpdatedAt = now();
      r.updatedAt = stamp();
      return r.snapshotSeq;
    },
  };
}

module.exports = { createCollabMemory };
