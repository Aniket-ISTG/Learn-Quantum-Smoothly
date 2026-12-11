"use client";

import { useReducer } from "react";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import type { CodeRunResult, DebugResponse, Framework } from "@/lib/api/types";
import { openTutor } from "@/lib/ai/tutor-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { ErrorState, LoadingBlock } from "@/components/ui/states";

type Entry = { state: "idle" | "loading" | "error" | "done"; data: DebugResponse | null; error: ApiError | null };
const IDLE: Entry = { state: "idle", data: null, error: null };

// Explanations are kept per run object, outside the component, so they survive
// the Debug tab unmounting and never leak onto a different run.
const entries = new WeakMap<CodeRunResult, Entry>();

export function DebugCard({ code, framework, run }: { code: string; framework: Framework; run: CodeRunResult }) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const { state, data, error } = entries.get(run) ?? IDLE;

  function setEntry(entry: Entry) {
    entries.set(run, entry);
    rerender();
  }

  async function explain() {
    setEntry({ state: "loading", data: null, error: null });
    try {
      const res = await api.ai.debug({
        code,
        framework,
        run: {
          stderr: run.stderr,
          stdout: run.stdout,
          exitCode: run.exitCode,
          timedOut: run.timedOut,
          error: run.error,
        },
      });
      setEntry({ state: "done", data: res, error: null });
    } catch (e) {
      setEntry({
        state: "error",
        data: null,
        error:
          e instanceof ApiError
            ? e
            : new ApiError({ kind: "network", message: "Could not reach the debug service.", code: "NETWORK" }),
      });
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {state === "idle" && (
        <div>
          <Button variant="primary" size="sm" icon="message" onClick={explain}>
            Explain this error
          </Button>
        </div>
      )}
      {state === "loading" && <LoadingBlock label="Explaining the error" lines={4} />}
      {state === "error" && error && (
        <ErrorState title="Could not explain this error" message={error.message} code={error.code} onRetry={explain} />
      )}
      {state === "done" && data && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-body font-medium text-ink">{data.summary}</p>
            <Badge>{data.source === "ai" ? "AI explanation" : "Rule-based"}</Badge>
            {data.line !== null && <Badge>line {data.line}</Badge>}
          </div>
          <section>
            <h3 className="text-small font-medium text-ink-2">Likely cause</h3>
            <p className="text-small text-ink">{data.likelyCause}</p>
          </section>
          {data.fixes.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-small font-medium text-ink-2">Fixes</h3>
              {data.fixes.map((f, i) => (
                <div key={i} className="flex flex-col gap-2">
                  <p className="text-small text-ink">{f.description}</p>
                  {f.code && <CodeBlock code={f.code} language="python" title="Suggested fix" />}
                </div>
              ))}
            </section>
          )}
          {data.concepts.length > 0 && (
            <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Related concepts">
              {data.concepts.map((c) => (
                <li key={c}>
                  <Badge>{c}</Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div>
        <Button variant="secondary" size="sm" onClick={() => openTutor({ mode: "debug" })}>
          Continue in tutor
        </Button>
      </div>
    </div>
  );
}
