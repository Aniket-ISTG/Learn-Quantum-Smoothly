"use client";

import type { ConceptId } from "@/lib/api/types";
import { ConceptChips } from "@/components/concepts/concept-chips";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { Markdown } from "@/components/ui/markdown";

export type Draft = string | string[];

interface FieldQuestion {
  id: string;
  type: "single" | "multi" | "numeric";
  prompt: string;
  choices: { id: string; text: string }[] | null;
  concepts?: ConceptId[];
}

export function isAnswered(q: Pick<FieldQuestion, "type">, v: Draft | undefined): boolean {
  if (q.type === "multi") return Array.isArray(v) && v.length > 0;
  if (q.type === "numeric") return typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v));
  return typeof v === "string" && v !== "";
}

export function toAnswer(q: Pick<FieldQuestion, "type">, v: Draft | undefined): string | string[] | number {
  if (q.type === "numeric") return Number(v);
  if (q.type === "multi") return Array.isArray(v) ? v : [];
  return typeof v === "string" ? v : "";
}

export function QuestionField({
  index,
  name,
  question: q,
  value,
  onChange,
  result,
  disabled,
}: {
  index: number;
  name: string;
  question: FieldQuestion;
  value: Draft | undefined;
  onChange(v: Draft): void;
  result?: { correct: boolean; explanation: string; concepts?: ConceptId[] } | null;
  disabled?: boolean;
}) {
  const chips = result?.concepts ?? q.concepts ?? [];
  return (
    <Card>
      <fieldset disabled={disabled} className="min-w-0">
        <legend className="mb-3 flex w-full items-start gap-3">
          <span className="font-mono text-small tabular-nums text-ink-3">{index + 1}.</span>
          <Markdown className="min-w-0 flex-1">{q.prompt}</Markdown>
        </legend>
        {q.type === "numeric" ? (
          <Input
            type="number"
            step="any"
            inputMode="decimal"
            aria-label={`Answer for question ${index + 1}`}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <div className="flex flex-col gap-2">
            {(q.choices ?? []).map((c) => {
              const multi = q.type === "multi";
              const checked = multi ? Array.isArray(value) && value.includes(c.id) : value === c.id;
              return (
                <label
                  key={c.id}
                  className="flex min-h-9 cursor-pointer items-center gap-3 rounded-md border border-line bg-card px-3 py-1.5 text-body text-ink transition-colors duration-150 ease-out hover:border-line-strong has-[:checked]:border-accent has-[:checked]:bg-accent-soft"
                >
                  <input
                    type={multi ? "checkbox" : "radio"}
                    name={name}
                    value={c.id}
                    checked={checked}
                    className="shrink-0 accent-[var(--color-accent)]"
                    onChange={() => {
                      if (!multi) return onChange(c.id);
                      const cur = Array.isArray(value) ? value : [];
                      onChange(cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id]);
                    }}
                  />
                  <Markdown className="min-w-0 flex-1">{c.text}</Markdown>
                </label>
              );
            })}
          </div>
        )}
      </fieldset>
      {chips.length > 0 && <ConceptChips ids={chips} className="mt-3" />}
      {result && (
        <div className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
          <p className={result.correct ? "text-small font-medium text-positive" : "text-small font-medium text-negative"}>
            {result.correct ? "Correct" : "Incorrect"}
          </p>
          {result.explanation && <Markdown>{result.explanation}</Markdown>}
        </div>
      )}
    </Card>
  );
}
