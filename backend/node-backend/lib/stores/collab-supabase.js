/**
 * CollabStore over a supabase-js service-role client. Maps snake_case columns to the
 * camelCase shapes in lib/types.js. Stores never decide policy; routes do.
 * @typedef {import("../types").CollabStore} CollabStore
 */
const crypto = require("node:crypto");
const { HttpError } = require("../http");

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INSERT_TRIES = 3;
const UNIQUE_VIOLATION = "23505";
const MAX_COMMENTS = 500;

const newInviteCode = () => {
  let s = "";
  for (let i = 0; i < 8; i++) s += INVITE_ALPHABET[crypto.randomInt(INVITE_ALPHABET.length)];
  return s;
};
const newToken = () => crypto.randomBytes(16).toString("base64url");

/** bytea goes out as "\\x<hex>" text. */
const toBytea = (buf) => "\\x" + Buffer.from(buf).toString("hex");
/** bytea comes back as "\\x<hex>" text (risk R5). */
function fromBytea(v) {
  if (v == null) return null;
  if (Buffer.isBuffer(v)) return v;
  if (typeof v === "string" && v.startsWith("\\x")) return Buffer.from(v.slice(2), "hex");
  throw new HttpError("DATA_ERROR", "Data service error");
}

const toSummary = (r) => ({ token: r.token, kind: r.kind, title: r.title ?? null, path: `/s/${r.token}`, createdAt: r.created_at });

/**
 * @param {any} client supabase-js client
 * @param {{log?: (...a: any[]) => void}} [opts]
 * @returns {CollabStore}
 */
