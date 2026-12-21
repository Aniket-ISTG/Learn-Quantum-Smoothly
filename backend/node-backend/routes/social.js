/**
 * Share links, comments and class posts.
 * Authorization lives here (the store uses the service role):
 *  - GET /api/shares/:token is the only anonymous route; it never returns the owner id;
 *  - revoke: owner only; comment delete: author or share owner; class posts: owner or member reads, owner writes;
 *  - every id and token is format-checked before any store call; not-yours is 404.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { requireStore } = require("../lib/router");
const { LIMITS, FRAMEWORKS, SHARE_TOKEN_RE, UUID_RE } = require("../lib/types");
const { CHALLENGES } = require("../content/challenges");

const MAX_TITLE = 120;
const MAX_POST_BODY = 4000;
const MAX_ANCHOR = 10000;
const POSTS_LISTED = 100;
const CHALLENGE_IDS = new Set(CHALLENGES.map((c) => c.id));

const invalid = (msg) => new HttpError(CODES.INVALID_REQUEST, msg);
const notFound = (what = "Not found.") => new HttpError(CODES.NOT_FOUND, what);
const isObject = (b) => b && typeof b === "object" && !Array.isArray(b);

/** Store reads are not guaranteed to expose collab methods when deps are partial. */
function requireCollab(ctx) {
  const store = requireStore(ctx);
  if (typeof store.getShareByToken !== "function") {
    throw new HttpError(CODES.DATA_NOT_CONFIGURED, "Collaboration storage is not configured.");
  }
  return store;
}

function checkToken(token) {
  if (typeof token !== "string" || !SHARE_TOKEN_RE.test(token)) throw notFound("Share not found.");
}

function cleanTitle(v, required) {
  if (v === undefined || v === null) {
    if (required) throw invalid(`title is required (1 to ${MAX_TITLE} characters).`);
    return null;
  }
  if (typeof v !== "string") throw invalid("title must be a string.");
  const t = v.trim();
  if (t.length === 0 && !required) return null;
  if (t.length < 1 || t.length > MAX_TITLE) throw invalid(`title must be 1 to ${MAX_TITLE} characters.`);
  return t;
}

function validateCircuit(c) {
  if (!isObject(c) || !Array.isArray(c.cols)) throw invalid("circuit must be an object with a cols array.");
  for (const col of c.cols) {
    if (!Array.isArray(col)) throw invalid("Every circuit column must be an array.");
    if (col.length > LIMITS.maxQubits) throw invalid(`A circuit can have at most ${LIMITS.maxQubits} wires.`);
  }
}

/** @returns {{kind: string, title: string | null, payload: object}} */
function parseShare(body) {
  if (!isObject(body)) throw invalid("A JSON object is required.");
  const title = cleanTitle(body.title, false);
  let payload;
  if (body.kind === "circuit") {
    validateCircuit(body.circuit);
    payload = { circuit: body.circuit };
  } else if (body.kind === "code") {
    if (!FRAMEWORKS.includes(body.framework)) throw invalid(`framework must be one of ${FRAMEWORKS.join(", ")}.`);
    if (typeof body.code !== "string" || body.code.length === 0) throw invalid("code is required.");
    if (Buffer.byteLength(body.code) > LIMITS.maxCodeBytes) throw invalid("code is too large.");
    payload = { framework: body.framework, code: body.code };
  } else {
    throw invalid('kind must be "circuit" or "code".');
  }
  if (Buffer.byteLength(JSON.stringify(payload)) > LIMITS.maxShareBytes) throw invalid("The shared content is too large.");
  return { kind: body.kind, title, payload };
}

function parseAnchor(a) {
  if (a === undefined || a === null) return null;
  const ok = (n) => Number.isInteger(n) && n >= 0 && n <= MAX_ANCHOR;
  if (!isObject(a) || !ok(a.col) || !ok(a.wire)) throw invalid("anchor must be { col, wire } with whole numbers or null.");
  return { col: a.col, wire: a.wire };
}

const author = (id, name) => ({ id, displayName: name ?? null });

function shapeComment(c, userId, shareOwnerId) {
  const mine = c.authorId === userId;
  return {
    id: c.id,
    author: author(c.authorId, c.authorName),
    body: c.body,
    anchor: c.anchor ?? null,
    createdAt: c.createdAt,
    mine,
    canDelete: mine || shareOwnerId === userId,
  };
}

const summaryOf = (s) => ({ token: s.token, kind: s.kind, title: s.title ?? null, path: s.path, createdAt: s.createdAt });

