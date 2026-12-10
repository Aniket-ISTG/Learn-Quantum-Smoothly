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
        eyebrow="Learn"
        title="Curriculum"
        description="12 modules, 31 lessons. Each lesson has a live circuit, a short check and a recap."
      />

      {progress.status === "error" && (
        <div role="alert" className="mb-6 flex items-center justify-between gap-3 rounded-md border border-warning/45 bg-warning/10 px-4 py-2 text-small text-warning">
          <span>Progress unavailable: {errorMessage(progress.error)}</span>
          <Button variant="secondary" size="sm" onClick={progress.reload}>
            Retry
          </Button>
        </div>
      )}

      {resume && (
        <Card className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-label text-fg-faint">Continue</p>
            <p className="text-h4 font-semibold text-fg">{resume.title}</p>
            <p className="text-small text-fg-muted">{resume.summary}</p>
          </div>
          <ButtonLink href={lessonHref(resume.id)} variant="primary" icon="chevron-right">
            Resume lesson
          </ButtonLink>
        </Card>
      )}

      <div className="space-y-10">
        {TRACKS.map((track) => (
          <section key={track.id} aria-labelledby={`track-${track.id}`}>
            <h2 id={`track-${track.id}`} className="text-h3 font-semibold text-fg">
              {track.title}
            </h2>
            <p className="mb-4 text-small text-fg-muted">{track.summary}</p>
            <div className="space-y-3">
              {track.modules.map((mid) => {
                const meta = MODULES.find((m) => m.id === mid);
                if (!meta) return null;
                return (
                  <Card key={mid}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <Link href={`/learn/${mid}`} className="text-h4 font-semibold text-fg hover:text-accent">
                          {meta.title}
                        </Link>
                        <p className="text-small text-fg-muted">{meta.summary}</p>
                      </div>
                      <ButtonLink href={`/learn/${mid}/quiz`} variant="ghost" size="sm">
                        Module quiz
                      </ButtonLink>
                    </div>
                    <ul className="mt-3 space-y-1">
                      {lessonsOfModule(mid).map((l) => (
                        <li key={l.id} className="flex items-center gap-2 text-small">
                          {loading ? (
                            <Skeleton className="h-2 w-2" />
                          ) : (
                            <StatusDot status={statusOf.get(l.id) ?? "not-started"} />
                          )}
                          <Link href={lessonHref(l.id)} className="text-fg hover:text-accent">
                            {l.title}
                          </Link>
                          <span className="font-mono text-caption text-fg-faint">{l.minutes} min</span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </ReadingPage>
  );
}
