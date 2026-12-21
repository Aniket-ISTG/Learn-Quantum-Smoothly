/**
 * Co-edit rooms: create, list, read, join by invite code, snapshot compare-and-set, member removal.
 * Authorization lives here (the store uses the service role), and room_members rows are the only thing
 * Supabase Realtime checks, so every route that adds or removes a member is authorisation code:
 *  - read, snapshot PUT: members only, anyone else gets 404;
 *  - join: needs the invite code, idempotent, capped at LIMITS.maxRoomMembers;
 *  - remove: the owner removes anyone but themself; a member removes only themself;
 *  - the invite code is only ever returned to the owner;
 *  - snapshot bytes are opaque (no Yjs here): base64 validity and the decoded size cap only.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { requireStore } = require("../lib/router");
const { LIMITS, UUID_RE, INVITE_CODE_RE } = require("../lib/types");

const MAX_TITLE = 120;
const MAX_REQUEST_BYTES = 800000;
const MAX_BASE64_CHARS = Math.ceil(LIMITS.maxSnapshotBytes / 3) * 4;
const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/**
 * Owner-removed users per room (roomId -> Set of userIds). Join refuses them, because they still know the invite
 * code. The real guard is rotateInviteCode below, which is persisted: after an owner removes someone the old
 * code no longer finds the room, across restarts and instances. This map only adds a fast in-process check.
 */
const removedByOwner = new Map();

const invalid = (msg) => new HttpError(CODES.INVALID_REQUEST, msg);
const notFound = () => new HttpError(CODES.NOT_FOUND, "Room not found.");
const isObject = (b) => b && typeof b === "object" && !Array.isArray(b);

function requireCollab(ctx) {
  const store = requireStore(ctx);
  if (typeof store.getRoom !== "function") {
    throw new HttpError(CODES.DATA_NOT_CONFIGURED, "Collaboration storage is not configured.");
  }
  return store;
}

/** @returns {import("../lib/types").RoomSummary} */
function summarize(room, userId) {
  const mine = room.members.find((m) => m.userId === userId);
  const role = mine ? mine.role : "editor";
  return {
    id: room.id,
    title: room.title,
    role,
    inviteCode: role === "owner" ? room.inviteCode : null,
    memberCount: room.members.length,
    channel: `room:${room.id}`,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
  };
}

/** Loads a room the caller belongs to; unknown id, malformed id and non-member are all the same 404. */
async function memberRoom(ctx, store) {
  const id = ctx.params.id;
  if (!UUID_RE.test(id)) throw notFound();
  const room = await store.getRoom(id);
  if (!room || !room.members.some((m) => m.userId === ctx.user.id)) throw notFound();
  return room;
}

function decodeState(state) {
  if (typeof state !== "string" || state.length === 0) throw invalid("state must be a non-empty base64 string.");
  if (state.length > MAX_BASE64_CHARS) throw invalid(`state must decode to at most ${LIMITS.maxSnapshotBytes} bytes.`);
  if (!BASE64_RE.test(state)) throw invalid("state must be valid base64.");
  const bytes = Buffer.from(state, "base64");
  if (bytes.length === 0 || bytes.length > LIMITS.maxSnapshotBytes) {
    throw invalid(`state must decode to 1 to ${LIMITS.maxSnapshotBytes} bytes.`);
  }
  return bytes;
}

