/**
 * Leitner review, practice selection and skill status. Pure functions with an injected `now`;
 * only recordAnswers touches a store, through the two LearningStore methods it is handed.
 * Rules: .ccgu/plan/backend.md "Personalization rules". Note: .ccgu/memory/topics/spaced-review.md.
 *
 * Row shapes (camelCase, as the learning stores return them):
 *   state: { conceptId, box 0..3, dueAt | null, lastCorrect, lastReviewedAt, consecutiveCorrect, lapses }
 *   event: { conceptId, questionKey, source, sourceId, correct, boxBefore, boxAfter, dueAtBefore, answeredAt }
 *   bank entry: { key, quizId, moduleId, question: { concepts } }  (QUESTION_BANK in grading/quiz.js)
 * @typedef {import("./types").ReviewUpdate} ReviewUpdate
 * @typedef {import("./types").SkillNode} SkillNode
 */
const { REVIEW_INTERVAL_DAYS, LIMITS } = require("./types");
const { CONCEPTS, conceptById, isConceptId } = require("../content/concepts");

const DAY_MS = 86400000;
const PER_CONCEPT_MISTAKE_ITEMS = 2;
const REVIEW_EXCLUDE_DAYS = 14;
const MASTERY_WINDOW = 10;
const MASTERED_MIN_CORRECT = 2;

const toMs = (v) => (v === undefined || v === null ? NaN : new Date(v).getTime());
const toIso = (v) => new Date(toMs(v)).toISOString();
const isoOrNull = (v) => (Number.isFinite(toMs(v)) ? toIso(v) : null);
const conceptsOf = (e) => (e && e.question && e.question.concepts) || (e && e.concepts) || [];
const cap = (n) => (Number.isInteger(n) && n > 0 ? Math.min(n, LIMITS.maxPracticeItems) : LIMITS.maxPracticeItems);

function blankState(conceptId) {
  return { conceptId, box: 0, dueAt: null, lastCorrect: null, lastReviewedAt: null, consecutiveCorrect: 0, lapses: 0 };
}

/**
 * One Leitner step. Wrong: box 1, due in 1 day, lapse. Correct: box 0 with no lapses stays unscheduled;
 * box 1 -> 2 (+3 d), 2 -> 3 (+7 d), 3 stays at 3 and graduates (no due date).
 * @returns a new state; the input is never mutated
 */
function applyAnswer(state, correct, now) {
  const prev = { ...blankState(state && state.conceptId), ...(state || {}) };
  const nowMs = toMs(now);
  const base = { ...prev, lastCorrect: !!correct, lastReviewedAt: toIso(nowMs) };
  const due = (days) => toIso(nowMs + days * DAY_MS);
  if (!correct) {
    return { ...base, box: 1, dueAt: due(REVIEW_INTERVAL_DAYS[1]), lapses: prev.lapses + 1, consecutiveCorrect: 0 };
  }
  const consecutiveCorrect = prev.consecutiveCorrect + 1;
  if (prev.box === 0 && prev.lapses === 0) return { ...base, box: 0, dueAt: null, consecutiveCorrect };
  if (prev.box <= 1) return { ...base, box: 2, dueAt: due(REVIEW_INTERVAL_DAYS[2]), consecutiveCorrect };
  if (prev.box === 2) return { ...base, box: 3, dueAt: due(REVIEW_INTERVAL_DAYS[3]), consecutiveCorrect };
  return { ...base, box: 3, dueAt: null, consecutiveCorrect };
}

/**
 * Turn one attempt into review events and state updates.
 * One state update per concept (correct only if every tagged question in the attempt was right);
 * one event per (question, concept), carrying that concept's box before and after the attempt.
 * @param {{states: any[], answers: {key: string, concepts: string[], correct: boolean}[], source: string, sourceId: string | null, now: Date | number | string}} args
 * @returns {{events: any[], states: any[], missedConcepts: string[], updates: ReviewUpdate[]}}
 */
