"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import type { Recommendations } from "@/lib/api/types";
import { lessonHref, moduleById } from "@/content/curriculum";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { ErrorState, LoadingBlock } from "@/components/ui/states";

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string; code: string }
  | { status: "success"; data: Recommendations };

const PRIORITY_TONE = { high: "danger", medium: "warning", low: "neutral" } as const;

export function RecommendationsCard() {
  const [note, setNote] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });

  async function run() {
    setState({ status: "loading" });
    try {
      const trimmed = note.trim();
      const data = await api.ai.recommendations({
        ...(trimmed ? { note: trimmed } : {}),
        currentPath: "/dashboard",
      });
      setState({ status: "success", data });
    } catch (e) {
      setState({
        status: "error",
        message: errorMessage(e),
        code: e instanceof Error && "code" in e ? String((e as { code: unknown }).code) : "",
      });
    }
  }

  const loading = state.status === "loading";

  return (
    <Panel title="Recommended next steps" bodyClassName="p-4">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            aria-label="Optional note for recommendations"
            placeholder="Optional: what are you aiming for?"
            value={note}
            maxLength={1000}
            disabled={loading}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button icon="sparkles" loading={loading} onClick={run}>
            {state.status === "success" ? "Refresh" : "Suggest my next steps"}
          </Button>
        </div>

        {state.status === "loading" && <LoadingBlock label="Working out your next steps" lines={3} />}

        {state.status === "error" && (
          <ErrorState
            message={state.message}
            code={state.code || undefined}
            onRetry={run}
          />
        )}

        {state.status === "success" && (
          <div className="flex flex-col gap-3" aria-live="polite">
            <div className="flex items-start justify-between gap-2">
              <p className="text-small text-fg">{state.data.summary}</p>
              <Badge tone={state.data.source === "ai" ? "accent" : "neutral"}>
                {state.data.source === "ai" ? "AI" : "Rules"}
              </Badge>
            </div>
            {state.data.recommendations.length === 0 ? (
              <p className="text-small text-fg-muted">No recommendations right now.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {state.data.recommendations.map((r, i) => (
                  <li key={`${r.moduleId}-${r.lessonId ?? "m"}-${i}`} className="rounded-md border border-line p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-body font-medium text-fg">{r.title}</p>
                      <Badge tone={PRIORITY_TONE[r.priority]}>{r.priority}</Badge>
                    </div>
                    <p className="mt-1 text-small text-fg-muted">{r.reason}</p>
                    <Link
                      href={r.lessonId ? lessonHref(r.lessonId) : `/learn/${r.moduleId}`}
                      className="mt-2 inline-block text-small text-accent hover:underline"
                    >
                      {r.action || `Open ${moduleById(r.moduleId)?.title ?? r.moduleId}`}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-caption text-fg-faint">
              Based on {state.data.basedOn.lessonsCompleted} lessons completed, quiz average{" "}
              {state.data.basedOn.quizAverage === null
                ? "—"
                : `${Math.round(state.data.basedOn.quizAverage * 100)}%`}
              , {state.data.basedOn.challengesPassed} challenges passed
              {state.data.basedOn.weakModules.length > 0
                ? `, weak: ${state.data.basedOn.weakModules
                    .map((m) => moduleById(m)?.title ?? m)
                    .join(", ")}`
                : ""}
              .
            </p>
          </div>
        )}
      </div>
    </Panel>
  );
}