/** @type {Route[]} */
const routes = [
  {
    method: "POST",
    path: "/api/rooms",
    auth: "user",
    rate: LIMITS.rates.rooms,
    handler: async (ctx) => {
      const store = requireCollab(ctx);
      if (!isObject(ctx.body) || typeof ctx.body.title !== "string") throw invalid("title is required.");
      const title = ctx.body.title.trim();
      if (title.length < 1 || title.length > MAX_TITLE) throw invalid(`title must be 1 to ${MAX_TITLE} characters.`);
      if ((await store.countOwnedRooms(ctx.user.id)) >= LIMITS.maxRoomsOwned) {
        throw new HttpError(CODES.CONFLICT, `You can own at most ${LIMITS.maxRoomsOwned} rooms. Delete one first.`);
      }
      return { status: 200, body: { room: await store.createRoom(ctx.user.id, title) } };
    },
  },
  {
    method: "GET",
    path: "/api/rooms",
    auth: "user",
    handler: async (ctx) => {
      const store = requireCollab(ctx);
      return { status: 200, body: { rooms: await store.listRooms(ctx.user.id) } };
    },
  },
  {
    method: "POST",
    path: "/api/rooms/join",
    auth: "user",
    rate: LIMITS.rates.rooms,
    handler: async (ctx) => {
      const store = requireCollab(ctx);
      if (!isObject(ctx.body) || typeof ctx.body.inviteCode !== "string") throw invalid("inviteCode is required.");
      const code = ctx.body.inviteCode.trim().toUpperCase();
      // A malformed code can never match a room, so it never reaches the store.
      if (!INVITE_CODE_RE.test(code)) throw new HttpError(CODES.NOT_FOUND, "No room has that invite code.");
      const found = await store.findRoomByInvite(code);
      if (!found) throw new HttpError(CODES.NOT_FOUND, "No room has that invite code.");
      if (removedByOwner.get(found.id)?.has(ctx.user.id)) throw new HttpError(CODES.NOT_FOUND, "No room has that invite code.");
      let room = found;
      if (!found.members.some((m) => m.userId === ctx.user.id)) {
        if (found.members.length >= LIMITS.maxRoomMembers) {
          throw new HttpError(CODES.CONFLICT, `This room already has ${LIMITS.maxRoomMembers} members.`);
        }
        await store.addRoomMember(found.id, ctx.user.id, "editor");
        room = (await store.getRoom(found.id)) || found;
      }
      return { status: 200, body: { room: summarize(room, ctx.user.id) } };
    },
  },
  {
    method: "GET",
    path: "/api/rooms/:id",
    auth: "user",
    handler: async (ctx) => {
      const store = requireCollab(ctx);
      const room = await memberRoom(ctx, store);
      const snap = await store.getSnapshot(room.id);
      return {
        status: 200,
        body: {
          room: summarize(room, ctx.user.id),
          members: room.members.map((m) => ({ userId: m.userId, displayName: m.displayName ?? null, role: m.role, joinedAt: m.joinedAt })),
          snapshot: {
            seq: snap.seq,
            state: snap.state ? Buffer.from(snap.state).toString("base64") : null,
            updatedAt: snap.updatedAt ?? null,
          },
        },
      };
    },
  },
  {
    method: "PUT",
    path: "/api/rooms/:id/snapshot",
    auth: "user",
    rate: LIMITS.rates.snapshot,
    maxBytes: MAX_REQUEST_BYTES,
    handler: async (ctx) => {
      const store = requireCollab(ctx);
      const room = await memberRoom(ctx, store); // membership first, so a non-member learns nothing from validation errors
      if (!isObject(ctx.body)) throw invalid("A JSON object is required.");
      const { baseSeq, state } = ctx.body;
      if (!Number.isSafeInteger(baseSeq) || baseSeq < 0) throw invalid("baseSeq must be a whole number, 0 or more.");
      const bytes = decodeState(state);
      const seq = await store.putSnapshot(room.id, baseSeq, bytes);
      if (seq === null || seq === undefined) {
        throw new HttpError(CODES.CONFLICT, "The room changed since you last read it. Re-read, apply your changes and retry.");
      }
      return { status: 200, body: { seq } };
    },
  },
  {
    method: "DELETE",
    path: "/api/rooms/:id/members/:userId",
    auth: "user",
    handler: async (ctx) => {
      const store = requireCollab(ctx);
      const room = await memberRoom(ctx, store);
      const me = ctx.user.id;
      const target = ctx.params.userId;
      const owner = room.ownerId === me;
      if (!owner && target !== me) throw new HttpError(CODES.FORBIDDEN, "Only the room owner can remove other members.");
      if (owner && target === me) throw invalid("The owner cannot leave their own room.");
      // Only ids that are members reach the store.
      if (!room.members.some((m) => m.userId === target)) return { status: 200, body: { removed: false } };
      const removed = await store.removeRoomMember(room.id, target);
      if (owner && target !== me && removed) {
        if (!removedByOwner.has(room.id)) removedByOwner.set(room.id, new Set());
        removedByOwner.get(room.id).add(target);
        // The removed member knows the current code; replace it so the ban survives restarts (audit b07-A1).
        await store.rotateInviteCode(room.id);
      }
      return { status: 200, body: { removed } };
    },
  },
];

module.exports = { routes };
