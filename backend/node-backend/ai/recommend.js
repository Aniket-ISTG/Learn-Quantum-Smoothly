/**
 * Learning recommendations: LLM output coerced to safe values, with a rules fallback.
 * The prompt gets the learner summary only (no email, no user id).
 */
const { MODULES, MODULE_IDS } = require("../lib/types");
const { object, text, list } = require("./helpers.js");
const prompts = require("./prompts.js");
const { lessonById } = require("../content/concepts");

const FALLBACK_RULES = `You are qMentor's Quantum Computing Tutor.
Prefer intuition and experiments before mathematics. Stay concise. Do not invent learner data.`;
const tutorRules = prompts.tutorRules || FALLBACK_RULES;

const MAX_ITEMS = 5;
const TITLES = new Map(MODULES.map((m) => [m.id, m.title]));
const PRIORITIES = ["low", "medium", "high"];

function basedOn(a) {
  const totals = (a && a.totals) || {};
  return {
    lessonsCompleted: Number.isFinite(totals.lessonsCompleted) ? totals.lessonsCompleted : 0,
    quizAverage: typeof totals.quizAverage === "number" ? totals.quizAverage : null,
    challengesPassed: Number.isFinite(totals.challengesPassed) ? totals.challengesPassed : 0,
    weakModules: list(a && a.weakModules).filter((m) => MODULE_IDS.includes(m)),
    nextModule: MODULE_IDS.includes(a && a.nextModule) ? a.nextModule : null,
  };
}

function rulesRecommendations(b) {
  const recs = b.weakModules.map((id) => ({
    moduleId: id,
    lessonId: null,
    title: `Retake the ${TITLES.get(id)} quiz`,
    reason: `Your best quiz score in ${TITLES.get(id)} is below the 70% mark or its challenges are not yet passed.`,
    priority: "high",
    action: `Review the ${TITLES.get(id)} lessons, then retake the quiz.`,
  }));
  if (b.nextModule && !b.weakModules.includes(b.nextModule)) {
    recs.push({
      moduleId: b.nextModule,
      lessonId: null,
      title: `Continue with ${TITLES.get(b.nextModule)}`,
      reason: "It is the first module in the path that you have not mastered yet.",
      priority: "medium",
      action: `Start the next lesson in ${TITLES.get(b.nextModule)}.`,
    });
  }
  return recs.slice(0, MAX_ITEMS);
}

function parseRecommendations(value) {
  const data = object(value);
  const items = [];
  for (const raw of list(data && data.recommendations)) {
    const r = object(raw);
    if (!r || !MODULE_IDS.includes(r.moduleId)) continue;
    const lesson = lessonById(r.lessonId);
    const lessonId = lesson && lesson.moduleId === r.moduleId ? lesson.id : null;
    items.push({
      moduleId: r.moduleId,
      lessonId,
      title: text(r.title, TITLES.get(r.moduleId)).slice(0, 200),
      reason: text(r.reason, "Recommended based on your progress."),
      priority: PRIORITIES.includes(r.priority) ? r.priority : "medium",
      action: text(r.action, "Open this module and continue."),
    });
    if (items.length >= MAX_ITEMS) break;
  }
  return { summary: text(data && data.summary), items };
}

/**
 * @param {import("../lib/types").LearnerAnalytics} analytics
 * @param {{note?: string, currentPath?: string}} [opts]
 * @param {(system: string, prompt: string) => Promise<any>} [generateJson]
 */
async function recommend(analytics, opts = {}, generateJson) {
  const b = basedOn(analytics);
  const modules = list(analytics && analytics.modules)
    .map(object)
    .filter(Boolean)
    .map((m) => ({ moduleId: m.moduleId ?? m.id, status: m.status, quizBest: m.quizBest ?? null }));

  if (typeof generateJson === "function") {
    try {
      const system = `${tutorRules}

Recommend what this learner should study next. Use only the summary given; do not invent data.
Valid moduleIds: ${MODULE_IDS.join(", ")}.
Return JSON: {"summary": string, "recommendations": [{"moduleId": string, "lessonId": string|null (format "<moduleId>/<slug>" or null), "title": string, "reason": string, "priority": "low|medium|high", "action": string}]} with at most ${MAX_ITEMS} items.`;
      const prompt = JSON.stringify({
        summary: b,
        modules,
        note: typeof opts.note === "string" ? opts.note.slice(0, 1000) : "",
        currentPath: typeof opts.currentPath === "string" ? opts.currentPath.slice(0, 200) : "",
      });
      const parsed = parseRecommendations(await generateJson(system, prompt));
      if (parsed.items.length) {
        return {
          summary: parsed.summary || "Here is what to focus on next.",
          recommendations: parsed.items,
          basedOn: b,
          source: "ai",
        };
      }
    } catch (err) {
      console.error("recommend: AI failed, using rules:", err && err.message);
    }
  }

  const recommendations = rulesRecommendations(b);
  return {
    summary: recommendations.length
      ? "Recommendations from your quiz and challenge results."
      : "No weak areas found. Keep practising or try a challenge.",
    recommendations,
    basedOn: b,
    source: "rules",
  };
}

module.exports = { recommend };
