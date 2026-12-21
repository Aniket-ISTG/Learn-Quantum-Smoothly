"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { lessonHref, lessonsOfModule, moduleById } from "@/content/curriculum";
import { getLesson, nextLesson, prevLesson } from "@/content/index";
import type { Lesson, LessonId } from "@/content/types";
import { api } from "@/lib/api";
import { emitKetEvent } from "@/lib/ket/events";
import { useResource } from "@/lib/api/use-resource";
import { clearTutorContext, openTutor, publishTutorContext } from "@/lib/ai/tutor-context";
import { cn } from "@/lib/ui/cn";
import { CheckQuiz } from "@/components/learn/check-quiz";
import { blockAnchor, LessonBlocks } from "@/components/learn/lesson-blocks";
import { LessonCompanion } from "@/components/learn/lesson-companion";
import type { AskRequest } from "@/components/learn/lesson-companion";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Markdown } from "@/components/ui/markdown";
import { Select } from "@/components/ui/field";
import { StatusDot } from "@/components/viz/meter";

interface OutlineItem {
  id: string;
  title: string;
}

function outlineOf(lesson: Lesson): OutlineItem[] {
  const items: OutlineItem[] = [{ id: "objectives", title: "Objectives" }];
  lesson.blocks.forEach((b, i) => {
    if (b.kind === "callout" || b.kind === "circuit" || b.kind === "code") items.push({ id: blockAnchor(i), title: b.title });
  });
  if (lesson.check.length > 0) items.push({ id: "check", title: "Check your understanding" });
  items.push({ id: "recap", title: "Recap" });
  return items;
}

