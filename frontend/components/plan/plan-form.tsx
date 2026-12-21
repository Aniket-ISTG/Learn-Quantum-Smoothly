"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/field";
import { api } from "@/lib/api";
import { ApiError, errorMessage } from "@/lib/api/client";
import type { StudyPlan } from "@/lib/api/types";

const GOAL_MAX = 500;
const MINUTES = [10, 15, 20, 30, 45, 60, 90, 120];

export function PlanForm({
  initialGoal,
  onCreated,
}: {
  initialGoal?: string | null;
  onCreated(plan: StudyPlan): void;
}) {
  const [goal, setGoal] = useState(initialGoal ?? "");
  const [minutes, setMinutes] = useState(20);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [busy]);

  async function generate() {
    setBusy(true);
    setElapsed(0);
    setError(null);
    try {
      const trimmed = goal.trim();
      const res = await api.studyPlan.generate({
        ...(trimmed ? { goal: trimmed } : {}),
        minutesPerDay: minutes,
      });
      onCreated(res.plan);
    } catch (e) {
      setError(
        e instanceof ApiError ? e : new ApiError({ kind: "network", message: "Something went wrong.", code: "NETWORK" }),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex max-w-xl flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void generate();
      }}
    >
      <Field label="Goal" htmlFor="plan-goal" hint="Optional. What do you want to be able to do by the end of the week?">
        <Textarea
          id="plan-goal"
          rows={3}
          maxLength={GOAL_MAX}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          disabled={busy}
        />
      </Field>
      <p className="-mt-2 text-right font-mono text-meta tabular-nums text-ink-3" aria-live="off">
        {goal.length} / {GOAL_MAX}
      </p>
      <Field label="Minutes per day" htmlFor="plan-minutes">
        <Select
          id="plan-minutes"
          value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))}
          disabled={busy}
          className="w-40"
        >
          {MINUTES.map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </Select>
      </Field>
      {error && (
        <p role="alert" className="text-small text-negative">
          {errorMessage(error)}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" loading={busy}>
          Generate plan
        </Button>
        {busy && (
          <span role="status" className="text-small text-ink-2">
            Working, <span className="font-mono tabular-nums">{elapsed}</span> s
          </span>
        )}
      </div>
    </form>
  );
}
