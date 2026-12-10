"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { lessonHref, lessonsOfModule, moduleById } from "@/content/curriculum";
import { getLesson, nextLesson, prevLesson } from "@/content/index";
import type { LessonId } from "@/content/types";
import { api } from "@/lib/api";
import { useResource } from "@/lib/api/use-resource";
import { clearTutorContext, publishTutorContext } from "@/lib/ai/tutor-context";
import { cn } from "@/lib/ui/cn";
import { CheckQuiz } from "@/components/learn/check-quiz";
import { LessonBlocks } from "@/components/learn/lesson-blocks";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Markdown } from "@/components/ui/markdown";
import { Select } from "@/components/ui/field";
import { StatusDot } from "@/components/viz/meter";

export function LessonView({ lessonId }: { lessonId: LessonId }) {
  const lesson = getLesson(lessonId.split("/")[0], lessonId.slice(lessonId.indexOf("/") + 1));
  const progress = useResource("progress", () => api.progress.list());
  const [completed, setCompleted] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const visibleMs = useRef(0);
  const visibleSince = useRef<number | null>(null);
  const reported = useRef(0);

  useEffect(() => {
    const now = () => performance.now();
    if (document.visibilityState === "visible") visibleSince.current = now();
    const onVis = () => {
      if (document.visibilityState === "visible") {
        visibleSince.current = now();
      } else if (visibleSince.current !== null) {
        visibleMs.current += now() - visibleSince.current;
        visibleSince.current = null;
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [lessonId]);

  const elapsedS = () => {
    const live = visibleSince.current !== null ? performance.now() - visibleSince.current : 0;
    return Math.min(86400, Math.max(0, Math.round((visibleMs.current + live) / 1000)));
  };

  // started once per visit
  useEffect(() => {
    api.progress.lesson({ lessonId, status: "started" }).catch(() => setUnsaved(true));
  }, [lessonId]);

  // tutor context
  const title = lesson?.title;
  const moduleId = lesson?.moduleId;
  useEffect(() => {
    if (title && moduleId) publishTutorContext({ lesson: { id: lessonId, title, moduleId } });
    return () => clearTutorContext(["lesson"]);
  }, [lessonId, title, moduleId]);

  const complete = useCallback(() => {
    const total = elapsedS();
    const delta = Math.max(0, total - reported.current);
    api.progress
      .lesson({ lessonId, status: "completed", timeSpentS: delta })
      .then(() => {
        reported.current = total;
        setUnsaved(false);
        progress.reload();
      })
      .catch(() => setUnsaved(true));
    setCompleted(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId]);

  if (!lesson) return null;

  const siblings = lessonsOfModule(lesson.moduleId);
  const statusOf = new Map((progress.data?.lessons ?? []).map((l) => [l.lessonId, l.status]));
  const isDone = completed || statusOf.get(lessonId) === "completed";
  const meta = moduleById(lesson.moduleId);
  const prev = prevLesson(lessonId);
  const next = nextLesson(lessonId);

  return (
    <div className="mx-auto flex w-full max-w-[1200px] gap-8 px-6 py-8">
      <aside className="hidden w-60 shrink-0 lg:block" aria-label="Lessons in this module">
        <nav className="sticky top-4 space-y-1">
          <Link href={`/learn/${lesson.moduleId}`} className="mb-2 block text-label text-fg-faint hover:text-fg">
            {meta?.title ?? lesson.moduleId}
          </Link>
          {siblings.map((l) => {
            const st = l.id === lessonId && isDone ? "completed" : (statusOf.get(l.id) ?? "not-started");
            return (
              <Link
                key={l.id}
                href={lessonHref(l.id)}
                aria-current={l.id === lessonId ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-sm px-2 py-1.5 text-small",
                  l.id === lessonId ? "bg-bg-raised text-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                <StatusDot status={st} />
                <span className="truncate">{l.title}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      <article className="min-w-0 max-w-[720px] flex-1">
        <div className="mb-4 lg:hidden">
          <Select
            aria-label="Jump to lesson"
            value={lessonId}
            onChange={(e) => {
              window.location.assign(lessonHref(e.target.value));
            }}
          >
            {siblings.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </Select>
        </div>

        <header className="mb-6">
          <p className="text-label text-fg-faint">{meta?.title}</p>
          <h1 className="text-h1 font-semibold text-fg">{lesson.title}</h1>
          <div className="mt-2 flex items-center gap-2">
            <Badge>{lesson.minutes} min</Badge>
            {isDone && <Badge tone="success">Completed</Badge>}
            {unsaved && (
              <span className="inline-flex items-center gap-2 text-caption text-warning">
                Not saved
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    api.progress
                      .lesson({ lessonId, status: isDone ? "completed" : "started", timeSpentS: isDone ? elapsedS() : undefined })
                      .then(() => setUnsaved(false))
                      .catch(() => setUnsaved(true));
                  }}
                >
                  Retry
                </Button>
              </span>
            )}
          </div>
        </header>

        <section aria-labelledby="obj-h" className="mb-8 rounded-md border border-line bg-bg-raised p-4">
          <h2 id="obj-h" className="text-label text-fg-faint">
            Objectives
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-body text-fg-muted">
            {lesson.objectives.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </section>

        <LessonBlocks blocks={lesson.blocks} lessonId={lessonId} />

        {lesson.check.length > 0 && (
          <section aria-labelledby="check-h" className="mt-10">
            <h2 id="check-h" className="mb-4 text-h3 font-semibold text-fg">
              Check your understanding
            </h2>
            <CheckQuiz questions={lesson.check} onAllCorrect={complete} />
          </section>
        )}

        <section aria-labelledby="recap-h" className="mt-10">
          <h2 id="recap-h" className="mb-2 text-h3 font-semibold text-fg">
            Recap
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-body text-fg-muted">
            {lesson.recap.map((r) => (
              <li key={r}>
                <Markdown className="inline">{r}</Markdown>
              </li>
            ))}
          </ul>
        </section>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
          {prev ? (
            <ButtonLink href={lessonHref(prev.id)} variant="ghost" icon="chevron-left">
              {prev.title}
            </ButtonLink>
          ) : (
            <span />
          )}
          {!isDone && (
            <Button variant="secondary" onClick={complete}>
              Mark complete
            </Button>
          )}
          {next ? (
            <ButtonLink href={lessonHref(next.id)} variant="primary" icon="chevron-right">
              {next.title}
            </ButtonLink>
          ) : (
            <ButtonLink href={`/learn/${lesson.moduleId}/quiz`} variant="primary">
              Module quiz
            </ButtonLink>
          )}
        </footer>
      </article>
    </div>
  );
}
