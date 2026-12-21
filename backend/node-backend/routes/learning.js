/**
 * Concepts, skill map, due reviews and practice sets.
 * Shapes: .ccgu/contracts.md "Concepts, skill map, reviews, practice". Every learner read and write is scoped
 * to ctx.user.id; a set or attempt that is not the caller's is a 404. Nothing here calls the AI.
 * @typedef {import("../lib/types").Route} Route
 */
const { HttpError, CODES } = require("../lib/http");
const { requireStore } = require("../lib/router");
const { MODULES, LIMITS, UUID_RE } = require("../lib/types");
const { CONCEPTS, LESSONS, PREREQ_EDGES, conceptById } = require("../content/concepts");
const { QUESTION_BANK, findQuestion, publicQuestion, gradeQuestion } = require("../grading/quiz");
const { skillNodes, dueConcepts, pickMistakeItems, pickReviewItems, recordAnswers } = require("../lib/review");

const DAY_MS = 86400000;
const UPCOMING_DAYS = 7;
const RECENT_SET_DAYS = 14;
const SET_LIST_LIMIT = 20;
const LEARNING_EVENTS = 2000;

const invalid = (msg) => new HttpError(CODES.INVALID_REQUEST, msg);
const notFound = (msg) => new HttpError(CODES.NOT_FOUND, msg);
const toMs = (v) => new Date(v).getTime();

const toItem = (entry) => {
  const q = publicQuestion(entry);
  return { key: q.key, quizId: q.quizId, questionId: q.id, concepts: q.concepts, type: q.type, prompt: q.prompt, choices: q.choices };
};

const publicSet = (set) => ({
  id: set.id, source: set.source, conceptIds: set.conceptIds, items: set.items,
  createdAt: set.createdAt, completedAt: set.completedAt, score: set.score,
});

function parseCreate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid("Body must be a JSON object.");
  if (body.source === "review") return { source: "review" };
  if (body.source === "mistakes") {
    if (typeof body.attemptId !== "string" || !UUID_RE.test(body.attemptId)) throw invalid("attemptId must be a quiz attempt id.");
    return { source: "mistakes", attemptId: body.attemptId };
  }
  throw invalid('source must be "mistakes" or "review".');
}

/** Missed concepts and keys of one attempt, read from the events it wrote. */
function readAttempt(events) {
  const concepts = new Map(); // conceptId -> all correct so far, first-seen order
  const attemptKeys = new Set();
  const missedKeys = new Set();
  for (const e of events) {
    attemptKeys.add(e.questionKey);
    if (!e.correct) missedKeys.add(e.questionKey);
    concepts.set(e.conceptId, (concepts.has(e.conceptId) ? concepts.get(e.conceptId) : true) && !!e.correct);
  }
  return {
    missedConcepts: [...concepts].filter(([, ok]) => !ok).map(([id]) => id),
    attemptKeys: [...attemptKeys],
    missedKeys: [...missedKeys],
  };
}

async function buildMistakesSet(store, userId, attemptId) {
  const events = await store.listEventsBySource(userId, attemptId);
  if (!events.length) throw notFound("Quiz attempt not found.");
  const { missedConcepts, attemptKeys, missedKeys } = readAttempt(events);
  const picked = pickMistakeItems({ bank: QUESTION_BANK, missedConcepts, attemptKeys, missedKeys });
  if (!picked.length) return null;
  const covered = new Set(picked.flatMap((e) => e.question.concepts));
  return { source: "mistakes", fromAttemptId: attemptId, conceptIds: missedConcepts.filter((id) => covered.has(id)), entries: picked };
}

async function buildReviewSet(store, userId, now) {
  const states = await store.listReviewStates(userId);
  const since = new Date(now - RECENT_SET_DAYS * DAY_MS).toISOString();
  const summaries = await store.listPracticeSets(userId, { limit: SET_LIST_LIMIT, since });
  const recentSets = (await Promise.all(summaries.map((s) => store.getPracticeSet(userId, s.id)))).filter(Boolean);
  const picked = pickReviewItems({ states, bank: QUESTION_BANK, recentSets, now });
  if (!picked.length) return null;
  const conceptIds = [];
  const used = new Set();
  for (const s of dueConcepts(states, now)) {
    const e = picked.find((p) => !used.has(p.key) && p.question.concepts.includes(s.conceptId));
    if (!e) continue;
    used.add(e.key);
    conceptIds.push(s.conceptId);
  }
  return { source: "review", fromAttemptId: null, conceptIds, entries: picked };
}

function parseAnswers(body, set) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid("Body must be a JSON object.");
  const answers = body.answers;
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) throw invalid('"answers" must be an object.');
  const keys = new Set(set.items.map((i) => i.key));
  for (const k of Object.keys(answers)) if (!keys.has(k)) throw invalid(`Unknown question "${k}".`);
  return answers;
}

const reviewItem = (s, now) => {
  const c = conceptById(s.conceptId);
  return { conceptId: s.conceptId, title: c.title, moduleId: c.moduleId, lessonId: c.lessonIds[0], box: s.box, dueAt: new Date(s.dueAt).toISOString(), lapses: s.lapses || 0 };
};

