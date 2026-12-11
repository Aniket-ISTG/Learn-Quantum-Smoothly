"use client";

import { useState } from "react";
import { moduleById } from "@/content/curriculum";
import type { ModuleId } from "@/content/types";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import type { Question, QuizAnswers, QuizAttemptResult } from "@/lib/api/types";
import { useResource } from "@/lib/api/use-resource";
import { PageHeader, ReadingPage } from "@/components/shell/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Markdown } from "@/components/ui/markdown";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";

type Draft = Record<string, string | string[]>;

function isAnswered(q: Question, d: Draft): boolean {
  const v = d[q.id];
  if (q.type === "multi") return Array.isArray(v) && v.length > 0;
  if (q.type === "numeric") return typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v));
  return typeof v === "string" && v !== "";
}

function toAnswers(questions: Question[], d: Draft): QuizAnswers {
  const out: QuizAnswers = {};
  for (const q of questions) {
    const v = d[q.id];
    out[q.id] = q.type === "numeric" ? Number(v) : (v as string | string[]);
  }
  return out;
}

export function ModuleQuiz({ moduleId }: { moduleId: ModuleId }) {
  const meta = moduleById(moduleId);
  const moduleHref = `/learn/${moduleId}`;
  const quiz = useResource(`quiz:${moduleId}`, () => api.quizzes.get(moduleId), {
    isEmpty: (d) => d.quiz.questions.length === 0,
  });
  const [draft, setDraft] = useState<Draft>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ message: string; unauthorized: boolean } | null>(null);
  const [result, setResult] = useState<QuizAttemptResult | null>(null);

  const back = (
    <ButtonLink href={moduleHref} variant="ghost" size="sm" icon="chevron-left">
      Back to module
    </ButtonLink>
  );
  const header = (
    <PageHeader
      title={quiz.data?.quiz.title ?? `${meta?.title ?? moduleId} quiz`}
      description="Graded on the server. Answer every question to submit."
      actions={back}
    />
  );
  const signIn = (
    <ButtonLink href={`/login?next=${encodeURIComponent(`/learn/${moduleId}/quiz`)}`} variant="primary" size="sm">
      Sign in
    </ButtonLink>
  );

  if (quiz.status === "idle" || quiz.status === "loading") {
    return (
      <ReadingPage className="max-w-[720px]">
        {header}
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading quiz">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      </ReadingPage>
    );
  }
  if (quiz.status === "error") {
    return (
      <ReadingPage className="max-w-[720px]">
        {header}
        <ErrorState
          title="Could not load the quiz"
          message={quiz.error ? errorMessage(quiz.error) : "Something went wrong."}
          code={quiz.error?.code}
          onRetry={quiz.reload}
          action={quiz.error?.status === 401 ? signIn : undefined}
        />
      </ReadingPage>
    );
  }
  if (quiz.status === "empty" || !quiz.data) {
    return (
      <ReadingPage className="max-w-[720px]">
        {header}
        <EmptyState
          icon={<Icon name="book" size={20} />}
          title="No questions yet"
          description="This module's quiz has no questions."
          action={back}
        />
      </ReadingPage>
    );
  }

  const questions = quiz.data.quiz.questions;
  const allAnswered = questions.every((q) => isAnswered(q, draft));
  const byId = new Map(result?.results.map((r) => [r.questionId, r]));

  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      setResult(await api.quizzes.attempt(moduleId, toAnswers(questions, draft)));
    } catch (e) {
      const status = (e as { status?: number }).status;
      setSubmitError({ message: errorMessage(e), unauthorized: status === 401 });
    } finally {
      setSubmitting(false);
    }
  }

  function retake() {
    setResult(null);
    setDraft({});
    setSubmitError(null);
  }

  return (
    <ReadingPage className="max-w-[720px]">
      {header}
      {result && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-4" role="status">
          <div>
            <p className="text-small text-ink-2">Score</p>
            <p className="font-mono text-title tabular-nums text-ink">{Math.round(result.score * 100)}%</p>
            <p className="text-small text-ink-2">
              {result.correct} of {result.total} correct
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button icon="refresh" onClick={retake}>
              Retake
            </Button>
            {back}
          </div>
        </Card>
      )}
      <ol className="flex flex-col gap-4">
        {questions.map((q, i) => {
          const r = byId.get(q.id);
          const locked = result !== null;
          const val = draft[q.id];
          return (
            <li key={q.id}>
              <Card>
                <fieldset disabled={locked} className="min-w-0">
                  <legend className="mb-3 flex w-full items-start gap-3">
                    <span className="font-mono text-small tabular-nums text-ink-3">{i + 1}.</span>
                    <Markdown className="min-w-0 flex-1">{q.prompt}</Markdown>
                  </legend>
                  {q.type === "numeric" ? (
                    <Input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      aria-label={`Answer for question ${i + 1}`}
                      value={typeof val === "string" ? val : ""}
                      onChange={(e) => setDraft((d) => ({ ...d, [q.id]: e.target.value }))}
                    />
                  ) : (
                    <div className="flex flex-col gap-2">
                      {(q.choices ?? []).map((c) => {
                        const multi = q.type === "multi";
                        const checked = multi
                          ? Array.isArray(val) && val.includes(c.id)
                          : val === c.id;
                        return (
                          <label
                            key={c.id}
                            className="flex min-h-9 cursor-pointer items-center gap-3 rounded-md border border-line bg-card px-3 py-1.5 text-body text-ink transition-colors duration-150 ease-out hover:border-line-strong has-[:checked]:border-accent has-[:checked]:bg-accent-soft"
                          >
                            <input
                              type={multi ? "checkbox" : "radio"}
                              name={q.id}
                              value={c.id}
                              checked={checked}
                              className="shrink-0 accent-[var(--color-accent)]"
                              onChange={() =>
                                setDraft((d) => {
                                  if (!multi) return { ...d, [q.id]: c.id };
                                  const cur = Array.isArray(d[q.id]) ? (d[q.id] as string[]) : [];
                                  return {
                                    ...d,
                                    [q.id]: cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id],
                                  };
                                })
                              }
                            />
                            <Markdown className="min-w-0 flex-1">{c.text}</Markdown>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </fieldset>
                {r && (
                  <div className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
                    <p className={r.correct ? "text-small font-medium text-positive" : "text-small font-medium text-negative"}>
                      {r.correct ? "Correct" : "Incorrect"}
                    </p>
                    {r.explanation && <Markdown>{r.explanation}</Markdown>}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ol>
      {!result && (
        <div className="mt-6 flex flex-col gap-3">
          {submitError && (
            <ErrorState
              title="Could not submit"
              message={submitError.message}
              action={submitError.unauthorized ? signIn : undefined}
            />
          )}
          <div className="flex items-center gap-3">
            <Button variant="primary" loading={submitting} disabled={!allAnswered || submitting} onClick={submit}>
              Submit
            </Button>
            {!allAnswered && <span className="text-small text-ink-2">Answer all questions to submit.</span>}
          </div>
        </div>
      )}
    </ReadingPage>
  );
}
