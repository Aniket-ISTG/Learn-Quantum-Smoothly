/**
 * In-memory Store for tests. Same method names and shapes as lib/store-supabase.js.
 * @typedef {import("./types").Store} Store
 */
const crypto = require("node:crypto");
const { GRADER_VERSION } = require("./types");

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newJoinCode() {
  let s = "";
  for (let i = 0; i < 8; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return s;
}

/**
 * @param {{profiles?: Array<{id: string, email?: string | null, displayName?: string | null, role?: "learner"|"instructor"}>}} [seed]
 * @returns {Store}
 */
function createMemoryStore(seed = {}) {
  const profiles = new Map();
  for (const p of seed.profiles || []) {
    profiles.set(p.id, { id: p.id, email: p.email ?? null, displayName: p.displayName ?? null, role: p.role || "learner" });
  }
  const lessons = new Map(); // `${userId}|${lessonId}` -> LessonProgress & {userId}
  const quizAttempts = [];
  const submissions = [];
  const classes = new Map(); // id -> {id, name, instructorId, joinCode, createdAt}
  const members = []; // {classId, userId, joinedAt}
  const qbraidDays = new Map(); // day -> jobs

  const summary = (c, userId) => {
    const owner = c.instructorId === userId;
    return {
      id: c.id,
      name: c.name,
      role: owner ? "owner" : "member",
      joinCode: owner ? c.joinCode : null,
      memberCount: members.filter((m) => m.classId === c.id).length,
      createdAt: c.createdAt,
    };
  };

  return {
    async getProfile(userId) {
      const p = profiles.get(userId);
      return p ? { ...p } : null;
    },

    async listLessonProgress(userId) {
      return [...lessons.values()]
        .filter((l) => l.userId === userId)
        .map(({ userId: _u, ...rest }) => ({ ...rest }));
    },

    async upsertLessonProgress(userId, lessonId, status, timeSpentS) {
      const key = `${userId}|${lessonId}`;
      const now = new Date().toISOString();
      const prev = lessons.get(key);
      const finalStatus = prev && prev.status === "completed" ? "completed" : status;
      const row = {
        userId,
        lessonId,
        moduleId: lessonId.split("/")[0],
        status: finalStatus,
        timeSpentS: (prev ? prev.timeSpentS : 0) + (timeSpentS || 0),
        completedAt: prev && prev.completedAt ? prev.completedAt : finalStatus === "completed" ? now : null,
        updatedAt: now,
      };
      lessons.set(key, row);
      const { userId: _u, ...out } = row;
      return out;
    },

    async insertQuizAttempt(row) {
      const rec = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), graderVersion: GRADER_VERSION, ...row };
      quizAttempts.push(rec);
      return { id: rec.id, createdAt: rec.createdAt };
    },

    async listQuizAttempts(userId) {
      return quizAttempts.filter((a) => a.userId === userId).map((a) => ({ ...a })).reverse();
    },

    async insertSubmission(row) {
      const rec = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), ...row };
      submissions.push(rec);
      return { id: rec.id, createdAt: rec.createdAt };
    },

    async listSubmissions(userId) {
      return submissions.filter((a) => a.userId === userId).map((a) => ({ ...a })).reverse();
    },

    async createClass(userId, name) {
      let joinCode = newJoinCode();
      while ([...classes.values()].some((c) => c.joinCode === joinCode)) joinCode = newJoinCode();
      const c = { id: crypto.randomUUID(), name, instructorId: userId, joinCode, createdAt: new Date().toISOString() };
      classes.set(c.id, c);
      return summary(c, userId);
    },

    async listClasses(userId) {
      const out = [];
      for (const c of classes.values()) {
        if (c.instructorId === userId || members.some((m) => m.classId === c.id && m.userId === userId)) out.push(summary(c, userId));
      }
      return out;
    },

    async joinClass(userId, joinCode) {
      const c = [...classes.values()].find((x) => x.joinCode === joinCode);
      if (!c) return null;
      if (c.instructorId !== userId && !members.some((m) => m.classId === c.id && m.userId === userId)) {
        members.push({ classId: c.id, userId, joinedAt: new Date().toISOString() });
      }
      return summary(c, userId);
    },

    async getClass(classId) {
      const c = classes.get(classId);
      if (!c) return null;
      return {
        class: { ...c },
        members: members
          .filter((m) => m.classId === classId)
          .map((m) => ({ userId: m.userId, joinedAt: m.joinedAt, displayName: (profiles.get(m.userId) || {}).displayName ?? null })),
      };
    },

    async removeMember(classId, userId) {
      const i = members.findIndex((m) => m.classId === classId && m.userId === userId);
      if (i < 0) return false;
      members.splice(i, 1);
      return true;
    },

    async listActivityForUsers(userIds) {
      const out = new Map();
      for (const id of userIds) {
        out.set(id, {
          lessons: await this.listLessonProgress(id),
          quizAttempts: await this.listQuizAttempts(id),
          submissions: await this.listSubmissions(id),
        });
      }
      return out;
    },

    async bumpQbraidUsage(day, limit) {
      const n = qbraidDays.get(day) || 0;
      if (!(limit > 0) || n >= limit) return false;
      qbraidDays.set(day, n + 1);
      return true;
    },
  };
}

module.exports = { createMemoryStore, newJoinCode, JOIN_CODE_ALPHABET: ALPHABET };
