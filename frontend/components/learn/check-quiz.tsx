"use client";

import { useEffect, useRef, useState } from "react";
import type { CheckQuestion } from "@/content/types";
import { emitKetEvent } from "@/lib/ket/events";
import { Button } from "@/components/ui/button";
import { Markdown } from "@/components/ui/markdown";

export function CheckQuiz({
  questions,
  onAllCorrect,
  lessonId,
}: {
  questions: CheckQuestion[];
  onAllCorrect(): void;
  lessonId?: string;
}) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const fired = useRef(false);
  const cb = useRef(onAllCorrect);
  useEffect(() => {
    cb.current = onAllCorrect;
  });

  const allAnswered = questions.every((q) => picked[q.id]);
  const allCorrect = questions.length > 0 && questions.every((q) => picked[q.id] === q.answer);

  useEffect(() => {
    if (checked && allCorrect && !fired.current) {
      fired.current = true;
      cb.current();
    }
  }, [checked, allCorrect]);

  const retry = () => {
    setPicked({});
    setChecked(false);
  };

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!allAnswered) return;
        setChecked(true);
        if (lessonId) {
          for (const q of questions) {
            if (picked[q.id] !== q.answer) emitKetEvent({ type: "check-wrong", questionKey: `${lessonId}/${q.id}` });
          }
        }
      }}
    >
      {questions.map((q, qi) => {
        const ok = picked[q.id] === q.answer;
        return (
          <fieldset key={q.id} className="space-y-2">
            <legend className="mb-2 text-lesson text-ink">
              <span className="mr-2 font-mono tabular-nums text-ink-3">{qi + 1}.</span>
              <Markdown inline size="lesson">
                {q.prompt}
              </Markdown>
            </legend>
            <div className="space-y-2">
              {q.choices.map((c) => (
                <label
                  key={c.id}
                  className="flex min-h-9 cursor-pointer items-center gap-3 rounded-md border border-line bg-card px-3 py-1.5 text-body text-ink transition-colors duration-150 ease-out hover:border-line-strong has-[:checked]:border-accent has-[:checked]:bg-accent-soft"
                >
                  <input
                    type="radio"
                    name={q.id}
                    value={c.id}
                    checked={picked[q.id] === c.id}
                    disabled={checked}
                    onChange={() => setPicked((p) => ({ ...p, [q.id]: c.id }))}
                    className="shrink-0 accent-[var(--color-accent)]"
                  />
                  <Markdown className="min-w-0 flex-1">{c.text}</Markdown>
                </label>
              ))}
            </div>
            {checked ? (
              <div className="space-y-1" role="status">
                <p className={ok ? "text-small font-medium text-positive" : "text-small font-medium text-negative"}>
                  {ok ? "Correct" : "Incorrect"}
                </p>
                <Markdown>{q.explanation}</Markdown>
              </div>
            ) : null}
          </fieldset>
        );
      })}
      <div className="flex items-center gap-2">
        {checked ? (
          <Button type="button" variant="secondary" icon="refresh" onClick={retry}>
            Try again
          </Button>
        ) : (
          <Button type="submit" disabled={!allAnswered}>
            Check
          </Button>
        )}
      </div>
    </form>
  );
}
