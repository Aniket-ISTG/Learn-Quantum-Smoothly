"use client";

import { useState } from "react";
import { moduleById } from "@/content/curriculum";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import type { PracticeAnswerResult, PracticeResult, ReviewUpdate } from "@/lib/api/types";
import { useResource } from "@/lib/api/use-resource";
import { useConcepts } from "@/lib/concepts/use-concepts";
import { emitKetEvent } from "@/lib/ket/events";
import { QuestionField, isAnswered, toAnswer, type Draft } from "@/components/learn/question-field";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";

function reviewLine(title: string, dueAt: string | null): string {
  if (dueAt === null) return `${title} · no review needed`;
  const days = Math.max(1, Math.ceil((new Date(dueAt).getTime() - Date.now()) / 86_400_000));
  return `${title} · review in ${days} ${days === 1 ? "day" : "days"}`;
}

export function PracticeView({ id }: { id: string }) {
  const practice = useResource(`practice:${id}`, () => api.practice.get(id));
  const { byId: concepts } = useConcepts();
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<PracticeAnswerResult | null>(null);
  const [submitError, setSubmitError] = useState<{ message: string; unauthorized: boolean } | null>(null);

  const signIn = (
    <ButtonLink href={`/login?next=${encodeURIComponent(`/practice/${id}`)}`} variant="primary" size="sm">
      Sign in
    </ButtonLink>
  );

  if (practice.status === "idle" || practice.status === "loading") {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading practice set">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-32 w-full" />
        ))}
      </div>
    );
  }
  if (practice.status === "error") {
    const notFound = practice.error?.status === 404;
    return (
      <ErrorState
        title={notFound ? "Practice set not found" : "Could not load the practice set"}
        message={practice.error ? errorMessage(practice.error) : "Something went wrong."}
        code={practice.error?.code}
        onRetry={notFound ? undefined : practice.reload}
        action={
          practice.error?.status === 401 ? (
            signIn
          ) : notFound ? (
            <ButtonLink href="/dashboard" variant="secondary" size="sm">
              Back to dashboard
            </ButtonLink>
          ) : undefined
        }
      />
    );
  }
  const set = practice.data?.set;
  if (practice.status === "empty" || !set || set.items.length === 0) {
    return (
      <EmptyState
        icon={<Icon name="book" size={20} />}
        title="Nothing to practise"
        description="This set has no questions."
        action={
          <ButtonLink href="/dashboard" variant="secondary" size="sm">
            Back to dashboard
          </ButtonLink>
        }
      />
    );
  }

  const items = set.items;
  const results: PracticeResult[] | null = submitted?.results ?? practice.data?.results ?? null;
  const done = results !== null || set.completedAt !== null;
  const resultByKey = new Map(results?.map((r) => [r.key, r]));
  const unanswered = items.filter((it) => !isAnswered(it, draft[it.key])).length;

  const correct = submitted?.correct ?? results?.filter((r) => r.correct).length ?? 0;
  const total = submitted?.total ?? items.length;
  const score = submitted?.score ?? set.score ?? (total > 0 ? correct / total : 0);
  const review: ReviewUpdate[] = submitted?.review ?? [];
  const title = (cid: string) => concepts.get(cid)?.title ?? cid;
  const quizIds = [...new Set(items.map((it) => it.quizId))];

  async function submit() {
    setConfirming(false);
    setSubmitting(true);
    setSubmitError(null);
    try {
      const answers: Record<string, string | string[] | number> = {};
      for (const it of items) if (isAnswered(it, draft[it.key])) answers[it.key] = toAnswer(it, draft[it.key]);
      setSubmitted(await api.practice.answer(id, answers));
      emitKetEvent({ type: "activity", kind: "practice" });
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 409) {
        // Already completed elsewhere: load the stored results.
        practice.reload();
        setSubmitError(null);
      } else {
        setSubmitError({ message: errorMessage(e), unauthorized: status === 401 });
      }
    } finally {
      setSubmitting(false);
    }
  }

  function onSubmit() {
    if (unanswered > 0) setConfirming(true);
    else void submit();
  }

  return (
    <>
      {done && (
        <Card className="mb-6 flex flex-col gap-4" role="status">
          <div>
            <p className="text-small text-ink-2">Score</p>
            <p className="font-mono text-title tabular-nums text-ink">{Math.round(score * 100)}%</p>
            <p className="text-small tabular-nums text-ink-2">
              {correct} of {total} correct
            </p>
          </div>
          {review.length > 0 && (
            <ul className="flex flex-col gap-1">
              {review.map((r) => (
                <li key={r.conceptId} className="text-small tabular-nums text-ink-2">
                  {reviewLine(title(r.conceptId), r.dueAt)}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <ButtonLink href="/dashboard" variant="primary">
              Back to dashboard
            </ButtonLink>
            {quizIds.map((qid) => (
              <ButtonLink key={qid} href={`/learn/${qid}/quiz`} variant="secondary">
                {quizIds.length === 1 ? "Module quiz" : `${moduleById(qid)?.title ?? qid} quiz`}
              </ButtonLink>
            ))}
          </div>
        </Card>
      )}
      <ol className="flex flex-col gap-4">
        {items.map((it, i) => (
          <li key={it.key}>
            <QuestionField
              index={i}
              name={it.key}
              question={{ id: it.questionId, type: it.type, prompt: it.prompt, choices: it.choices, concepts: it.concepts }}
              value={draft[it.key]}
              onChange={(v) => setDraft((d) => ({ ...d, [it.key]: v }))}
              result={resultByKey.get(it.key) ?? null}
              disabled={done || submitting}
            />
          </li>
        ))}
      </ol>
      {!done && (
        <div className="mt-6 flex flex-col gap-3">
          {submitError && (
            <ErrorState
              title="Could not submit"
              message={submitError.message}
              action={submitError.unauthorized ? signIn : undefined}
            />
          )}
          <div className="flex items-center gap-3">
            <Button variant="primary" loading={submitting} disabled={submitting} onClick={onSubmit}>
              {unanswered > 0 ? `Submit with ${unanswered} unanswered` : "Submit"}
            </Button>
            <span className="text-small text-ink-2">One attempt per set.</span>
          </div>
        </div>
      )}
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Submit with unanswered questions"
        description={`${unanswered} of ${items.length} unanswered. They count as wrong and you cannot resubmit.`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep answering
            </Button>
            <Button variant="primary" onClick={() => void submit()}>
              Submit
            </Button>
          </>
        }
      >
        <p className="text-small text-ink-2">Answered questions are graded as entered.</p>
      </Dialog>
    </>
  );
}
