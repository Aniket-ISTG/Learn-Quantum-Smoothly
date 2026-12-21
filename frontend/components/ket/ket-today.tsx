"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { lessonHref } from "@/content/curriculum";
import { closeKet, openKet, type KetActionButton } from "@/lib/ket/store";
import type { Nudge } from "@/lib/ket/nudges";
import { greeting, goalLabel, streakLabel } from "@/lib/ket/greeting";
import { useCompanion } from "@/lib/ket/use-companion";
import { Button, IconButton } from "@/components/ui/button";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { ProgressBar } from "@/components/ui/progress";
import { PlanToday } from "@/components/plan/plan-today";
import { KetFigure } from "@/components/ket/ket-figure";
import { cn } from "@/lib/ui/cn";

const MAX_DUE = 5;
const MAX_GOAL = 10;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 border-t border-line pt-4">
      <h3 className="text-small font-medium text-ink-2">{title}</h3>
      {children}
    </section>
  );
}

function ActionLink({ item }: { item: KetActionButton }) {
  const { action, label } = item;
  if (action.kind === "link") {
    return (
      <Link
        href={action.href}
        onClick={closeKet}
        className="text-small text-accent-ink underline underline-offset-2"
      >
        {label}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={() => openKet({ mode: action.mode, prompt: action.prompt })}
      className="text-small text-accent-ink underline underline-offset-2"
    >
      {label}
    </button>
  );
}

function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange(next: boolean): void;
  label: string;
  hint: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col">
        <span id="ket-quiet-label" className="text-body text-ink">
          {label}
        </span>
        <span className="text-small text-ink-2">{hint}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby="ket-quiet-label"
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full border transition-colors duration-150",
          checked ? "border-accent bg-accent" : "border-line-strong bg-raised",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-0.5 size-4 rounded-full bg-card shadow-sm transition-transform duration-150",
            checked ? "translate-x-5" : "translate-x-0.5",
            !checked && "border border-line-strong",
          )}
        />
      </button>
    </div>
  );
}

