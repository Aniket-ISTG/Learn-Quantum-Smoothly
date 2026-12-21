/**
 * Store over a supabase-js service-role client. Maps snake_case columns to the
 * camelCase shapes in lib/types.js. Only calls listed in .ccgu/plan/backend.md "API rules".
 * @typedef {import("./types").Store} Store
 */
const crypto = require("node:crypto");
const { HttpError } = require("./http");
const { GRADER_VERSION } = require("./types");

const JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const JOIN_CODE_TRIES = 3;
const UNIQUE_VIOLATION = "23505";

function newJoinCode() {
  let s = "";
  for (let i = 0; i < 8; i++) s += JOIN_CODE_ALPHABET[crypto.randomInt(JOIN_CODE_ALPHABET.length)];
  return s;
}

const toProgress = (r) => ({
  lessonId: r.lesson_id,
  moduleId: r.module_id,
  status: r.status,
  timeSpentS: r.time_spent_s,
  completedAt: r.completed_at ?? null,
  updatedAt: r.updated_at,
});

const toAttempt = (r) => ({
  id: r.id, userId: r.user_id, quizId: r.quiz_id, moduleId: r.module_id, score: Number(r.score),
  correct: r.correct, total: r.total, createdAt: r.created_at,
});

const toSubmission = (r) => ({
  id: r.id, userId: r.user_id, challengeId: r.challenge_id, moduleId: r.module_id, kind: r.kind,
  passed: r.passed, score: Number(r.score), cases: r.cases, graderVersion: r.grader_version, createdAt: r.created_at,
});

const ACTIVITY_CHUNK = 100;
const ACTIVITY_PAGE = 1000; // PostgREST default max-rows

/**
 * @param {any} client supabase-js client
 * @param {{log?: (...a: any[]) => void}} [opts]
 * @returns {Store}
 */
