"use client";

import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { Stat } from "@/components/ui/stat";
import { MyClassesCard } from "@/components/dashboard/my-classes-card";
import { RecommendationsCard } from "@/components/dashboard/recommendations-card";
import { ModuleGrid } from "@/components/dashboard/module-grid";
import { ReviewQueue } from "@/components/dashboard/review-queue";
import { RecentActivity } from "@/components/dashboard/recent-activity";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { LESSON_OUTLINE, lessonHref, lessonsOfModule, moduleById } from "@/content/curriculum";
import type { LearnerAnalytics } from "@/lib/api/types";

function formatTime(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h ${m}m`;
}

function isZeroActivity(d: LearnerAnalytics): boolean {
  const t = d.totals;
  return (
    t.lessonsCompleted === 0 &&
    t.quizzesTaken === 0 &&
    t.challengesPassed === 0 &&
    d.recent.length === 0 &&
    d.modules.every((m) => m.lessonsStarted === 0 && m.challengesAttempted === 0)
  );
}

export function DashboardView() {
  const analytics = useResource("analytics-me", () => api.analytics.me());
  const progress = useResource("progress-list", () => api.progress.list());
  const challenges = useResource("challenges-list", () => api.challenges.list());

  if (analytics.status === "idle" || analytics.status === "loading") {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-6">
        <span className="sr-only">Loading your progress</span>
        <div className="grid grid-cols-2 gap-6 md:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
        <Skeleton className="h-16" />
        <div className="flex flex-col gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      </div>
    );
  }

  if (analytics.status === "error" || !analytics.data) {
    const notConfigured = analytics.error?.code === "DATA_NOT_CONFIGURED";
    return (
      <ErrorState
        title={notConfigured ? "Progress storage is not set up" : undefined}
        message={
          notConfigured
            ? "The backend has no database configured, so progress cannot be saved or shown. An administrator needs to connect it."
            : errorMessage(analytics.error)
        }
        code={analytics.error?.code}
        onRetry={notConfigured ? undefined : analytics.reload}
      />
    );
  }

  const d = analytics.data;

  if (isZeroActivity(d)) {
    const first = LESSON_OUTLINE[0];
    return (
      <div className="flex flex-col gap-8">
        <Card className="flex flex-col items-start gap-3 p-6">
          <h2 className="text-sub font-medium text-ink">Start with {first.title}</h2>
          <p className="text-small text-ink-2">
            Nothing recorded yet. Complete a lesson, take a quiz or pass a challenge and your numbers appear here.
          </p>
          <ButtonLink href={lessonHref(first.id)}>Start learning</ButtonLink>
        </Card>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr]">
          <RecommendationsCard />
          <MyClassesCard />
        </div>
      </div>
    );
  }

  const challengeTotal = challenges.data?.challenges.length;
  const doneIds = new Set(
    (progress.data?.lessons ?? []).filter((l) => l.status === "completed").map((l) => l.lessonId),
  );

  const challengeTitles: Record<string, string> = {};
  for (const c of challenges.data?.challenges ?? []) challengeTitles[c.id] = c.title;

  let continueCard;
  if (d.nextModule === null) {
    continueCard = <p className="text-body text-ink">All modules mastered</p>;
  } else if (progress.status === "idle" || progress.status === "loading") {
    continueCard = (
      <div role="status" aria-busy="true" className="flex flex-col gap-2">
        <span className="sr-only">Finding your next lesson</span>
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-5 w-64" />
      </div>
    );
  } else {
    const mod = moduleById(d.nextModule);
    const next = progress.data ? lessonsOfModule(d.nextModule).find((l) => !doneIds.has(l.id)) : undefined;
    const known = progress.data !== null;
    continueCard = (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-small text-ink-2">{mod?.title ?? d.nextModule}</p>
          <p className="text-body font-medium text-ink">
            {!known ? "Continue this module" : next ? next.title : "Module quiz"}
          </p>
        </div>
        <ButtonLink
          href={next ? lessonHref(next.id) : known ? `/learn/${d.nextModule}/quiz` : `/learn/${d.nextModule}`}
        >
          Continue
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-2 gap-6 md:grid-cols-5">
        <Stat label="Lessons completed" value={d.totals.lessonsCompleted} format={(n) => `${Math.round(n)} / ${LESSON_OUTLINE.length}`} />
        {d.totals.quizAverage === null ? (
          <div className="flex flex-col gap-1">
            <span className="text-small text-ink-2">Quiz average</span>
            <span className="font-mono tabular-nums text-title text-ink">—</span>
          </div>
        ) : (
          <Stat label="Quiz average" value={d.totals.quizAverage * 100} format={(n) => `${Math.round(n)}%`} />
        )}
        <Stat
          label="Challenges passed"
          value={d.totals.challengesPassed}
          format={(n) => `${Math.round(n)} / ${challengeTotal ?? "—"}`}
        />
        <Stat label="Time spent" value={d.totals.timeSpentS} format={(n) => formatTime(n)} />
        <Stat label="Streak" value={d.streakDays} format={(n) => `${Math.round(n)} ${Math.round(n) === 1 ? "day" : "days"}`} />
      </div>

      <Card className="p-4">{continueCard}</Card>

      <p className="flex items-center gap-2 text-small text-ink-2">
        <Link href="/skills" className="text-accent-ink underline transition-colors duration-150 ease-out hover:text-ink">
          Skill map
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/plan" className="text-accent-ink underline transition-colors duration-150 ease-out hover:text-ink">
          Study plan
        </Link>
      </p>

      <ReviewQueue />

      <section aria-labelledby="mastery-h" className="flex flex-col gap-2">
        <h2 id="mastery-h" className="text-sub font-medium text-ink">
          Module mastery
        </h2>
        <ModuleGrid modules={d.modules} weak={d.weakModules} />
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr]">
        <RecentActivity items={d.recent} challengeTitles={challengeTitles} />
        <div className="flex flex-col gap-6">
          <RecommendationsCard />
          <MyClassesCard />
        </div>
      </div>
    </div>
  );
}
