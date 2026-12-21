"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { usePathname } from "next/navigation";
import type { Lesson } from "@/content/types";
import type { TutorContext } from "@/lib/api/types";
import { getLiveCircuitJson, useLiveCircuit } from "@/lib/circuit-tracker";
import { cn } from "@/lib/ui/cn";
import { KetFigure } from "@/components/ket/ket-figure";
import { registerInlineHost } from "@/lib/ket/store";
import { useKet } from "@/lib/ket/hooks";
import { CheckQuiz } from "@/components/learn/check-quiz";
import { TutorThread, useTutorChat } from "@/components/tutor/tutor-thread";
import { Button, ButtonLink } from "@/components/ui/button";

type Tab = "ask" | "practice";

export interface AskRequest {
  text: string;
  nonce: number;
}

function promptsFor(lesson: Lesson): string[] {
  return [
    `Explain "${lesson.title}" in simpler words`,
    "Give me an everyday analogy for the main idea here",
    "Ask me one question to check I understood this lesson",
    "What should I be sure of before moving to the next lesson?",
  ];
}

/**
 * The right rail of a lesson: a tutor that knows the lesson, and the lesson's
 * practice questions, side by side with the reading column.
 */
export function LessonCompanion({
  lesson,
  ask,
  onAllCorrect,
}: {
  lesson: Lesson;
  ask: AskRequest | null;
  onAllCorrect: () => void;
}) {
  const [tab, setTab] = useState<Tab>("ask");
  const [input, setInput] = useState("");
  const pathname = usePathname() ?? "/";
  const live = useLiveCircuit();
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const buildContext = useCallback((): TutorContext => {
    const ctx: TutorContext = {
      page: { pathname, kind: "lesson" },
      lesson: { id: lesson.id, title: lesson.title, moduleId: lesson.moduleId },
    };
    const raw = live.circuitJson ?? getLiveCircuitJson();
    if (raw) {
      ctx.circuitJson = raw;
      ctx.circuit = live.circuit ?? raw;
      if (live.summary) ctx.circuitSummary = live.summary;
    }
    return ctx;
  }, [pathname, lesson.id, lesson.title, lesson.moduleId, live.circuitJson, live.circuit, live.summary]);

  const chat = useTutorChat(buildContext, { storageKey: `lqs.lesson.chat.${lesson.id}` });

  // Ket's inline voice: host chat/explain requests here when the rail is visible.
  const hostId = useId();
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    let off: (() => void) | null = null;
    const sync = () => {
      if (mq.matches && !off) off = registerInlineHost(hostId);
      else if (!mq.matches && off) {
        off();
        off = null;
      }
    };
    sync();
    mq.addEventListener("change", sync);
    return () => {
      mq.removeEventListener("change", sync);
      off?.();
    };
  }, [hostId]);

  const ket = useKet();
  const seenNonce = useRef<number | null>(ket.request?.nonce ?? null);
  useEffect(() => {
    const r = ket.request;
    if (!r || r.target !== "inline" || ket.inlineHost !== hostId || seenNonce.current === r.nonce) return;
    seenNonce.current = r.nonce;
    setTab("ask");
    if (r.prompt) chat.send(r.prompt);
    else inputRef.current?.focus();
  }, [ket.request, ket.inlineHost, hostId, chat]);

  // "Ask about this" from a text selection in the reading column.
  const handled = useRef<number | null>(null);
  useEffect(() => {
    if (!ask || handled.current === ask.nonce) return;
    handled.current = ask.nonce;
    setTab("ask");
    chat.send(ask.text);
  }, [ask, chat]);

  const submit = () => {
    const t = input.trim();
    if (!t || chat.loading) return;
    chat.send(t);
    setInput("");
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <section aria-label="Study companion" className="flex h-full min-h-0 flex-col rounded-lg border border-line bg-card">
      <div role="tablist" aria-label="Study companion" className="flex h-11 shrink-0 items-end gap-4 border-b border-line px-4">
        <span className="mb-1.5 self-center">
          <KetFigure mood={chat.loading ? "thinking" : "idle"} size={24} />
        </span>
        {(
          [
            ["ask", "Ask Ket"],
            ["practice", `Practice · ${lesson.check.length}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "-mb-px h-11 border-b-2 text-small transition-colors duration-150 ease-out",
              tab === id ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
        {tab === "ask" && chat.messages.length > 0 && (
          <button
            type="button"
            onClick={chat.clear}
            className="mb-3 ml-auto text-meta text-ink-3 transition-colors duration-150 hover:text-ink"
          >
            Clear
          </button>
        )}
      </div>

      {tab === "ask" ? (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {chat.messages.length === 0 && (
              <div className="px-4 pt-4">
                <KetFigure mood="happy" size={56} label="Ket" />
              </div>
            )}
            <TutorThread
              chat={chat}
              hasCircuit={false}
              prompts={promptsFor(lesson)}
              intro="I am Ket. I have read this lesson with you. Ask me anything, or select text in the lesson and ask about just that"
            />
          </div>
          <form
            className="shrink-0 border-t border-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              rows={2}
              placeholder={`Ask about ${lesson.title}`}
              aria-label="Ask Ket about this lesson"
              className="w-full resize-none rounded-md border border-line bg-sunken px-3 py-2 text-small text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-meta text-ink-3">Enter to send, Shift+Enter for a new line</span>
              {chat.loading ? (
                <Button type="button" size="sm" variant="secondary" onClick={chat.stop}>
                  Stop
                </Button>
              ) : (
                <Button type="submit" size="sm" disabled={!input.trim()}>
                  Send
                </Button>
              )}
            </div>
          </form>
        </>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {lesson.check.length > 0 ? (
            <CheckQuiz questions={lesson.check} onAllCorrect={onAllCorrect} lessonId={lesson.id} />
          ) : (
            <p className="text-small text-ink-2">This lesson has no practice questions</p>
          )}
          <div className="mt-6 border-t border-line pt-4">
            <p className="text-small text-ink-2">Ready for more? The module quiz is graded and saved to your progress</p>
            <ButtonLink href={`/learn/${lesson.moduleId}/quiz`} variant="secondary" size="sm" className="mt-3">
              Take the module quiz
            </ButtonLink>
          </div>
        </div>
      )}
    </section>
  );
}