export function KetToday({ noticed }: { noticed: Nudge[] }) {
  const router = useRouter();
  const companion = useCompanion();
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewNote, setReviewNote] = useState<string | null>(null);

  const { data } = companion;
  if (!data) {
    if (companion.status === "error" && companion.error) {
      return (
        <div className="p-4">
          <ErrorState
            title="I could not load your day"
            message={errorMessage(companion.error)}
            onRetry={companion.reload}
          />
        </div>
      );
    }
    return (
      <div className="p-4">
        <LoadingBlock label="Loading your day" lines={5} />
      </div>
    );
  }

  const line = greeting(data, new Date(data.generatedAt));
  const { streak, dailyGoal, reviews, weakConcepts } = data;
  const goalValue = dailyGoal.target > 0 ? dailyGoal.done / dailyGoal.target : 0;

  async function startReview() {
    setReviewBusy(true);
    setReviewNote(null);
    try {
      const { set } = await api.practice.create({ source: "review" });
      if (!set) {
        setReviewNote("Nothing to practise");
        return;
      }
      closeKet();
      router.push(`/practice/${set.id}`);
    } catch (e) {
      setReviewNote(errorMessage(e));
    } finally {
      setReviewBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-start gap-3">
        <KetFigure mood={line.mood} size={40} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-body text-ink">{line.text}</p>
          {line.action && <ActionLink item={line.action} />}
        </div>
      </div>

      <Section title="Streak and goal">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-mono text-small tabular-nums text-ink">{streakLabel(streak)}</p>
          <p className="font-mono text-meta tabular-nums text-ink-3">{`Best ${streak.best}`}</p>
        </div>
        <ProgressBar
          value={goalValue}
          label={`Daily goal, ${dailyGoal.done} of ${dailyGoal.target}`}
          tone={dailyGoal.met ? "success" : "accent"}
        />
        <div className="flex items-center justify-between gap-3">
          <p className="font-mono text-small tabular-nums text-ink-2">{goalLabel(dailyGoal)}</p>
          <div className="flex items-center gap-1" role="group" aria-label="Daily goal target">
            <IconButton
              icon="minus"
              label="Lower daily goal"
              size="sm"
              disabled={dailyGoal.target <= 1}
              onClick={() => void companion.setDailyGoal(dailyGoal.target - 1)}
            />
            <span className="w-6 text-center font-mono text-small tabular-nums text-ink">{dailyGoal.target}</span>
            <IconButton
              icon="plus"
              label="Raise daily goal"
              size="sm"
              disabled={dailyGoal.target >= MAX_GOAL}
              onClick={() => void companion.setDailyGoal(dailyGoal.target + 1)}
            />
          </div>
        </div>
      </Section>

      <Section title="Due reviews">
        {reviews.dueCount === 0 ? (
          <p className="text-small text-ink-2">
            {reviews.nextDueAt
              ? `Nothing due. Next review ${reviews.nextDueAt.slice(0, 10)}`
              : "Nothing due"}
          </p>
        ) : (
          <>
            <ul className="flex flex-col">
              {reviews.due.slice(0, MAX_DUE).map((r) => (
                <li key={r.conceptId} className="flex min-h-9 items-center justify-between gap-2 border-b border-line py-1 last:border-b-0">
                  <Link
                    href={lessonHref(r.lessonId)}
                    onClick={closeKet}
                    className="min-w-0 flex-1 truncate text-body text-ink transition-colors duration-150 hover:text-accent-ink"
                  >
                    {r.title}
                  </Link>
                  <span className="font-mono text-meta tabular-nums text-ink-3">{`box ${r.box}`}</span>
                </li>
              ))}
            </ul>
            {reviews.dueCount > MAX_DUE && (
              <p className="font-mono text-meta tabular-nums text-ink-3">{`${reviews.dueCount - MAX_DUE} more due`}</p>
            )}
            <div className="flex items-center gap-3">
              <Button variant="primary" size="sm" loading={reviewBusy} onClick={() => void startReview()}>
                Review now
              </Button>
              {reviewNote && (
                <span role="status" className="text-small text-ink-2">
                  {reviewNote}
                </span>
              )}
            </div>
          </>
        )}
      </Section>

      {weakConcepts.length > 0 && (
        <Section title="Weak concepts">
          <ul className="flex flex-col">
            {weakConcepts.map((w) => (
              <li key={w.conceptId} className="flex min-h-9 items-center justify-between gap-2 border-b border-line py-1 last:border-b-0">
                <Link
                  href={lessonHref(w.lessonId)}
                  onClick={closeKet}
                  className="min-w-0 flex-1 truncate text-body text-ink transition-colors duration-150 hover:text-accent-ink"
                >
                  {w.title}
                </Link>
                <span className="font-mono text-meta tabular-nums text-ink-3">{`missed ${w.lapses}`}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Today's plan">
        {data.studyPlan && data.studyPlan.today.length > 0 ? (
          <PlanToday items={data.studyPlan.today} compact />
        ) : (
          <div className="flex flex-col items-start gap-2">
            <p className="text-small text-ink-2">No plan for today.</p>
            <Button variant="secondary" size="sm" onClick={() => openKet({ mode: "plan" })}>
              Make a plan
            </Button>
          </div>
        )}
      </Section>

      {noticed.length > 0 && (
        <Section title="Ket noticed">
          <ul className="flex flex-col gap-2">
            {noticed.slice(0, 5).map((n) => (
              <li key={n.id} className="flex flex-col gap-1 rounded-lg border border-line p-3">
                <p className="text-small text-ink">{n.text}</p>
                {n.actions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-3">
                    {n.actions.map((a) => (
                      <ActionLink key={a.label} item={a} />
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Nudges">
        <Switch
          checked={companion.quiet}
          onChange={(q) => void companion.setQuiet(q)}
          label="Quiet mode"
          hint="I stay silent unless you open me"
        />
      </Section>
    </div>
  );
}
