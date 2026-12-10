/**
 * Classes: list, create, join by code, owner analytics, remove member.
 * Authorization lives here (the store uses the service role):
 *  - class analytics: owner only; an instructor who is not the owner gets 404, learners 403 (router);
 *  - remove: the owner or the member themself; any other member 403, anyone outside the class 404;
 *  - member rows are read only for the owner's own class members.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { requireStore } = require("../lib/router");
const { summarizeClass } = require("../lib/analytics");

const MAX_NAME = 80;
const MAX_CODE = 64;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const invalid = (msg) => new HttpError(CODES.INVALID_REQUEST, msg);
const notFound = () => new HttpError(CODES.NOT_FOUND, "Class not found.");
const isObject = (b) => b && typeof b === "object" && !Array.isArray(b);

/** @type {Route[]} */
const routes = [
  {
    method: "GET",
    path: "/api/classes",
    auth: "user",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      return { status: 200, body: { classes: await store.listClasses(ctx.user.id) } };
    },
  },
  {
    method: "POST",
    path: "/api/classes",
    auth: "instructor",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      if (!isObject(ctx.body) || typeof ctx.body.name !== "string") throw invalid("name is required.");
      const name = ctx.body.name.trim();
      if (name.length < 1 || name.length > MAX_NAME) throw invalid(`name must be 1 to ${MAX_NAME} characters.`);
      return { status: 200, body: { class: await store.createClass(ctx.user.id, name) } };
    },
  },
  {
    method: "POST",
    path: "/api/classes/join",
    auth: "user",
    rate: 10,
    handler: async (ctx) => {
      const store = requireStore(ctx);
      if (!isObject(ctx.body) || typeof ctx.body.joinCode !== "string") throw invalid("joinCode is required.");
      const code = ctx.body.joinCode.trim().toUpperCase();
      if (code.length < 1 || code.length > MAX_CODE) throw invalid("joinCode is not valid.");
      const cls = await store.joinClass(ctx.user.id, code);
      if (!cls) throw new HttpError(CODES.NOT_FOUND, "No class has that join code.");
      return { status: 200, body: { class: cls } };
    },
  },
  {
    method: "GET",
    path: "/api/classes/:id/analytics",
    auth: "instructor",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const id = ctx.params.id;
      if (!UUID_RE.test(id)) throw notFound();
      const found = await store.getClass(id);
      if (!found || found.class.instructorId !== ctx.user.id) throw notFound();

      const members = found.members;
      const rows = new Map();
      await Promise.all(
        members.map(async (m) => {
          const [lessons, quizAttempts, submissions] = await Promise.all([
            store.listLessonProgress(m.userId),
            store.listQuizAttempts(m.userId),
            store.listSubmissions(m.userId),
          ]);
          rows.set(m.userId, { lessons, quizAttempts, submissions });
        }),
      );
      const summary = {
        id: found.class.id,
        name: found.class.name,
        role: "owner",
        joinCode: found.class.joinCode,
        memberCount: members.length,
        createdAt: found.class.createdAt,
      };
      return { status: 200, body: summarizeClass(summary, members, rows) };
    },
  },
  {
    method: "DELETE",
    path: "/api/classes/:id/members/:userId",
    auth: "user",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const { id, userId } = ctx.params;
      if (!UUID_RE.test(id)) throw notFound();
      const found = await store.getClass(id);
      if (!found) throw notFound();
      const me = ctx.user.id;
      const owner = found.class.instructorId === me;
      const isMember = found.members.some((m) => m.userId === me);
      if (!owner && !isMember) throw notFound();
      if (!owner && userId !== me) throw new HttpError(CODES.FORBIDDEN, "Only the class owner can remove other members.");
      // Only ids that are members reach the store, so malformed ids never hit the database.
      if (!found.members.some((m) => m.userId === userId)) return { status: 200, body: { removed: false } };
      return { status: 200, body: { removed: await store.removeMember(id, userId) } };
    },
  },
];

module.exports = { routes };