/** The outline entry whose section is nearest the top of the viewport. */
function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join("|");
  useEffect(() => {
    const els = key
      .split("|")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (els.length === 0) return;
    const onScroll = () => {
      // Sections hidden at this width (display: none) have no boxes and are skipped.
      const shown = els.filter((el) => el.getClientRects().length > 0);
      if (shown.length === 0) return;
      let current = shown[0].id;
      for (const el of shown) if (el.getBoundingClientRect().top <= 120) current = el.id;
      setActive(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", onScroll, { capture: true });
  }, [key]);
  return active;
}

/** A floating "Ask the tutor" button over a text selection inside the article. */
function useSelectionAsk(articleRef: React.RefObject<HTMLElement | null>) {
  const [sel, setSel] = useState<{ text: string; left: number; top: number } | null>(null);
  useEffect(() => {
    const onUp = () => {
      window.setTimeout(() => {
        const s = window.getSelection();
        const text = s?.toString().trim() ?? "";
        const article = articleRef.current;
        if (!s || s.rangeCount === 0 || text.length < 3 || text.length > 600 || !article || !article.contains(s.anchorNode)) {
          setSel(null);
          return;
        }
        const r = s.getRangeAt(0).getBoundingClientRect();
        setSel({ text, left: Math.max(8, r.left + r.width / 2 - 64), top: Math.max(56, r.top - 44) });
      }, 0);
    };
    const hide = () => setSel(null);
    document.addEventListener("mouseup", onUp);
    document.addEventListener("keyup", onUp);
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    return () => {
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("keyup", onUp);
      window.removeEventListener("scroll", hide, { capture: true });
    };
  }, [articleRef]);
  return [sel, () => setSel(null)] as const;
}

export function LessonView({ lessonId }: { lessonId: LessonId }) {
  const lesson = getLesson(lessonId.split("/")[0], lessonId.slice(lessonId.indexOf("/") + 1));
  const router = useRouter();
  const progress = useResource("progress", () => api.progress.list());
  const [completed, setCompleted] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const visibleMs = useRef(0);
  const visibleSince = useRef<number | null>(null);
  const reported = useRef(0);
  const articleRef = useRef<HTMLElement | null>(null);
  const [ask, setAsk] = useState<AskRequest | null>(null);
  const [selection, clearSelection] = useSelectionAsk(articleRef);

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
        emitKetEvent({ type: "lesson-finished", lessonId, title: lesson?.title ?? lessonId });
        emitKetEvent({ type: "activity", kind: "lesson" });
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
    <div className="mx-auto flex w-full max-w-[1680px] justify-center gap-8 px-6 py-8 2xl:gap-12">
      <aside className="hidden w-[240px] shrink-0 lg:block" aria-label="Lessons in this module">
        <div className="sticky top-4 max-h-[calc(100dvh-5rem)] space-y-8 overflow-y-auto pb-4">
        <nav className="space-y-0.5">
          <Link href={`/learn/${lesson.moduleId}`} className="mb-2 block text-small text-ink-2 transition-colors hover:text-ink">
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
                  "flex h-9 items-center gap-2 rounded-lg px-2 text-body transition-colors",
                  l.id === lessonId ? "bg-accent-soft text-ink" : "text-ink-2 hover:bg-raised hover:text-ink",
                )}
              >
                <span className="flex w-4 shrink-0 justify-center">
                  <StatusDot status={st} />
                </span>
                <span className="truncate">{l.title}</span>
              </Link>
            );
          })}
        </nav>
        <LessonOutline lesson={lesson} />
        </div>
      </aside>

      <article ref={articleRef} className="min-w-0 max-w-[720px] flex-1">
        <div className="mb-4 lg:hidden">
          <Select
            aria-label="Jump to lesson"
            value={lessonId}
            onChange={(e) => {
              router.push(lessonHref(e.target.value));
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
          <p className="text-small text-ink-2">{meta?.title}</p>
          <h1 className="mt-1 font-serif text-title font-medium text-ink">{lesson.title}</h1>
          <div className="mt-2 flex items-center gap-2">
            <Badge>{lesson.minutes} min</Badge>
            <Button
              variant="ghost"
              size="sm"
              icon="message"
              className="ml-auto xl:hidden"
              onClick={() => openTutor({ mode: "chat" })}
            >
              Ask the tutor
            </Button>
            {isDone && <Badge tone="success">Completed</Badge>}
            {unsaved && (
              <span className="inline-flex items-center gap-2 text-small text-warning">
                Not saved
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const total = elapsedS();
                    const delta = Math.max(0, total - reported.current);
                    api.progress
                      .lesson({ lessonId, status: isDone ? "completed" : "started", timeSpentS: isDone ? delta : undefined })
                      .then(() => {
                        if (isDone) reported.current = total;
                        setUnsaved(false);
                      })
                      .catch(() => setUnsaved(true));
                  }}
                >
                  Retry
                </Button>
              </span>
            )}
          </div>
        </header>

        <section id="objectives" aria-labelledby="obj-h" className="mb-8 scroll-mt-20 rounded-lg border border-line bg-card p-4">
          <h2 id="obj-h" className="text-small text-ink-2">
            Objectives
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-body text-ink">
            {lesson.objectives.map((o) => (
              <li key={o}>
                <Markdown inline>{o}</Markdown>
              </li>
            ))}
          </ul>
        </section>

        <LessonBlocks blocks={lesson.blocks} lessonId={lessonId} />

        {lesson.check.length > 0 && (
          <section id="check" aria-labelledby="check-h" className="mt-10 scroll-mt-20 xl:hidden">
            <h2 id="check-h" className="mb-4 text-section font-medium text-ink">
              Check your understanding
            </h2>
            <CheckQuiz questions={lesson.check} onAllCorrect={complete} lessonId={lessonId} />
          </section>
        )}

        <section id="recap" aria-labelledby="recap-h" className="mt-10 scroll-mt-20">
          <h2 id="recap-h" className="mb-2 text-section font-medium text-ink">
            Recap
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-body text-ink">
            {lesson.recap.map((r) => (
              <li key={r}>
                <Markdown inline>{r}</Markdown>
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

      <aside className="hidden w-[380px] shrink-0 xl:block 2xl:w-[420px]" aria-label="Study companion">
        <div className="sticky top-4 h-[calc(100dvh-5rem)]">
          <LessonCompanion lesson={lesson} ask={ask} onAllCorrect={complete} />
        </div>
      </aside>

      {selection && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const text = `In the lesson "${lesson.title}", explain this part: "${selection.text}"`;
            if (window.matchMedia("(min-width: 1280px)").matches) setAsk({ text, nonce: Date.now() });
            else openTutor({ mode: "chat", prompt: text });
            clearSelection();
            window.getSelection()?.removeAllRanges();
          }}
          className="fixed z-40 inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-small text-card shadow-float transition-opacity duration-150"
          style={{ left: selection.left, top: selection.top }}
        >
          Ask the tutor
        </button>
      )}
    </div>
  );
}

function LessonOutline({ lesson }: { lesson: Lesson }) {
  const items = outlineOf(lesson);
  const active = useActiveSection(items.map((i) => i.id));
  return (
    <nav aria-label="On this page">
      <p className="mb-2 text-small text-ink-2">On this page</p>
      <ul className="space-y-0.5 border-l border-line">
        {items.map((it) => (
          <li key={it.id}>
            <a
              href={`#${it.id}`}
              aria-current={active === it.id ? "location" : undefined}
              className={cn(
                "-ml-px block border-l-2 py-1 pl-3 text-small transition-colors duration-150",
                active === it.id ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink",
                it.id === "check" ? "xl:hidden" : "",
              )}
            >
              {it.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
