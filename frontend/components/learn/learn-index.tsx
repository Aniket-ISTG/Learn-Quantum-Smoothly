"use client";

import Link from "next/link";
import { LESSON_OUTLINE, MODULES, TRACKS, lessonHref, lessonsOfModule } from "@/content/curriculum";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { PageHeader, ReadingPage } from "@/components/shell/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/states";
import { StatusDot } from "@/components/viz/meter";

export function LearnIndex() {
  const progress = useResource("progress", () => api.progress.list());
  const loading = progress.status === "loading" || progress.status === "idle";
  const statusOf = new Map((progress.data?.lessons ?? []).map((l) => [l.lessonId, l.status]));

  const resume = progress.data
    ? LESSON_OUTLINE.find((o) => statusOf.get(o.id) === "started")
    : undefined;

  return (
    <ReadingPage>
      <PageHeader
        title="Curriculum"
        description="12 modules, 31 lessons. Each lesson has a live circuit, a short check and a recap."
      />

      {progress.status === "error" && (
        <div role="alert" className="mb-6 flex items-center justify-between gap-3 rounded-lg border border-warning/45 px-4 py-2 text-small text-warning">
          <span>Progress unavailable: {errorMessage(progress.error)}</span>
          <Button variant="secondary" size="sm" onClick={progress.reload}>
            Retry
          </Button>
        </div>
      )}

      {resume && (
        <Card className="mb-10 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-small text-ink-2">Continue</p>
            <p className="text-sub font-medium text-ink">{resume.title}</p>
            <p className="text-small text-ink-2">{resume.summary}</p>
          </div>
          <ButtonLink href={lessonHref(resume.id)} variant="primary" icon="chevron-right">
            Resume lesson
          </ButtonLink>
        </Card>
      )}

      <div className="space-y-12">
        {TRACKS.map((track) => (
          <section key={track.id} aria-labelledby={`track-${track.id}`}>
            <h2 id={`track-${track.id}`} className="text-section font-medium text-ink">
              {track.title}
            </h2>
            <p className="mb-4 mt-1 max-w-[720px] text-small text-ink-2">{track.summary}</p>
            <div className="divide-y divide-line rounded-lg border border-line bg-card">
              {track.modules.map((mid) => {
                const meta = MODULES.find((m) => m.id === mid);
                if (!meta) return null;
                return (
                  <div key={mid} className="px-5 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                      <div className="min-w-0">
                        <Link
                          href={`/learn/${mid}`}
                          className="text-body font-medium text-ink transition-colors duration-150 ease-out hover:text-accent-ink"
                        >
                          {meta.title}
                        </Link>
                        <p className="text-small text-ink-2">{meta.summary}</p>
                      </div>
                      <ButtonLink href={`/learn/${mid}/quiz`} variant="ghost" size="sm">
                        Module quiz
                      </ButtonLink>
                    </div>
                    <ul className="mt-2">
                      {lessonsOfModule(mid).map((l) => (
                        <li key={l.id}>
                          <Link
                            href={lessonHref(l.id)}
                            className="group flex h-9 items-center gap-2 rounded-md px-2 -mx-2 text-body text-ink transition-colors duration-150 ease-out hover:bg-raised"
                          >
                            <span className="flex w-4 shrink-0 items-center justify-center">
                              {loading ? (
                                <Skeleton className="h-2 w-2" />
                              ) : (
                                <StatusDot status={statusOf.get(l.id) ?? "not-started"} />
                              )}
                            </span>
                            <span className="min-w-0 flex-1 truncate">{l.title}</span>
                            <span className="font-mono text-meta tabular-nums text-ink-3">{l.minutes} min</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </ReadingPage>
  );
}
