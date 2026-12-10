"use client";

import { Card } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { Stat } from "@/components/ui/stat";
import { MyClassesCard } from "@/components/dashboard/my-classes-card";
import { RecommendationsCard } from "@/components/dashboard/recommendations-card";
import { ModuleGrid } from "@/components/dashboard/module-grid";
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
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-32" />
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
          <h2 className="text-h3 font-semibold text-fg">Start with {first.title}</h2>
          <p className="text-small text-fg-muted">
            Nothing recorded yet. Complete a lesson, take a quiz or pass a challenge and your numbers appear here.
          </p>
          <ButtonLink href={lessonHref(first.id)}>Start learning</ButtonLink>
        </Card>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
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

  let continueCard;
  if (d.nextModule === null) {
    continueCard = <p className="text-body text-fg">All modules mastered</p>;
  } else {
    const mod = moduleById(d.nextModule);
    const next = lessonsOfModule(d.nextModule).find((l) => !doneIds.has(l.id));
    continueCard = (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-caption text-fg-faint">{mod?.title ?? d.nextModule}</p>
          <p className="text-body font-medium text-fg">{next ? next.title : "Module quiz"}</p>
        </div>
        <ButtonLink href={next ? lessonHref(next.id) : `/learn/${d.nextModule}`}>Continue</ButtonLink>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-2 gap-6 md:grid-cols-5">
        <Stat label="Lessons completed" value={d.totals.lessonsCompleted} format={(n) => `${Math.round(n)} / ${LESSON_OUTLINE.length}`} />
        {d.totals.quizAverage === null ? (
          <div className="flex flex-col gap-1">
            <span className="text-label text-fg-faint">Quiz average</span>
            <span className="font-mono tabular-nums text-h3 text-fg">—</span>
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

      <section aria-labelledby="mastery-h" className="flex flex-col gap-3">
        <h2 id="mastery-h" className="text-h4 font-semibold text-fg">
          Module mastery
        </h2>
        <ModuleGrid modules={d.modules} weak={d.weakModules} />
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <RecentActivity items={d.recent} />
        <div className="flex flex-col gap-6">
          <RecommendationsCard />
          <MyClassesCard />
        </div>
      </div>
    </div>
  );
}