function createCollabStore(client, opts = {}) {
  const log = opts.log || ((...a) => console.error(...a));

  /** Throws DATA_ERROR (generic message; detail logged) when the call failed. */
  function check(res, what) {
    if (res && res.error) {
      log(`[collab] ${what} failed:`, res.error.code || "", res.error.message || "");
      throw new HttpError("DATA_ERROR", "Data service error");
    }
    return res ? res.data : null;
  }

  /** Runs make(row-with-fresh-secret) and retries on a unique violation. */
  async function insertRetry(make, what) {
    for (let attempt = 1; attempt <= INSERT_TRIES; attempt++) {
      const res = await make();
      if (res.error && res.error.code === UNIQUE_VIOLATION && attempt < INSERT_TRIES) continue;
      return check(res, what);
    }
    throw new HttpError("DATA_ERROR", "Data service error");
  }

  async function nameMap(ids) {
    const uniq = [...new Set(ids.filter(Boolean))];
    const map = new Map();
    if (!uniq.length) return map;
    const ps = check(await client.from("profiles").select("id, display_name").in("id", uniq), "profiles") || [];
    for (const p of ps) map.set(p.id, p.display_name ?? null);
    return map;
  }

  const toComment = (r, names) => ({
    id: r.id, shareId: r.share_id, authorId: r.author_id, authorName: names.get(r.author_id) ?? null,
    body: r.body, anchor: r.anchor ?? null, createdAt: r.created_at,
  });

  async function memberRows(roomIds) {
    const rows = roomIds.length
      ? check(await client.from("room_members").select("room_id, user_id, role, joined_at").in("room_id", roomIds).order("joined_at", { ascending: true }), "room_members") || []
      : [];
    const by = new Map(roomIds.map((id) => [id, []]));
    for (const m of rows) by.get(m.room_id).push(m);
    return by;
  }

  const ROOM_COLS = "id, owner_id, title, invite_code, snapshot_seq, created_at, updated_at";

  async function toRoom(r) {
    const ms = (await memberRows([r.id])).get(r.id);
    const names = await nameMap(ms.map((m) => m.user_id));
    return {
      id: r.id, ownerId: r.owner_id, title: r.title, inviteCode: r.invite_code, snapshotSeq: Number(r.snapshot_seq),
      createdAt: r.created_at, updatedAt: r.updated_at,
      members: ms.map((m) => ({ userId: m.user_id, displayName: names.get(m.user_id) ?? null, role: m.role, joinedAt: m.joined_at })),
    };
  }

  const summarize = (r, role, count) => ({
    id: r.id, title: r.title, role, inviteCode: role === "owner" ? r.invite_code : null,
    memberCount: count, channel: `room:${r.id}`, createdAt: r.created_at, updatedAt: r.updated_at,
  });

  return {
    async createShare(row) {
      const r = await insertRetry(
        () => client.from("shares").insert({ token: newToken(), owner_id: row.ownerId, kind: row.kind, title: row.title ?? null, payload: row.payload }).select("token, kind, title, created_at").maybeSingle(),
        "createShare",
      );
      return toSummary(r);
    },

    async getShareByToken(token) {
      const r = check(await client.from("shares").select("id, token, owner_id, kind, title, payload, created_at").eq("token", token).is("revoked_at", null).maybeSingle(), "getShareByToken");
      if (!r) return null;
      const names = await nameMap([r.owner_id]);
      return { ...toSummary(r), id: r.id, ownerId: r.owner_id, payload: r.payload, ownerName: names.get(r.owner_id) ?? null };
    },

    async listShares(userId) {
      const rows = check(await client.from("shares").select("token, kind, title, created_at").eq("owner_id", userId).is("revoked_at", null).order("created_at", { ascending: false }), "listShares") || [];
      return rows.map(toSummary);
    },

    async countShares(userId) {
      const res = await client.from("shares").select("id", { count: "exact", head: true }).eq("owner_id", userId).is("revoked_at", null);
      if (res && res.error) check(res, "countShares");
      return res.count || 0;
    },

    async revokeShare(userId, token) {
      const rows = check(
        await client.from("shares").update({ revoked_at: new Date().toISOString() }).eq("token", token).eq("owner_id", userId).is("revoked_at", null).select("id"),
        "revokeShare",
      ) || [];
      return rows.length > 0;
    },

    async listComments(shareId) {
      const rows = check(
        await client.from("share_comments").select("id, share_id, author_id, body, anchor, created_at").eq("share_id", shareId).is("deleted_at", null).order("created_at", { ascending: true }).limit(MAX_COMMENTS),
        "listComments",
      ) || [];
      const names = await nameMap(rows.map((r) => r.author_id));
      return rows.map((r) => toComment(r, names));
    },

    async countComments(shareId) {
      const res = await client.from("share_comments").select("id", { count: "exact", head: true }).eq("share_id", shareId).is("deleted_at", null);
      if (res && res.error) check(res, "countComments");
      return res.count || 0;
    },

    async addComment(row) {
      const r = check(
        await client.from("share_comments").insert({ share_id: row.shareId, author_id: row.authorId, body: row.body, anchor: row.anchor ?? null }).select("id, share_id, author_id, body, anchor, created_at").maybeSingle(),
        "addComment",
      );
      return toComment(r, await nameMap([r.author_id]));
    },

    async getComment(id) {
      const r = check(await client.from("share_comments").select("id, share_id, author_id, body, anchor, created_at").eq("id", id).is("deleted_at", null).maybeSingle(), "getComment");
      return r ? toComment(r, await nameMap([r.author_id])) : null;
    },

    async deleteComment(id) {
      const rows = check(await client.from("share_comments").update({ deleted_at: new Date().toISOString() }).eq("id", id).is("deleted_at", null).select("id"), "deleteComment") || [];
      return rows.length > 0;
    },

    async listClassPosts(classId) {
      const rows = check(
        await client.from("class_posts").select("id, class_id, author_id, kind, title, body, share_id, challenge_id, created_at").eq("class_id", classId).order("created_at", { ascending: false }).limit(200),
        "listClassPosts",
      ) || [];
      return hydratePosts(rows);
    },

    async addClassPost(row) {
      const r = check(
        await client.from("class_posts").insert({
          class_id: row.classId, author_id: row.authorId, kind: row.kind, title: row.title, body: row.body ?? null,
          share_id: row.shareId ?? null, challenge_id: row.challengeId ?? null,
        }).select("id, class_id, author_id, kind, title, body, share_id, challenge_id, created_at").maybeSingle(),
        "addClassPost",
      );
      return (await hydratePosts([r]))[0];
    },

    async deleteClassPost(classId, postId) {
      const rows = check(await client.from("class_posts").delete().eq("id", postId).eq("class_id", classId).select("id"), "deleteClassPost") || [];
      return rows.length > 0;
    },

    async createRoom(userId, title) {
      const r = await insertRetry(
        () => client.from("rooms").insert({ owner_id: userId, title, invite_code: newInviteCode() }).select(ROOM_COLS).maybeSingle(),
        "createRoom",
      );
      const mres = await client.from("room_members").insert({ room_id: r.id, user_id: userId, role: "owner" });
      if (mres && mres.error) {
        await client.from("rooms").delete().eq("id", r.id); // do not leave an owner-less room behind
        check(mres, "createRoom owner member");
      }
      return summarize(r, "owner", 1);
    },

    /** New invite code for a room (persisted), so a code an owner-removed member knows stops working. */
    async rotateInviteCode(roomId) {
      const r = await insertRetry(
        () => client.from("rooms").update({ invite_code: newInviteCode() }).eq("id", roomId).select("invite_code").maybeSingle(),
        "rotateInviteCode",
      );
      return r ? r.invite_code : null;
    },

    async listRooms(userId) {
      const mine = check(await client.from("room_members").select("room_id, role").eq("user_id", userId), "my rooms") || [];
      if (!mine.length) return [];
      const ids = mine.map((m) => m.room_id);
      const rooms = check(await client.from("rooms").select(ROOM_COLS).in("id", ids).order("updated_at", { ascending: false }), "listRooms") || [];
      const counts = await memberRows(ids);
      const roleOf = new Map(mine.map((m) => [m.room_id, m.role]));
      return rooms.map((r) => summarize(r, roleOf.get(r.id), counts.get(r.id).length));
    },

    async countOwnedRooms(userId) {
      const res = await client.from("rooms").select("id", { count: "exact", head: true }).eq("owner_id", userId);
      if (res && res.error) check(res, "countOwnedRooms");
      return res.count || 0;
    },

    async getRoom(roomId) {
      const r = check(await client.from("rooms").select(ROOM_COLS).eq("id", roomId).maybeSingle(), "getRoom");
      return r ? toRoom(r) : null;
    },

    async findRoomByInvite(inviteCode) {
      const r = check(await client.from("rooms").select(ROOM_COLS).eq("invite_code", inviteCode).maybeSingle(), "findRoomByInvite");
      return r ? toRoom(r) : null;
    },

    async addRoomMember(roomId, userId, role) {
      let m = check(await client.from("room_members").select("user_id, role, joined_at").eq("room_id", roomId).eq("user_id", userId).maybeSingle(), "find member");
      if (!m) m = check(await client.from("room_members").insert({ room_id: roomId, user_id: userId, role }).select("user_id, role, joined_at").maybeSingle(), "addRoomMember");
      const names = await nameMap([userId]);
      return { userId: m.user_id, displayName: names.get(userId) ?? null, role: m.role, joinedAt: m.joined_at };
    },

    async removeRoomMember(roomId, userId) {
      const rows = check(await client.from("room_members").delete().eq("room_id", roomId).eq("user_id", userId).select("user_id"), "removeRoomMember") || [];
      return rows.length > 0;
    },

    async getSnapshot(roomId) {
      const r = check(await client.from("rooms").select("snapshot, snapshot_seq, snapshot_updated_at").eq("id", roomId).maybeSingle(), "getSnapshot");
      if (!r) return { seq: 0, state: null, updatedAt: null };
      return { seq: Number(r.snapshot_seq), state: fromBytea(r.snapshot), updatedAt: r.snapshot_updated_at ?? null };
    },

    async putSnapshot(roomId, baseSeq, bytes) {
      const at = new Date().toISOString();
      const rows = check(
        await client.from("rooms")
          .update({ snapshot: toBytea(bytes), snapshot_seq: baseSeq + 1, snapshot_updated_at: at, updated_at: at })
          .eq("id", roomId).eq("snapshot_seq", baseSeq)
          .select("snapshot_seq"),
        "putSnapshot",
      ) || [];
      return rows.length ? Number(rows[0].snapshot_seq) : null;
    },
  };

  async function hydratePosts(rows) {
    const names = await nameMap(rows.map((r) => r.author_id));
    const shareIds = [...new Set(rows.map((r) => r.share_id).filter(Boolean))];
    const tokens = new Map();
    if (shareIds.length) {
      const ss = check(await client.from("shares").select("id, token").in("id", shareIds), "post shares") || [];
      for (const s of ss) tokens.set(s.id, s.token);
    }
    return rows.map((r) => ({
      id: r.id, classId: r.class_id, authorId: r.author_id, authorName: names.get(r.author_id) ?? null, kind: r.kind, title: r.title,
      body: r.body ?? null, shareId: r.share_id ?? null, shareToken: tokens.get(r.share_id) ?? null, challengeId: r.challenge_id ?? null, createdAt: r.created_at,
    }));
  }
}

module.exports = { createCollabStore, toBytea, fromBytea };
