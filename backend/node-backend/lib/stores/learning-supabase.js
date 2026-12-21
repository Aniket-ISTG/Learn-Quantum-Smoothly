/**
 * Learning store over a supabase-js service-role client. Maps snake_case columns to the camelCase
 * shapes in lib/types.js. Never decides who may do what; it scopes by the ids it is given.
 * @typedef {import("../types").LearningStore} LearningStore
 */
const { HttpError } = require("../http");

const MAX_EVENTS = 2000;
const DEFAULT_SETTINGS = { goal: null, dailyGoal: 2, timezone: "UTC", ketQuiet: false, updatedAt: null };

const toSettings = (r) => ({
  goal: r.goal ?? null,
  dailyGoal: r.daily_goal,
  timezone: r.timezone,
  ketQuiet: r.ket_quiet,
  updatedAt: r.updated_at ?? null,
});

const toState = (r) => ({
  conceptId: r.concept_id,
  box: r.box,
  dueAt: r.due_at ?? null,
  lastCorrect: r.last_correct ?? null,
  lastReviewedAt: r.last_reviewed_at ?? null,
  consecutiveCorrect: r.consecutive_correct,
  lapses: r.lapses,
});

const toEvent = (r) => ({
  id: r.id,
  conceptId: r.concept_id,
  questionKey: r.question_key,
  source: r.source,
  sourceId: r.source_id ?? null,
  correct: r.correct,
  boxBefore: r.box_before,
  boxAfter: r.box_after,
  dueAtBefore: r.due_at_before ?? null,
  answeredAt: r.answered_at,
});

const toSet = (r) => ({
  id: r.id,
  source: r.source,
  conceptIds: r.concept_ids,
  items: r.items,
  createdAt: r.created_at,
  completedAt: r.completed_at ?? null,
  score: r.score ?? null,
  results: r.results ?? null,
  fromAttemptId: r.from_attempt_id ?? null,
});

const toSetSummary = (r) => ({
  id: r.id,
  source: r.source,
  conceptIds: r.concept_ids,
  itemCount: Array.isArray(r.items) ? r.items.length : 0,
  createdAt: r.created_at,
  completedAt: r.completed_at ?? null,
  score: r.score ?? null,
});

function followThrough(days) {
  let done = 0;
  let total = 0;
  for (const d of days || []) {
    for (const it of d.items || []) {
      total += 1;
      if (it.done) done += 1;
    }
  }
  return { done, total };
}

const toPlan = (r) => {
  const plan = r.plan || {};
  const days = plan.days || [];
  return {
    id: r.id,
    weekStart: r.week_start,
    goal: r.goal ?? null,
    summary: plan.summary ?? "",
    days,
    source: r.source,
    createdAt: r.created_at,
    followThrough: followThrough(days),
  };
};

/**
 * @param {any} client supabase-js client
 * @param {{log?: (...a: any[]) => void}} [opts]
 * @returns {LearningStore}
 */
