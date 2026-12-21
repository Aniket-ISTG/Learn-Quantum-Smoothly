"use client";

import { useState } from "react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { PlanForm } from "@/components/plan/plan-form";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { planItemHref } from "@/lib/plan/links";
import { cn } from "@/lib/ui/cn";
import type { PlanItem, StudyPlan } from "@/lib/api/types";

const KIND_LABEL: Record<PlanItem["kind"], string> = {
  lesson: "Lesson",
  quiz: "Quiz",
  practice: "Practice",
  review: "Review",
  challenge: "Challenge",
};

function todayKey(): string {
  return new Date().toLocaleDateString("en-CA");
}

function dayLabel(key: string): string {
  const d = new Date(`${key}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
}

function PlanSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">Loading your study plan</span>
      <Skeleton className="h-10 w-2/3" />
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
      ))}
    </div>
  );
}

function PlanBody({ plan, onRegenerate }: { plan: StudyPlan; onRegenerate(p: StudyPlan): void }) {
  const [regenerating, setRegenerating] = useState(false);
  const today = todayKey();
  const { done, total } = plan.followThrough;
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <p className="max-w-2xl text-body text-ink">{plan.summary}</p>
        <p className="text-small text-ink-2">
          <span className="font-mono tabular-nums">
            {done} of {total}
          </span>{" "}
          done this week
          <span className="px-2 text-ink-3" aria-hidden="true">
            ·
          </span>
          {plan.source === "ai" ? "Drafted by Ket (AI)" : "Built from your progress"}
        </p>
      </div>

      {plan.days.map((day) => {
        const isToday = day.date === today;
        return (
          <section
            key={day.date}
            aria-labelledby={`day-${day.date}`}
            className={cn("flex flex-col gap-2", isToday && "border-l-2 border-accent pl-4")}
          >
            <h2 id={`day-${day.date}`} className="flex items-baseline gap-2 text-sub font-medium text-ink">
              {dayLabel(day.date)}
              {isToday && <span className="text-small font-normal text-accent-ink">Today</span>}
            </h2>
            {day.items.length === 0 ? (
              <p className="text-small text-ink-3">Rest day</p>
            ) : (
              <ul className="flex flex-col">
                {day.items.map((item) => (
                  <li key={item.id} className="flex flex-col gap-1 border-b border-line py-2 last:border-b-0">
                    <div className="flex min-h-9 items-center gap-2">
                      <span className="flex w-4 shrink-0 justify-center text-positive">
                        {item.done && <Icon name="check" />}
                      </span>
                      <span className="w-20 shrink-0 text-small text-ink-2">{KIND_LABEL[item.kind]}</span>
                      <Link
                        href={planItemHref(item)}
                        className={cn(
                          "min-w-0 flex-1 text-body transition-colors duration-150 hover:text-accent-ink",
                          item.done ? "text-ink-2" : "text-ink",
                        )}
                      >
                        {item.title}
                      </Link>
                      {item.done && <span className="text-meta text-ink-2">Done</span>}
                      <span className="w-14 shrink-0 text-right font-mono text-meta tabular-nums text-ink-3">
                        {item.minutes} min
                      </span>
                    </div>
                    <p className="pl-[104px] text-small text-ink-2">{item.why}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <Card className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sub font-medium text-ink">Make a new plan</h2>
          {!regenerating && (
            <button
              type="button"
              onClick={() => setRegenerating(true)}
              className="text-small text-accent-ink transition-colors duration-150 hover:underline"
            >
              Open form
            </button>
          )}
        </div>
        {regenerating && <PlanForm initialGoal={plan.goal} onCreated={onRegenerate} />}
      </Card>
    </div>
  );
}

export function StudyPlanView() {
  const latest = useResource("study-plan-latest", () => api.studyPlan.latest());
  const [created, setCreated] = useState<StudyPlan | null>(null);

  if (created) return <PlanBody plan={created} onRegenerate={setCreated} />;

  if (latest.status === "idle" || latest.status === "loading") return <PlanSkeleton />;

  if (latest.status === "error" || !latest.data) {
    const unauthorized = latest.error?.status === 401;
    const notConfigured = latest.error?.code === "DATA_NOT_CONFIGURED";
    return (
      <ErrorState
        title={notConfigured ? "Progress storage is not set up" : undefined}
        message={
          notConfigured
            ? "The backend has no database configured, so plans cannot be saved or shown. An administrator needs to connect it."
            : latest.error?.code === "AUTH_UNAVAILABLE"
              ? "Sign-in check is unavailable. You are still signed in; retry in a moment"
              : errorMessage(latest.error)
        }
        code={latest.error?.code}
        onRetry={notConfigured || unauthorized ? undefined : latest.reload}
        action={
          unauthorized ? (
            <ButtonLink href={`/login?next=${encodeURIComponent("/plan")}`} variant="primary" size="sm">
              Sign in
            </ButtonLink>
          ) : undefined
        }
      />
    );
  }

  const plan = latest.data.plan;
  if (!plan) {
    return (
      <div className="flex flex-col gap-6">
        <EmptyState
          title="No plan yet"
          description="Set a goal and a daily time budget. The plan uses your reviews, weak concepts and unfinished lessons."
        />
        <PlanForm onCreated={setCreated} />
      </div>
    );
  }

  return <PlanBody plan={plan} onRegenerate={setCreated} />;
}
