"use client";

import { useEffect, useRef, useState } from "react";
import type { CheckQuestion } from "@/content/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Markdown } from "@/components/ui/markdown";

export function CheckQuiz({ questions, onAllCorrect }: { questions: CheckQuestion[]; onAllCorrect(): void }) {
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
        if (allAnswered) setChecked(true);
      }}
    >
      {questions.map((q, qi) => {
        const ok = picked[q.id] === q.answer;
        return (
          <fieldset key={q.id} className="space-y-2">
            <legend className="text-body text-fg mb-2">
              <span className="text-fg-muted mr-2">{qi + 1}.</span>
              <Markdown className="inline">{q.prompt}</Markdown>
            </legend>
            <div className="space-y-1.5">
              {q.choices.map((c) => (
                <label
                  key={c.id}
                  className="flex cursor-pointer items-start gap-2 rounded-md border border-line bg-bg-raised px-3 py-2 text-small has-[:checked]:border-accent"
                >
                  <input
                    type="radio"
                    name={q.id}
                    value={c.id}
                    checked={picked[q.id] === c.id}
                    disabled={checked}
                    onChange={() => setPicked((p) => ({ ...p, [q.id]: c.id }))}
                    className="mt-1 accent-[var(--color-accent)]"
                  />
                  <Markdown>{c.text}</Markdown>
                </label>
              ))}
            </div>
            {checked ? (
              <div className="space-y-1" role="status">
                <Badge tone={ok ? "success" : "danger"}>{ok ? "Correct" : "Incorrect"}</Badge>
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