function createLearningStore(client, opts = {}) {
  const log = opts.log || ((...a) => console.error(...a));

  /** Throws DATA_ERROR (generic message; detail logged) when the call failed. */
  function check(res, what) {
    if (res && res.error) {
      log(`[learning-store] ${what} failed:`, res.error.code || "", res.error.message || "");
      throw new HttpError("DATA_ERROR", "Data service error");
    }
    return res ? res.data : null;
  }

  return {
    async getSettings(userId) {
      const r = check(await client.from("learner_settings").select("goal, daily_goal, timezone, ket_quiet, updated_at").eq("user_id", userId).maybeSingle(), "getSettings");
      return r ? toSettings(r) : { ...DEFAULT_SETTINGS };
    },

    async upsertSettings(userId, patch) {
      const row = { user_id: userId, updated_at: new Date().toISOString() };
      if (patch && "goal" in patch) row.goal = patch.goal;
      if (patch && "dailyGoal" in patch) row.daily_goal = patch.dailyGoal;
      if (patch && "timezone" in patch) row.timezone = patch.timezone;
      if (patch && "ketQuiet" in patch) row.ket_quiet = patch.ketQuiet;
      const r = check(await client.from("learner_settings").upsert(row, { onConflict: "user_id" }).select("goal, daily_goal, timezone, ket_quiet, updated_at").maybeSingle(), "upsertSettings");
      return toSettings(r);
    },

    async listReviewStates(userId) {
      const rows = check(await client.from("concept_review_state").select("*").eq("user_id", userId), "listReviewStates") || [];
      return rows.map(toState);
    },

    // Two calls, not one transaction. Events go first: if the states write fails, the append-only log
    // still has the answer and the next review rebuilds the state from the same ladder.
    async saveReview(userId, events, states) {
      if (events && events.length) {
        const rows = events.map((e) => {
          const row = {
            user_id: userId,
            concept_id: e.conceptId,
            question_key: e.questionKey,
            source: e.source,
            source_id: e.sourceId ?? null,
            correct: e.correct,
            box_before: e.boxBefore,
            box_after: e.boxAfter,
            due_at_before: e.dueAtBefore ?? null,
          };
          if (e.answeredAt) row.answered_at = e.answeredAt;
          return row;
        });
        check(await client.from("review_events").insert(rows), "saveReview events");
      }
      if (states && states.length) {
        const rows = states.map((s) => {
          const row = { user_id: userId, concept_id: s.conceptId };
          if ("box" in s) row.box = s.box;
          if ("dueAt" in s) row.due_at = s.dueAt;
          if ("lastCorrect" in s) row.last_correct = s.lastCorrect;
          if ("lastReviewedAt" in s) row.last_reviewed_at = s.lastReviewedAt;
          if ("consecutiveCorrect" in s) row.consecutive_correct = s.consecutiveCorrect;
          if ("lapses" in s) row.lapses = s.lapses;
          return row;
        });
        check(await client.from("concept_review_state").upsert(rows, { onConflict: "user_id,concept_id" }), "saveReview states");
      }
    },

    async listReviewEvents(userId, o = {}) {
      const limit = Math.min(o.limit ?? MAX_EVENTS, MAX_EVENTS);
      let q = client.from("review_events").select("*").eq("user_id", userId);
      if (o.since) q = q.gte("answered_at", o.since);
      const rows = check(await q.order("answered_at", { ascending: false }).limit(limit), "listReviewEvents") || [];
      return rows.map(toEvent);
    },

    async listEventsBySource(userId, sourceId) {
      const rows = check(await client.from("review_events").select("*").eq("user_id", userId).eq("source_id", sourceId).order("id", { ascending: true }), "listEventsBySource") || [];
      return rows.map(toEvent);
    },

    async createPracticeSet(row) {
      const rec = {
        user_id: row.userId,
        source: row.source,
        from_attempt_id: row.fromAttemptId ?? null,
        concept_ids: row.conceptIds,
        items: row.items,
      };
      const r = check(await client.from("practice_sets").insert(rec).select("*").maybeSingle(), "createPracticeSet");
      return toSet(r);
    },

    async getPracticeSet(userId, id) {
      const r = check(await client.from("practice_sets").select("*").eq("id", id).eq("user_id", userId).maybeSingle(), "getPracticeSet");
      return r ? toSet(r) : null;
    },

    // Zero matched rows is not an error in PostgREST: the returned array says whether this call won.
    async completePracticeSet(userId, id, done) {
      const rows = check(
        await client
          .from("practice_sets")
          .update({ completed_at: new Date().toISOString(), score: done.score, results: done.results })
          .eq("id", id)
          .eq("user_id", userId)
          .is("completed_at", null)
          .select("*"),
        "completePracticeSet",
      );
      return rows && rows.length ? toSet(rows[0]) : null;
    },

    async listPracticeSets(userId, o) {
      let q = client.from("practice_sets").select("*").eq("user_id", userId);
      if (o && o.since) q = q.gte("created_at", o.since);
      const rows = check(await q.order("created_at", { ascending: false }).limit(o.limit), "listPracticeSets") || [];
      return rows.map(toSetSummary);
    },

    async insertStudyPlan(row) {
      const rec = {
        user_id: row.userId,
        week_start: row.weekStart,
        goal: row.goal ?? null,
        plan: { summary: row.summary, days: row.days },
        source: row.source,
        model: row.model ?? null,
      };
      const r = check(await client.from("study_plans").insert(rec).select("*").maybeSingle(), "insertStudyPlan");
      return toPlan(r);
    },

    async getLatestStudyPlan(userId) {
      const r = check(await client.from("study_plans").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle(), "getLatestStudyPlan");
      return r ? toPlan(r) : null;
    },

    async listStudyPlans(userId, o = {}) {
      let q = client.from("study_plans").select("*").eq("user_id", userId);
      if (o.since) q = q.gte("week_start", o.since);
      const rows = check(await q.order("created_at", { ascending: false }), "listStudyPlans") || [];
      return rows.map(toPlan);
    },
  };
}

module.exports = { createLearningStore };