/** Anonymous callers are fine here; a bad or unavailable auth check just means "not signed in". */
async function optionalUser(ctx) {
  const header = ctx.req && ctx.req.headers && ctx.req.headers.authorization;
  if (!header || typeof ctx.deps.authenticate !== "function") return null;
  try {
    return (await ctx.deps.authenticate(ctx.req, ctx.deps)) || null;
  } catch {
    return null;
  }
}

/** Owner check for a comment's share: the store has no lookup by share id, so match through my own shares. */
async function ownsShareOfComment(store, userId, shareId) {
  const mine = await store.listShares(userId);
  for (let i = 0; i < mine.length; i += 25) {
    const found = await Promise.all(mine.slice(i, i + 25).map((s) => store.getShareByToken(s.token)));
    if (found.some((s) => s && s.id === shareId)) return true;
  }
  return false;
}

async function classForOwner(store, id) {
  if (!UUID_RE.test(id)) throw notFound("Class not found.");
  const found = await store.getClass(id);
  if (!found) throw notFound("Class not found.");
  return found;
}

async function shapePosts(store, rows) {
  const tokens = [...new Set(rows.map((p) => p.shareToken).filter(Boolean))];
  const shares = new Map();
  await Promise.all(tokens.map(async (t) => shares.set(t, await store.getShareByToken(t))));
  return rows.map((p) => {
    const s = p.shareToken ? shares.get(p.shareToken) : null;
    return {
      id: p.id,
      classId: p.classId,
      kind: p.kind,
      title: p.title,
      body: p.body ?? null,
      share: s ? summaryOf(s) : null,
      challengeId: p.challengeId ?? null,
      author: author(p.authorId, p.authorName),
      createdAt: p.createdAt,
    };
  });
}

