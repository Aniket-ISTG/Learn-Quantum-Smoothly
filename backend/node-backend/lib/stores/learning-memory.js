/**
 * In-memory twin of learning-supabase.js. Same method names, same returned shapes.
 * Stores never decide policy; they only scope by the ids they are given.
 * @typedef {import("../types").LearningStore} LearningStore
 */
const crypto = require("node:crypto");

const DEFAULT_SETTINGS = { goal: null, dailyGoal: 2, timezone: "UTC", ketQuiet: false, updatedAt: null };
const MAX_EVENTS = 2000;

const STATE_DEFAULTS = { box: 0, dueAt: null, lastCorrect: null, lastReviewedAt: null, consecutiveCorrect: 0, lapses: 0 };

const clone = (v) => (v === undefined ? v : structuredClone(v));
const byNewest = (a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.seq - a.seq);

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

/**
 * @param {{settings?: Record<string, any>}} [seed]
 * @returns {LearningStore}
 */
function createLearningMemory(seed = {}) {
  let seq = 0;
  /** @type {Map<string, any>} */ const settings = new Map(Object.entries(seed.settings || {}));
  /** @type {Map<string, any>} user_id|concept_id -> state */ const states = new Map();
  /** @type {any[]} */ const events = [];
  /** @type {any[]} */ const sets = [];
  /** @type {any[]} */ const plans = [];

  const setView = (r) => ({
    id: r.id, source: r.source, conceptIds: [...r.conceptIds], items: clone(r.items),
    createdAt: r.createdAt, completedAt: r.completedAt, score: r.score, results: clone(r.results), fromAttemptId: r.fromAttemptId,
  });
  const planView = (r) => ({
    id: r.id, weekStart: r.weekStart, goal: r.goal, summary: r.summary, days: clone(r.days),
    source: r.source, createdAt: r.createdAt, followThrough: followThrough(r.days),
  });

  return {
    async getSettings(userId) {
      return { ...DEFAULT_SETTINGS, ...(settings.get(userId) || {}) };
    },

    async upsertSettings(userId, patch) {
      const next = { ...DEFAULT_SETTINGS, ...(settings.get(userId) || {}) };
      for (const k of ["goal", "dailyGoal", "timezone", "ketQuiet"]) if (patch && k in patch) next[k] = patch[k];
      next.updatedAt = new Date().toISOString();
      settings.set(userId, next);
      return { ...next };
    },

    async listReviewStates(userId) {
      return [...states.values()].filter((s) => s.userId === userId).map(({ userId: _u, ...s }) => ({ ...s }));
    },

    async saveReview(userId, evs, sts) {
      const now = new Date().toISOString();
      for (const e of evs || []) {
        seq += 1;
        events.push({
          seq, userId, id: seq, conceptId: e.conceptId, questionKey: e.questionKey, source: e.source, sourceId: e.sourceId ?? null,
          correct: e.correct, boxBefore: e.boxBefore, boxAfter: e.boxAfter, dueAtBefore: e.dueAtBefore ?? null,
          answeredAt: e.answeredAt || now, at: e.answeredAt || now,
        });
      }
      for (const s of sts || []) {
        const key = `${userId}|${s.conceptId}`;
        const prev = states.get(key) || { userId, conceptId: s.conceptId, ...STATE_DEFAULTS };
        states.set(key, { ...prev, ...s, userId });
      }
    },

    async listReviewEvents(userId, opts = {}) {
      const limit = Math.min(opts.limit ?? MAX_EVENTS, MAX_EVENTS);
      return events
        .filter((e) => e.userId === userId && (!opts.since || e.answeredAt >= opts.since))
        .sort(byNewest)
        .slice(0, limit)
        .map(({ seq: _s, userId: _u, at: _a, ...e }) => e);
    },

    async listEventsBySource(userId, sourceId) {
      return events
        .filter((e) => e.userId === userId && e.sourceId === sourceId)
        .sort((a, b) => a.seq - b.seq)
        .map(({ seq: _s, userId: _u, at: _a, ...e }) => e);
    },

    async createPracticeSet(row) {
      seq += 1;
      const rec = {
        seq, userId: row.userId, id: crypto.randomUUID(), source: row.source, fromAttemptId: row.fromAttemptId ?? null,
        conceptIds: [...row.conceptIds], items: clone(row.items), createdAt: new Date().toISOString(),
        completedAt: null, score: null, results: null,
      };
      sets.push(rec);
      return setView(rec);
    },

    async getPracticeSet(userId, id) {
      const r = sets.find((x) => x.id === id && x.userId === userId);
      return r ? setView(r) : null;
    },

    async completePracticeSet(userId, id, done) {
      const r = sets.find((x) => x.id === id && x.userId === userId && x.completedAt === null);
      if (!r) return null;
      r.completedAt = new Date().toISOString();
      r.score = done.score;
      r.results = clone(done.results);
      return setView(r);
    },

    async listPracticeSets(userId, opts) {
      return sets
        .filter((r) => r.userId === userId && (!opts.since || r.createdAt >= opts.since))
        .map((r) => ({ ...r, at: r.createdAt }))
        .sort(byNewest)
        .slice(0, opts.limit)
        .map((r) => ({
          id: r.id, source: r.source, conceptIds: [...r.conceptIds], itemCount: r.items.length,
          createdAt: r.createdAt, completedAt: r.completedAt, score: r.score,
        }));
    },

    async insertStudyPlan(row) {
      seq += 1;
      const rec = {
        seq, userId: row.userId, id: crypto.randomUUID(), weekStart: row.weekStart, goal: row.goal ?? null,
        summary: row.summary, days: clone(row.days), source: row.source, model: row.model ?? null, createdAt: new Date().toISOString(),
      };
      plans.push(rec);
      return planView(rec);
    },

    async getLatestStudyPlan(userId) {
      const mine = plans.filter((p) => p.userId === userId).map((p) => ({ ...p, at: p.createdAt })).sort(byNewest);
      return mine.length ? planView(mine[0]) : null;
    },

    async listStudyPlans(userId, opts = {}) {
      return plans
        .filter((p) => p.userId === userId && (!opts.since || p.weekStart >= opts.since))
        .map((p) => ({ ...p, at: p.createdAt }))
        .sort(byNewest)
        .map(planView);
    },
  };
}

module.exports = { createLearningMemory, DEFAULT_SETTINGS };