function createSupabaseStore(client, opts = {}) {
  const log = opts.log || ((...a) => console.error(...a));

  /** Throws DATA_ERROR (generic message; detail logged) when the call failed. */
  function check(res, what) {
    if (res && res.error) {
      log(`[store] ${what} failed:`, res.error.code || "", res.error.message || "");
      throw new HttpError("DATA_ERROR", "Data service error");
    }
    return res ? res.data : null;
  }

  async function memberCounts(classIds) {
    const counts = new Map(classIds.map((id) => [id, 0]));
    if (!classIds.length) return counts;
    const rows = check(await client.from("class_members").select("class_id").in("class_id", classIds), "class_members count") || [];
    for (const r of rows) counts.set(r.class_id, (counts.get(r.class_id) || 0) + 1);
    return counts;
  }

  const summarize = (c, userId, count) => {
    const owner = c.instructor_id === userId;
    return { id: c.id, name: c.name, role: owner ? "owner" : "member", joinCode: owner ? c.join_code : null, memberCount: count, createdAt: c.created_at };
  };

  return {
    async getProfile(userId) {
      const r = check(await client.from("profiles").select("id, display_name, role").eq("id", userId).maybeSingle(), "getProfile");
      return r ? { id: r.id, email: null, displayName: r.display_name ?? null, role: r.role } : null;
    },

    async listLessonProgress(userId) {
      const rows = check(await client.from("lesson_progress").select("*").eq("user_id", userId).order("updated_at", { ascending: false }), "listLessonProgress") || [];
      return rows.map(toProgress);
    },

    async upsertLessonProgress(userId, lessonId, status, timeSpentS) {
      const out = check(
        await client.rpc("record_lesson_progress", { p_user: userId, p_lesson: lessonId, p_status: status, p_time: timeSpentS || 0 }),
        "record_lesson_progress",
      );
      return toProgress(out);
    },

    async insertQuizAttempt(row) {
      const rec = {
        user_id: row.userId,
        quiz_id: row.quizId,
        module_id: row.moduleId,
        score: row.score,
        correct: row.correct,
        total: row.total,
        answers: row.answers,
        results: row.results ?? null,
        grader_version: GRADER_VERSION,
      };
      const r = check(await client.from("quiz_attempts").insert(rec).select("id, created_at").maybeSingle(), "insertQuizAttempt");
      return { id: r.id, createdAt: r.created_at };
    },

    async listQuizAttempts(userId) {
      const rows = check(await client.from("quiz_attempts").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(1000), "listQuizAttempts") || [];
      return rows.map(toAttempt);
    },

    async insertSubmission(row) {
      const rec = {
        user_id: row.userId,
        challenge_id: row.challengeId,
        module_id: row.moduleId,
        kind: row.kind,
        framework: row.framework ?? null,
        source_hash: row.sourceHash ?? null,
        submission: row.submission ?? null,
        passed: row.passed,
        score: row.score,
        cases: row.cases,
        grader_version: row.graderVersion || GRADER_VERSION,
        versions: row.versions ?? null,
      };
      const r = check(await client.from("challenge_submissions").insert(rec).select("id, created_at").maybeSingle(), "insertSubmission");
      return { id: r.id, createdAt: r.created_at };
    },

    async listSubmissions(userId) {
      const rows = check(await client.from("challenge_submissions").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(1000), "listSubmissions") || [];
      return rows.map(toSubmission);
    },

    async createClass(userId, name) {
      for (let attempt = 1; attempt <= JOIN_CODE_TRIES; attempt++) {
        const res = await client.from("classes").insert({ name, instructor_id: userId, join_code: newJoinCode() }).select("*").maybeSingle();
        if (res.error && res.error.code === UNIQUE_VIOLATION && attempt < JOIN_CODE_TRIES) continue;
        const c = check(res, "createClass");
        return summarize(c, userId, 0);
      }
      throw new HttpError("DATA_ERROR", "Data service error");
    },

    async listClasses(userId) {
      const owned = check(await client.from("classes").select("*").eq("instructor_id", userId), "owned classes") || [];
      const mine = check(await client.from("class_members").select("class_id").eq("user_id", userId), "my memberships") || [];
      const ownedIds = new Set(owned.map((c) => c.id));
      const otherIds = mine.map((m) => m.class_id).filter((id) => !ownedIds.has(id));
      const joined = otherIds.length ? check(await client.from("classes").select("*").in("id", otherIds), "member classes") || [] : [];
      const all = [...owned, ...joined];
      const counts = await memberCounts(all.map((c) => c.id));
      return all.map((c) => summarize(c, userId, counts.get(c.id) || 0));
    },

    async joinClass(userId, joinCode) {
      const c = check(await client.from("classes").select("*").eq("join_code", joinCode).maybeSingle(), "find class");
      if (!c) return null;
      if (c.instructor_id !== userId) {
        check(await client.from("class_members").upsert({ class_id: c.id, user_id: userId }, { onConflict: "class_id,user_id" }), "join");
      }
      const counts = await memberCounts([c.id]);
      return summarize(c, userId, counts.get(c.id) || 0);
    },

    async getClass(classId) {
      const c = check(await client.from("classes").select("*").eq("id", classId).maybeSingle(), "getClass");
      if (!c) return null;
      const ms = check(await client.from("class_members").select("user_id, joined_at").eq("class_id", classId).order("joined_at", { ascending: true }), "class members") || [];
      const names = new Map();
      if (ms.length) {
        const ps = check(await client.from("profiles").select("id, display_name").in("id", ms.map((m) => m.user_id)), "member profiles") || [];
        for (const p of ps) names.set(p.id, p.display_name ?? null);
      }
      return {
        class: { id: c.id, name: c.name, instructorId: c.instructor_id, joinCode: c.join_code, createdAt: c.created_at },
        members: ms.map((m) => ({ userId: m.user_id, joinedAt: m.joined_at, displayName: names.get(m.user_id) ?? null })),
      };
    },

    async removeMember(classId, userId) {
      const rows = check(await client.from("class_members").delete().eq("class_id", classId).eq("user_id", userId).select("user_id"), "removeMember") || [];
      return rows.length > 0;
    },

    async listActivityForUsers(userIds) {
      // page until a short page comes back so the API row cap never truncates silently
      const pagedAll = async (build, what) => {
        const rows = [];
        for (let from = 0; ; from += ACTIVITY_PAGE) {
          const page = check(await build(from, from + ACTIVITY_PAGE - 1), what) || [];
          rows.push(...page);
          if (page.length < ACTIVITY_PAGE) return rows;
        }
      };
      const out = new Map(userIds.map((id) => [id, { lessons: [], quizAttempts: [], submissions: [] }]));
      for (let i = 0; i < userIds.length; i += ACTIVITY_CHUNK) {
        const ids = userIds.slice(i, i + ACTIVITY_CHUNK);
        const [lessons, attempts, subs] = await Promise.all([
          pagedAll((f, t) => client.from("lesson_progress").select("*").in("user_id", ids).order("user_id").order("lesson_id").range(f, t), "activity lessons"),
          pagedAll((f, t) => client.from("quiz_attempts").select("*").in("user_id", ids).order("created_at", { ascending: false }).order("id").range(f, t), "activity quiz attempts"),
          pagedAll((f, t) => client.from("challenge_submissions").select("*").in("user_id", ids).order("created_at", { ascending: false }).order("id").range(f, t), "activity submissions"),
        ]);
        for (const r of lessons) out.get(r.user_id)?.lessons.push(toProgress(r));
        for (const r of attempts) out.get(r.user_id)?.quizAttempts.push(toAttempt(r));
        for (const r of subs) out.get(r.user_id)?.submissions.push(toSubmission(r));
      }
      return out;
    },

    async bumpQbraidUsage(day, limit) {
      return check(await client.rpc("bump_qbraid_usage", { p_day: day, p_limit: limit }), "bump_qbraid_usage") === true;
    },
  };
}

module.exports = { createSupabaseStore, newJoinCode, JOIN_CODE_ALPHABET };