function reviewFromAnswers({ states, answers, source, sourceId, now }) {
  const byConcept = new Map((Array.isArray(states) ? states : []).map((s) => [s.conceptId, s]));
  const touched = new Map(); // conceptId -> { allCorrect, items: [{key, correct}] } in first-seen order
  for (const a of Array.isArray(answers) ? answers : []) {
    if (!a || !Array.isArray(a.concepts)) continue;
    for (const id of new Set(a.concepts)) {
      if (!isConceptId(id)) continue;
      if (!touched.has(id)) touched.set(id, { allCorrect: true, items: [] });
      const t = touched.get(id);
      t.allCorrect = t.allCorrect && !!a.correct;
      t.items.push({ key: a.key, correct: !!a.correct });
    }
  }

  const answeredAt = toIso(now);
  const events = [];
  const newStates = [];
  const updates = [];
  const missedConcepts = [];
  for (const [conceptId, t] of touched) {
    const before = { ...blankState(conceptId), ...(byConcept.get(conceptId) || {}), conceptId };
    const after = applyAnswer(before, t.allCorrect, now);
    newStates.push(after);
    updates.push({ conceptId, box: after.box, dueAt: after.dueAt });
    if (!t.allCorrect) missedConcepts.push(conceptId);
    for (const item of t.items) {
      events.push({
        conceptId, questionKey: item.key, source, sourceId: sourceId == null ? null : sourceId, correct: item.correct,
        boxBefore: before.box, boxAfter: after.box, dueAtBefore: isoOrNull(before.dueAt), answeredAt,
      });
    }
  }
  return { events, states: newStates, missedConcepts, updates };
}

/**
 * Practice from mistakes: per missed concept up to 2 tagged questions not answered in the attempt,
 * else the missed question itself. Bank order is kept, duplicates dropped, capped at 8.
 * @param {{bank: any[], missedConcepts: string[], attemptKeys: string[], missedKeys: string[], cap?: number}} args
 * @returns bank entries
 */
function pickMistakeItems({ bank, missedConcepts, attemptKeys, missedKeys, cap: max }) {
  const limit = cap(max);
  const entries = Array.isArray(bank) ? bank : [];
  const attempted = new Set(attemptKeys || []);
  const missed = new Set(missedKeys || []);
  const out = [];
  const seen = new Set();
  const add = (e) => {
    if (out.length >= limit || seen.has(e.key)) return;
    seen.add(e.key);
    out.push(e);
  };
  for (const conceptId of missedConcepts || []) {
    const tagged = entries.filter((e) => conceptsOf(e).includes(conceptId));
    const fresh = tagged.filter((e) => !attempted.has(e.key)).slice(0, PER_CONCEPT_MISTAKE_ITEMS);
    if (fresh.length) fresh.forEach(add);
    else {
      const own = tagged.find((e) => missed.has(e.key));
      if (own) add(own);
    }
  }
  return out;
}

/** States whose due date has passed: most overdue first, then more lapses. */
function dueConcepts(states, now) {
  const nowMs = toMs(now);
  return (Array.isArray(states) ? states : [])
    .filter((s) => s && Number.isFinite(toMs(s.dueAt)) && toMs(s.dueAt) <= nowMs)
    .sort((a, b) => toMs(a.dueAt) - toMs(b.dueAt) || (b.lapses || 0) - (a.lapses || 0));
}

/**
 * Review set: one question per due concept, skipping keys shown in practice sets of the last 14 days
 * when an alternative exists, never the same question twice, capped at 8.
 * @param {{states: any[], bank: any[], recentSets: {createdAt: string, items: {key: string}[]}[], now: any, cap?: number}} args
 * @returns bank entries
 */
function pickReviewItems({ states, bank, recentSets, now, cap: max }) {
  const limit = cap(max);
  const entries = Array.isArray(bank) ? bank : [];
  const since = toMs(now) - REVIEW_EXCLUDE_DAYS * DAY_MS;
  const recent = new Set();
  for (const set of recentSets || []) {
    if (!(toMs(set && set.createdAt) >= since)) continue;
    for (const item of set.items || []) recent.add(item.key);
  }
  const out = [];
  const chosen = new Set();
  for (const s of dueConcepts(states, now)) {
    if (out.length >= limit) break;
    const candidates = entries.filter((e) => conceptsOf(e).includes(s.conceptId) && !chosen.has(e.key));
    const pick = candidates.find((e) => !recent.has(e.key)) || candidates[0];
    if (!pick) continue;
    chosen.add(pick.key);
    out.push(pick);
  }
  return out;
}

