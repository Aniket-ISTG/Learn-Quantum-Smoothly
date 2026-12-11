"use client";

import Link from "next/link";
import { lessonHref, lessonsOfModule, moduleById } from "@/content/curriculum";
import type { ModuleId } from "@/content/types";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { PageHeader, ReadingPage } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/states";
import { StatusDot } from "@/components/viz/meter";

export function ModuleOverview({ moduleId }: { moduleId: ModuleId }) {
  const meta = moduleById(moduleId);
  const lessons = lessonsOfModule(moduleId);
  const progress = useResource("progress", () => api.progress.list());
  const quizzes = useResource("quizzes", () => api.quizzes.list());
  const challenges = useResource("challenges", () => api.challenges.list());
  const loading = progress.status === "loading" || progress.status === "idle";
  const statusOf = new Map((progress.data?.lessons ?? []).map((l) => [l.lessonId, l.status]));
  const quiz = quizzes.data?.quizzes.find((q) => q.moduleId === moduleId);
  const mine = (challenges.data?.challenges ?? []).filter((c) => c.moduleId === moduleId);

  return (
    <ReadingPage>
      <PageHeader
        title={meta?.title ?? moduleId}
        description={meta?.summary}
        actions={
          <ButtonLink href="/learn" variant="ghost" size="sm" icon="chevron-left">
            All modules
          </ButtonLink>
        }
      />

      {progress.status === "error" && (
        <div role="alert" className="mb-6 flex items-center justify-between gap-3 rounded-lg border border-warning/45 px-4 py-2 text-small text-warning">
          <span>Progress unavailable: {errorMessage(progress.error)}</span>
          <Button variant="secondary" size="sm" onClick={progress.reload}>
            Retry
          </Button>
        </div>
      )}

      <section aria-labelledby="lessons-h" className="mb-10">
        <h2 id="lessons-h" className="mb-3 text-section font-medium text-ink">
          Lessons
        </h2>
        <ul className="divide-y divide-line rounded-lg border border-line bg-card">
          {lessons.map((l) => (
            <li key={l.id}>
              <Link
                href={lessonHref(l.id)}
                className="flex items-center gap-2 px-4 py-3 transition-colors duration-150 ease-out hover:bg-raised"
              >
                <span className="flex w-4 shrink-0 items-center justify-center">
                  {loading ? <Skeleton className="h-2 w-2" /> : <StatusDot status={statusOf.get(l.id) ?? "not-started"} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-body font-medium text-ink">{l.title}</p>
                  <p className="text-small text-ink-2">{l.summary}</p>
                </div>
                <span className="font-mono text-meta tabular-nums text-ink-3">{l.minutes} min</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="quiz-h" className="mb-10">
        <h2 id="quiz-h" className="mb-3 text-section font-medium text-ink">
          Module quiz
        </h2>
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div>
            {quizzes.status === "loading" || quizzes.status === "idle" ? (
              <Skeleton className="h-4 w-40" />
            ) : quizzes.status === "error" ? (
              <p className="text-small text-ink-2">Quiz details unavailable: {errorMessage(quizzes.error)}</p>
            ) : (
              <p className="text-small text-ink-2">
                {quiz ? `${quiz.questionCount} questions, graded on the server.` : "Graded on the server."}
              </p>
            )}
          </div>
          <ButtonLink href={`/learn/${moduleId}/quiz`} variant="primary">
            Take the quiz
          </ButtonLink>
        </Card>
      </section>

      <section aria-labelledby="ch-h">
        <h2 id="ch-h" className="mb-3 text-section font-medium text-ink">
          Challenges
        </h2>
        {challenges.status === "loading" || challenges.status === "idle" ? (
          <Skeleton className="h-16 w-full" />
        ) : challenges.status === "error" ? (
          <div className="flex items-center gap-3 text-small text-ink-2">
            <span>Challenges unavailable: {errorMessage(challenges.error)}</span>
            <Button variant="secondary" size="sm" onClick={challenges.reload}>
              Retry
            </Button>
          </div>
        ) : mine.length === 0 ? (
          <p className="text-small text-ink-2">No challenges for this module yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-card">
            {mine.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/challenges/${c.id}`}
                  className="flex h-11 items-center justify-between gap-2 px-4 transition-colors duration-150 ease-out hover:bg-raised"
                >
                  <span className="text-body text-ink">{c.title}</span>
                  <Badge tone={c.difficulty === "core" ? "accent" : "neutral"}>{c.difficulty}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </ReadingPage>
  );
}
