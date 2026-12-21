#!/usr/bin/env node
/**
 * Prints the personalization metrics as JSON. Read-only: only select queries, never a write.
 * Run by a human, who reviews the output before it goes into any report.
 *
 *   node --env-file=.env.local scripts/metrics.js [--since YYYY-MM-DD]
 *
 * Needs SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) in the environment.
 * Rules and caveats: .ccgu/plan/backend.md "Personalization rules" (Metrics). No control group is claimed.
 */
const { getServiceClient } = require("../lib/supabase");
const { retakeDelta, retention7d, followThrough } = require("../lib/metrics");

const PAGE = 1000;

function parseArgs(argv) {
  const out = { since: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--since") {
      const v = argv[++i];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v || "") || Number.isNaN(Date.parse(v))) throw new Error("--since needs a date like 2026-12-01");
      out.since = v;
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  return out;
}

/** Every row of a table, newest filter column >= since, paged. */
async function readAll(client, table, sinceColumn, since) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE) {
    let q = client.from(table).select("*");
    if (since) q = q.gte(sinceColumn, since);
    const { data, error } = await q.order(sinceColumn, { ascending: true }).range(offset, offset + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

async function main() {
  const { since } = parseArgs(process.argv.slice(2));
  const client = getServiceClient();
  if (!client) throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY are not set.");

  const [attempts, events, plans, lessons, submissions, sets] = await Promise.all([
    readAll(client, "quiz_attempts", "created_at", since),
    readAll(client, "review_events", "answered_at", since),
    readAll(client, "study_plans", "created_at", since),
    readAll(client, "lesson_progress", "updated_at", since),
    readAll(client, "challenge_submissions", "created_at", since),
    readAll(client, "practice_sets", "created_at", since),
  ]);

  const quizAttempts = attempts.map((r) => ({ userId: r.user_id, quizId: r.quiz_id, score: Number(r.score), createdAt: r.created_at }));
  const reviewEvents = events.map((r) => ({
    userId: r.user_id, conceptId: r.concept_id, questionKey: r.question_key, source: r.source, correct: r.correct, answeredAt: r.answered_at,
  }));
  const studyPlans = plans.map((r) => ({ userId: r.user_id, weekStart: r.week_start, days: (r.plan && r.plan.days) || [] }));
  const activity = {
    lessons: lessons.map((r) => ({ userId: r.user_id, lessonId: r.lesson_id, status: r.status, completedAt: r.completed_at })),
    quizAttempts,
    submissions: submissions.map((r) => ({ userId: r.user_id, challengeId: r.challenge_id, passed: r.passed, createdAt: r.created_at })),
    practiceSets: sets.map((r) => ({ userId: r.user_id, source: r.source, completedAt: r.completed_at })),
  };

  const report = {
    generatedAt: new Date().toISOString(),
    since,
    note: "Descriptive only. No control group; retake delta includes repeated questions and regression to the mean. Review before sharing.",
    retakeDelta: retakeDelta(quizAttempts),
    retention7d: retention7d(reviewEvents),
    followThrough: followThrough(studyPlans, activity),
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((e) => {
  process.stderr.write(`metrics: ${e.message}\n`);
  process.exit(1);
});
