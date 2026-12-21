"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { moduleById } from "@/content/curriculum";
import type { ModuleId } from "@/content/types";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import type { QuizAnswers, QuizAttemptResult } from "@/lib/api/types";
import { useResource } from "@/lib/api/use-resource";
import { useConcepts } from "@/lib/concepts/use-concepts";
import { emitKetEvent } from "@/lib/ket/events";
import { QuestionField, isAnswered, toAnswer, type Draft } from "@/components/learn/question-field";
import { PageHeader, ReadingPage } from "@/components/shell/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { ConceptChips } from "@/components/concepts/concept-chips";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";

function reviewLine(title: string, dueAt: string | null): string {
  if (dueAt === null) return `${title} · no review needed`;
  const days = Math.max(1, Math.ceil((new Date(dueAt).getTime() - Date.now()) / 86_400_000));
  return `${title} · review in ${days} ${days === 1 ? "day" : "days"}`;
}

export function ModuleQuiz({ moduleId }: { moduleId: ModuleId }) {
  const meta = moduleById(moduleId);
  const moduleHref = `/learn/${moduleId}`;
  const quiz = useResource(`quiz:${moduleId}`, () => api.quizzes.get(moduleId), {
    isEmpty: (d) => d.quiz.questions.length === 0,
  });
  const router = useRouter();
  const { byId: concepts } = useConcepts();
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [practising, setPractising] = useState(false);
  const [practiceNote, setPracticeNote] = useState<string | null>(null);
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
      <ReadingPage>
      <div className="mx-auto w-full max-w-[720px]">
        {header}
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading quiz">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      </div>
    </ReadingPage>
    );
  }
  if (quiz.status === "error") {
    return (
      <ReadingPage>
      <div className="mx-auto w-full max-w-[720px]">
        {header}
        <ErrorState
          title="Could not load the quiz"
          message={quiz.error ? errorMessage(quiz.error) : "Something went wrong."}
          code={quiz.error?.code}
          onRetry={quiz.reload}
          action={quiz.error?.status === 401 ? signIn : undefined}
        />
      </div>
    </ReadingPage>
    );
  }
  if (quiz.status === "empty" || !quiz.data) {
    return (
      <ReadingPage>
      <div className="mx-auto w-full max-w-[720px]">
        {header}
        <EmptyState
          icon={<Icon name="book" size={20} />}
          title="No questions yet"
          description="This module's quiz has no questions."
          action={back}
        />
      </div>
    </ReadingPage>
    );
  }

  const questions = quiz.data.quiz.questions;
  const allAnswered = questions.every((q) => isAnswered(q, draft[q.id]));
  const byId = new Map(result?.results.map((r) => [r.questionId, r]));

  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const answers: QuizAnswers = {};
      for (const q of questions) answers[q.id] = toAnswer(q, draft[q.id]);
      setResult(await api.quizzes.attempt(moduleId, answers));
      emitKetEvent({ type: "activity", kind: "quiz" });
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
    setPracticeNote(null);
  }

  async function practise() {
    if (!result) return;
    setPractising(true);
    setPracticeNote(null);
    try {
      const { set } = await api.practice.create({ source: "mistakes", attemptId: result.attemptId });
      if (set) router.push(`/practice/${encodeURIComponent(set.id)}`);
      else setPracticeNote("Nothing to practise");
    } catch (e) {
      setPracticeNote(errorMessage(e));
    } finally {
      setPractising(false);
    }
  }

  const title = (id: string) => concepts.get(id)?.title ?? id;
  const missed = result?.missedConcepts ?? [];
  const review = result?.review ?? [];

  return (
    <ReadingPage>
      <div className="mx-auto w-full max-w-[720px]">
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
      {result && (
        <Card className="mb-6 flex flex-col gap-3">
          {missed.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-small text-ink-2">You missed: {missed.map(title).join(", ")}</p>
              <ConceptChips ids={missed} />
            </div>
          )}
          {review.length > 0 && (
            <ul className="flex flex-col gap-1">
              {review.map((r) => (
                <li key={r.conceptId} className="text-small tabular-nums text-ink-2">
                  {reviewLine(title(r.conceptId), r.dueAt)}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" loading={practising} disabled={practising} onClick={practise}>
              Practice from mistakes
            </Button>
            {practiceNote && (
              <span className="text-small text-ink-2" role="status">
                {practiceNote}
              </span>
            )}
          </div>
        </Card>
      )}
      <ol className="flex flex-col gap-4">
        {questions.map((q, i) => (
          <li key={q.id}>
            <QuestionField
              index={i}
              name={q.id}
              question={q}
              value={draft[q.id]}
              onChange={(v) => setDraft((d) => ({ ...d, [q.id]: v }))}
              result={byId.get(q.id) ?? null}
              disabled={result !== null}
            />
          </li>
        ))}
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
    </div>
    </ReadingPage>
  );
}