/** @type {Route[]} */
const routes = [
  {
    method: "POST",
    path: "/api/shares",
    auth: "user",
    rate: LIMITS.rates.social,
    handler: async (ctx) => {
      const store = requireCollab(ctx);
      const row = parseShare(ctx.body);
      if ((await store.countShares(ctx.user.id)) >= LIMITS.maxSharesOwned) {
        throw new HttpError(CODES.CONFLICT, `You can have at most ${LIMITS.maxSharesOwned} share links. Revoke one first.`);
      }
      const share = await store.createShare({ ownerId: ctx.user.id, ...row });
      return { status: 200, body: { share } };
    },
  },
  {
    method: "GET",
    path: "/api/shares",
    auth: "user",
    handler: async (ctx) => {
      const store = requireCollab(ctx);
      return { status: 200, body: { shares: await store.listShares(ctx.user.id) } };
    },
  },
  {
    method: "GET",
    path: "/api/shares/:token",
    auth: "none",
    rate: LIMITS.rates.public,
    handler: async (ctx) => {
      checkToken(ctx.params.token);
      const store = requireCollab(ctx);
      const s = await store.getShareByToken(ctx.params.token);
      if (!s) throw notFound("Share not found.");
      const user = await optionalUser(ctx);
      return {
        status: 200,
        body: {
          share: { ...summaryOf(s), payload: s.payload, ownerName: s.ownerName ?? null, mine: !!user && user.id === s.ownerId },
        },
      };
    },
  },
  {
    method: "DELETE",
    path: "/api/shares/:token",
    auth: "user",
    handler: async (ctx) => {
      checkToken(ctx.params.token);
      const store = requireCollab(ctx);
      const revoked = await store.revokeShare(ctx.user.id, ctx.params.token);
      if (!revoked) throw notFound("Share not found.");
      return { status: 200, body: { revoked: true } };
    },
  },
  {
    method: "GET",
    path: "/api/shares/:token/comments",
    auth: "user",
    handler: async (ctx) => {
      checkToken(ctx.params.token);
      const store = requireCollab(ctx);
      const s = await store.getShareByToken(ctx.params.token);
      if (!s) throw notFound("Share not found.");
      const rows = await store.listComments(s.id);
      const comments = rows.slice(0, LIMITS.maxCommentsPerShare).map((c) => shapeComment(c, ctx.user.id, s.ownerId));
      return { status: 200, body: { comments } };
    },
  },
  {
    method: "POST",
    path: "/api/shares/:token/comments",
    auth: "user",
    rate: LIMITS.rates.social,
    handler: async (ctx) => {
      checkToken(ctx.params.token);
      const store = requireCollab(ctx);
      if (!isObject(ctx.body) || typeof ctx.body.body !== "string") throw invalid("body is required.");
      const text = ctx.body.body.trim();
      if (text.length < 1 || text.length > LIMITS.maxCommentChars) {
        throw invalid(`body must be 1 to ${LIMITS.maxCommentChars} characters.`);
      }
      const anchor = parseAnchor(ctx.body.anchor);
      const s = await store.getShareByToken(ctx.params.token);
      if (!s) throw notFound("Share not found.");
      if ((await store.countComments(s.id)) >= LIMITS.maxCommentsPerShare) {
        throw new HttpError(CODES.CONFLICT, `This share already has ${LIMITS.maxCommentsPerShare} comments.`);
      }
      const c = await store.addComment({ shareId: s.id, authorId: ctx.user.id, body: text, anchor });
      return { status: 200, body: { comment: shapeComment(c, ctx.user.id, s.ownerId) } };
    },
  },
  {
    method: "DELETE",
    path: "/api/comments/:id",
    auth: "user",
    handler: async (ctx) => {
      const id = ctx.params.id;
      if (!UUID_RE.test(id)) throw notFound("Comment not found.");
      const store = requireCollab(ctx);
      const c = await store.getComment(id);
      if (!c) throw notFound("Comment not found.");
      const allowed = c.authorId === ctx.user.id || (await ownsShareOfComment(store, ctx.user.id, c.shareId));
      if (!allowed) throw notFound("Comment not found.");
      return { status: 200, body: { deleted: await store.deleteComment(id) } };
    },
  },
  {
    method: "GET",
    path: "/api/classes/:id/posts",
    auth: "user",
    handler: async (ctx) => {
      const store = requireCollab(ctx);
      const found = await classForOwner(store, ctx.params.id);
      const me = ctx.user.id;
      if (found.class.instructorId !== me && !found.members.some((m) => m.userId === me)) throw notFound("Class not found.");
      const rows = (await store.listClassPosts(found.class.id)).slice(0, POSTS_LISTED);
      return { status: 200, body: { posts: await shapePosts(store, rows) } };
    },
  },
  {
    method: "POST",
    path: "/api/classes/:id/posts",
    auth: "instructor",
    rate: LIMITS.rates.social,
    handler: async (ctx) => {
      const store = requireCollab(ctx);
      const found = await classForOwner(store, ctx.params.id);
      if (found.class.instructorId !== ctx.user.id) throw notFound("Class not found.");
      const b = ctx.body;
      if (!isObject(b)) throw invalid("A JSON object is required.");
      if (!["circuit", "challenge", "note"].includes(b.kind)) throw invalid('kind must be "circuit", "challenge" or "note".');
      const title = cleanTitle(b.title, true);
      let body = null;
      if (b.body !== undefined && b.body !== null) {
        if (typeof b.body !== "string") throw invalid("body must be a string.");
        body = b.body.trim() || null;
        if (body && body.length > MAX_POST_BODY) throw invalid(`body must be at most ${MAX_POST_BODY} characters.`);
      }
      const row = { classId: found.class.id, authorId: ctx.user.id, kind: b.kind, title, body, shareId: null, challengeId: null };
      if (b.kind === "note") {
        if (!body) throw invalid("A note needs a body.");
      } else if (b.kind === "challenge") {
        if (typeof b.challengeId !== "string" || !CHALLENGE_IDS.has(b.challengeId)) throw invalid("Unknown challengeId.");
        row.challengeId = b.challengeId;
      } else {
        if (typeof b.shareToken !== "string" || !SHARE_TOKEN_RE.test(b.shareToken)) throw invalid("shareToken is not valid.");
        const s = await store.getShareByToken(b.shareToken);
        if (!s || s.ownerId !== ctx.user.id) throw invalid("shareToken does not match one of your live share links.");
        row.shareId = s.id;
      }
      const post = await store.addClassPost(row);
      const [shaped] = await shapePosts(store, [post]);
      return { status: 200, body: { post: shaped } };
    },
  },
  {
    method: "DELETE",
    path: "/api/classes/:id/posts/:postId",
    auth: "instructor",
    handler: async (ctx) => {
      const store = requireCollab(ctx);
      const found = await classForOwner(store, ctx.params.id);
      if (found.class.instructorId !== ctx.user.id) throw notFound("Class not found.");
      if (!UUID_RE.test(ctx.params.postId)) throw notFound("Post not found.");
      return { status: 200, body: { deleted: await store.deleteClassPost(found.class.id, ctx.params.postId) } };
    },
  },
];

module.exports = { routes };