/** Newest first; ties keep input order. */
const newestFirst = (events) =>
  (Array.isArray(events) ? events : []).map((e, i) => ({ e, i }))
    .sort((a, b) => (toMs(b.e.answeredAt) || 0) - (toMs(a.e.answeredAt) || 0) || a.i - b.i)
    .map((x) => x.e);

function groupEvents(events) {
  const map = new Map();
  for (const e of newestFirst(events)) {
    if (!map.has(e.conceptId)) map.set(e.conceptId, []);
    map.get(e.conceptId).push(e);
  }
  return map;
}

/**
 * Status per concept. not-started: no events. weak: last event wrong, or box 1 with lapses.
 * mastered: graduated, or no lapses with 2+ correct and the last correct. Otherwise learning.
 * mastery and evidence cover the newest 10 events.
 * @returns {SkillNode[]} in taxonomy order
 */
function skillNodes(states, events) {
  const stateOf = new Map((Array.isArray(states) ? states : []).map((s) => [s.conceptId, s]));
  const grouped = groupEvents(events);
  return CONCEPTS.map((c) => {
    const s = { ...blankState(c.id), ...(stateOf.get(c.id) || {}) };
    const all = grouped.get(c.id) || [];
    const recent = all.slice(0, MASTERY_WINDOW);
    const correct = recent.filter((e) => e.correct).length;
    let status = "learning";
    if (!all.length) status = "not-started";
    else if (!all[0].correct || (s.box === 1 && s.lapses > 0)) status = "weak";
    else if ((s.box === 3 && s.dueAt == null) || (s.lapses === 0 && all.filter((e) => e.correct).length >= MASTERED_MIN_CORRECT)) status = "mastered";
    return {
      id: c.id, title: c.title, moduleId: c.moduleId, lessonIds: c.lessonIds, prereqs: c.prereqs, status,
      mastery: recent.length ? correct / recent.length : null,
      box: s.box, dueAt: isoOrNull(s.dueAt), evidence: { correct, total: recent.length },
    };
  });
}

/**
 * Weak concepts for Ket: lapses desc, then newest wrong answer; the first lesson is the remediation link.
 * @returns {{conceptId: string, title: string, lessonId: string, lapses: number, lastWrongAt: string | null}[]}
 */
function weakConcepts(states, events, limit) {
  const stateOf = new Map((Array.isArray(states) ? states : []).map((s) => [s.conceptId, s]));
  const grouped = groupEvents(events);
  const rows = skillNodes(states, events).filter((n) => n.status === "weak").map((n) => {
    const wrong = (grouped.get(n.id) || []).find((e) => !e.correct);
    return {
      conceptId: n.id, title: n.title, lessonId: n.lessonIds[0],
      lapses: (stateOf.get(n.id) || {}).lapses || 0, lastWrongAt: wrong ? isoOrNull(wrong.answeredAt) : null,
    };
  });
  rows.sort((a, b) => b.lapses - a.lapses || (toMs(b.lastWrongAt) || 0) - (toMs(a.lastWrongAt) || 0));
  return Number.isInteger(limit) && limit >= 0 ? rows.slice(0, limit) : rows;
}

/** Load states, apply one attempt, save events and states once. Skips the write when nothing was recorded. */
async function recordAnswers(store, userId, args) {
  const states = await store.listReviewStates(userId);
  const result = reviewFromAnswers({ ...args, states });
  if (result.events.length) await store.saveReview(userId, result.events, result.states);
  return result;
}

module.exports = {
  applyAnswer, reviewFromAnswers, pickMistakeItems, pickReviewItems, dueConcepts, skillNodes, weakConcepts, recordAnswers,
};