/** @type {Route[]} */
const routes = [
  {
    method: "GET",
    path: "/api/concepts",
    auth: "none",
    rate: LIMITS.rates.public,
    handler: async () => ({
      status: 200,
      body: {
        concepts: CONCEPTS.map((c) => ({ id: c.id, title: c.title, summary: c.summary, moduleId: c.moduleId, lessonIds: [...c.lessonIds], prereqs: [...c.prereqs] })),
        lessons: LESSONS.map((l) => ({ id: l.id, moduleId: l.moduleId, title: l.title })),
      },
    }),
  },
  {
    method: "GET",
    path: "/api/skill-map",
    auth: "user",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const [states, events] = await Promise.all([
        store.listReviewStates(ctx.user.id),
        store.listReviewEvents(ctx.user.id, { limit: LEARNING_EVENTS }),
      ]);
      return {
        status: 200,
        body: {
          concepts: skillNodes(states, events),
          edges: PREREQ_EDGES.map((e) => ({ from: e.from, to: e.to })),
          modules: MODULES.map((m) => ({ moduleId: m.id, title: m.title })),
        },
      };
    },
  },
  {
    method: "GET",
    path: "/api/reviews",
    auth: "user",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const states = await store.listReviewStates(ctx.user.id);
      const now = Date.now();
      const due = dueConcepts(states, now).filter((s) => s.box >= 1).map((s) => reviewItem(s));
      const horizon = now + UPCOMING_DAYS * DAY_MS;
      const upcoming = states
        .filter((s) => s.box >= 1 && s.dueAt && toMs(s.dueAt) > now && toMs(s.dueAt) <= horizon)
        .sort((a, b) => toMs(a.dueAt) - toMs(b.dueAt))
        .map((s) => reviewItem(s));
      return { status: 200, body: { due, upcoming, counts: { due: due.length, upcoming: upcoming.length } } };
    },
  },
  {
    method: "POST",
    path: "/api/practice",
    auth: "user",
    rate: LIMITS.rates.practice,
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const input = parseCreate(ctx.body);
      const plan = input.source === "mistakes"
        ? await buildMistakesSet(store, ctx.user.id, input.attemptId)
        : await buildReviewSet(store, ctx.user.id, Date.now());
      if (!plan) return { status: 200, body: { set: null } };
      const set = await store.createPracticeSet({
        userId: ctx.user.id, source: plan.source, fromAttemptId: plan.fromAttemptId,
        conceptIds: plan.conceptIds, items: plan.entries.map(toItem),
      });
      return { status: 200, body: { set: publicSet(set) } };
    },
  },
  {
    method: "GET",
    path: "/api/practice",
    auth: "user",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      return { status: 200, body: { sets: await store.listPracticeSets(ctx.user.id, { limit: SET_LIST_LIMIT }) } };
    },
  },
  {
    method: "GET",
    path: "/api/practice/:id",
    auth: "user",
    handler: async (ctx) => {
      const store = requireStore(ctx);
      if (!UUID_RE.test(ctx.params.id)) throw notFound("Practice set not found.");
      const set = await store.getPracticeSet(ctx.user.id, ctx.params.id);
      if (!set) throw notFound("Practice set not found.");
      return { status: 200, body: { set: publicSet(set), results: set.completedAt ? set.results : null } };
    },
  },
  {
    method: "POST",
    path: "/api/practice/:id/answers",
    auth: "user",
    rate: LIMITS.rates.submit,
    handler: async (ctx) => {
      const store = requireStore(ctx);
      const userId = ctx.user.id;
      if (!UUID_RE.test(ctx.params.id)) throw notFound("Practice set not found.");
      const set = await store.getPracticeSet(userId, ctx.params.id);
      if (!set) throw notFound("Practice set not found.");
      if (set.completedAt) throw new HttpError(CODES.CONFLICT, "This practice set is already completed.");
      const answers = parseAnswers(ctx.body, set);

      let correct = 0;
      const results = set.items.map((item) => {
        const { question } = findQuestion(item.key);
        const ok = gradeQuestion(question, answers[item.key]);
        if (ok) correct += 1;
        return { key: item.key, correct: ok, explanation: question.explanation, concepts: [...question.concepts] };
      });
      const total = set.items.length;
      const score = total ? correct / total : 0;

      // Complete first: a double submit loses here and never records twice.
      const done = await store.completePracticeSet(userId, set.id, { score, results });
      if (!done) throw new HttpError(CODES.CONFLICT, "This practice set is already completed.");
      const recorded = await recordAnswers(store, userId, {
        answers: results.map((r) => ({ key: r.key, concepts: r.concepts, correct: r.correct })),
        source: set.source === "mistakes" ? "practice" : "review",
        sourceId: set.id,
        now: new Date(),
      });
      return { status: 200, body: { score, correct, total, results, review: recorded.updates } };
    },
  },
];

module.exports = { routes };
