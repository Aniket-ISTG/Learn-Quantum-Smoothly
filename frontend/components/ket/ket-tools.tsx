"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import type { Framework, QuirkCircuit, TutorContext } from "@/lib/api/types";
import { useTutorContext } from "@/lib/ai/tutor-context";
import { useLiveCircuit } from "@/lib/circuit-tracker";
import { useCompanion } from "@/lib/ket/use-companion";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { GenerateCode } from "@/components/code/generate-code";
import { PlanForm } from "@/components/plan/plan-form";
import { PlanToday } from "@/components/plan/plan-today";
import { TutorResults, type TutorResult } from "@/components/tutor/tutor-results";

export type ResultMode = "debug" | "optimize" | "recommend";
export type ToolId = ResultMode | "explain" | "generate" | "plan";

/** f05-A2: a failed QASM run has no Python traceback, so Debug does not call the backend. */
export const QASM_DEBUG_MESSAGE = "Debug reads Python runs; use Explain for QASM";
export const NO_CIRCUIT_MESSAGE = "Add at least one gate to a circuit on this page first.";

export type ResultState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string; offerExplain?: boolean }
  | { status: "success"; result: TutorResult };

const IDLE: Record<ResultMode, ResultState> = {
  debug: { status: "idle" },
  optimize: { status: "idle" },
  recommend: { status: "idle" },
};

export interface KetResults {
  results: Record<ResultMode, ResultState>;
  run(mode: ResultMode, note?: string): void;
  stop(mode: ResultMode): void;
}

export function useKetResults(buildContext: () => TutorContext, signedOut: boolean): KetResults {
  const live = useLiveCircuit();
  const page = useTutorContext();
  const [results, setResults] = useState<Record<ResultMode, ResultState>>(IDLE);
  const abortRef = useRef<Partial<Record<ResultMode, AbortController>>>({});
  const latest = useRef({ buildContext, signedOut, hasCircuit: live.hasCircuit, page });
  useEffect(() => {
    latest.current = { buildContext, signedOut, hasCircuit: live.hasCircuit, page };
  });

  const run = useCallback((m: ResultMode, note?: string) => {
    const { buildContext: build, signedOut: out, hasCircuit, page: pg } = latest.current;
    abortRef.current[m]?.abort();
    if ((m === "debug" || m === "recommend") && out) return;
    const ctrl = new AbortController();
    abortRef.current[m] = ctrl;
    const set = (s: ResultState) => {
      if (abortRef.current[m] === ctrl) setResults((r) => ({ ...r, [m]: s }));
    };

    const code = pg.code;
    const failedRun = code?.lastRun && !code.lastRun.ok ? code.lastRun : null;
    if (m === "debug" && code?.framework === "qasm" && failedRun) {
      set({ status: "error", message: QASM_DEBUG_MESSAGE, offerExplain: true });
      return;
    }
    const needsCircuit = m === "optimize" || (m === "debug" && !failedRun);
    if (needsCircuit && !hasCircuit) {
      set({ status: "error", message: NO_CIRCUIT_MESSAGE });
      return;
    }

    const ctx = build();
    const circuitBody = { circuit: ctx.circuit ?? ctx.circuitJson ?? null, context: ctx, ...(note ? { note } : {}) };
    set({ status: "loading" });
    void (async () => {
      try {
        let result: TutorResult;
        if (m === "optimize") {
          result = { kind: "optimize", data: await api.ai.optimizeCircuit(circuitBody) };
        } else if (m === "recommend") {
          result = {
            kind: "recommend",
            data: await api.ai.recommendations({ currentPath: ctx.page.pathname, ...(note ? { note } : {}) }),
          };
        } else if (code && failedRun) {
          result = {
            kind: "debug",
            data: await api.ai.debug({
              code: code.source,
              framework: code.framework as Framework,
              run: {
                stderr: failedRun.stderr,
                stdout: failedRun.stdout,
                exitCode: failedRun.exitCode,
                timedOut: failedRun.timedOut,
                error: failedRun.error,
              },
              ...(note ? { note } : {}),
            }),
          };
        } else {
          result = { kind: "analyze", data: await api.ai.analyzeCircuit(circuitBody) };
        }
        set({ status: "success", result });
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return;
        set({ status: "error", message: errorMessage(e) });
      }
    })();
  }, []);

  const stop = useCallback((m: ResultMode) => {
    abortRef.current[m]?.abort();
    delete abortRef.current[m];
    setResults((r) => ({ ...r, [m]: { status: "idle" } }));
  }, []);

  useEffect(() => {
    const ctrls = abortRef.current;
    return () => Object.values(ctrls).forEach((c) => c.abort());
  }, []);

  return { results, run, stop };
}

const RESULT_TITLE: Record<ToolId, string> = {
  explain: "Explain circuit",
  debug: "Debug last run",
  optimize: "Optimize circuit",
  recommend: "Recommend next",
  generate: "Generate code",
  plan: "Study plan",
};

interface Row {
  id: ToolId;
  icon: IconName;
  hint: string;
  needsCircuit?: boolean;
}

const ROWS: Row[] = [
  { id: "explain", icon: "circuit", hint: "Go through each gate and the state it prepares", needsCircuit: true },
  { id: "debug", icon: "bolt", hint: "Read the error from your last code run" },
  { id: "optimize", icon: "flask", hint: "Find gates that cancel or merge", needsCircuit: true },
  { id: "recommend", icon: "book", hint: "What to study next, from your progress" },
  { id: "generate", icon: "code", hint: "Qiskit, PennyLane or Cirq from a task or your circuit" },
  { id: "plan", icon: "calendar", hint: "Seven days of lessons, quizzes and practice" },
];

function SignInBlock({ pathname, what }: { pathname: string; what: string }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-line p-4">
      <p className="text-small text-ink">{`Sign in to ${what}`}</p>
      <Link
        href={`/login?next=${encodeURIComponent(pathname)}`}
        className="text-small text-accent-ink underline underline-offset-2"
      >
        Go to sign in
      </Link>
    </div>
  );
}

function Working({ label, onStop }: { label: string; onStop(): void }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="flex flex-col gap-3">
      <LoadingBlock label={label} lines={4} />
      <div className="flex items-center gap-3">
        <Button variant="secondary" size="sm" icon="stop" onClick={onStop}>
          Stop
        </Button>
        <span aria-hidden="true" className="font-mono text-small tabular-nums text-ink-2">
          {`Working, ${seconds} s`}
        </span>
      </div>
    </div>
  );
}

function ResultView({
  mode,
  state,
  signedOut,
  pathname,
  framework,
  onRun,
  onStop,
  onExplain,
}: {
  mode: ResultMode;
  state: ResultState;
  signedOut: boolean;
  pathname: string;
  framework?: string;
  onRun(note?: string): void;
  onStop(): void;
  onExplain(): void;
}) {
  const [note, setNote] = useState("");
  const noteId = `ket-note-${mode}`;
  if ((mode === "debug" || mode === "recommend") && signedOut) {
    return <SignInBlock pathname={pathname} what="use this" />;
  }
  if (state.status === "loading") {
    return <Working label={`Ket is working on ${RESULT_TITLE[mode].toLowerCase()}`} onStop={onStop} />;
  }
  if (state.status === "error") {
    return (
      <ErrorState
        title={state.offerExplain ? "Debug cannot read this run" : "Something went wrong"}
        message={state.message}
        onRetry={state.offerExplain ? undefined : () => onRun(note.trim() || undefined)}
        action={
          state.offerExplain ? (
            <Button variant="secondary" size="sm" onClick={onExplain}>
              Explain instead
            </Button>
          ) : undefined
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {state.status === "success" && <TutorResults result={state.result} framework={framework} />}
      <Field label="Note for Ket (optional)" htmlFor={noteId}>
        <Textarea
          id={noteId}
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What should I look at first"
        />
      </Field>
      <div>
        <Button
          variant={state.status === "success" ? "ghost" : "secondary"}
          size="sm"
          icon={state.status === "success" ? "refresh" : "play"}
          onClick={() => onRun(note.trim() || undefined)}
        >
          {state.status === "success" ? "Run again" : `Run ${mode}`}
        </Button>
      </div>
    </div>
  );
}

export function KetTools({
  tool,
  onTool,
  results,
  signedOut,
  pathname,
  onExplain,
  onUseCode,
}: {
  tool: ToolId | null;
  onTool(id: ToolId | null): void;
  results: KetResults;
  signedOut: boolean;
  pathname: string;
  /** Sends the explain prompt to the chat and switches to it. */
  onExplain(): void;
  onUseCode(code: string, framework: Framework): void;
}) {
  const live = useLiveCircuit();
  const page = useTutorContext();
  const companion = useCompanion();

  if (tool === null || tool === "explain") {
    return (
      <ul className="flex flex-col p-2">
        {ROWS.map((row) => {
          const blocked = row.needsCircuit === true && !live.hasCircuit;
          return (
            <li key={row.id}>
              <button
                type="button"
                disabled={blocked}
                onClick={() => (row.id === "explain" ? onExplain() : onTool(row.id))}
                className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150 hover:bg-raised disabled:pointer-events-none disabled:opacity-60"
              >
                <Icon name={row.icon} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body text-ink">{RESULT_TITLE[row.id]}</span>
                  <span className="text-small text-ink-2">
                    {blocked ? "Add a gate to a circuit on this page first" : row.hint}
                  </span>
                </span>
                <Icon name="chevron-right" />
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  const back = (
    <div className="flex items-center justify-between gap-2">
      <Button variant="ghost" size="sm" icon="chevron-left" onClick={() => onTool(null)}>
        Tools
      </Button>
      <h3 className="text-small font-medium text-ink-2">{RESULT_TITLE[tool]}</h3>
    </div>
  );

  if (tool === "generate") {
    const fw: Framework = page.code && page.code.framework !== "qasm" ? page.code.framework : "qiskit";
    const circuit = live.hasCircuit && live.circuit ? (live.circuit as QuirkCircuit) : null;
    return (
      <div className="flex flex-col gap-4 p-4">
        {back}
        {signedOut ? (
          <SignInBlock pathname={pathname} what="generate code" />
        ) : (
          <GenerateCode framework={fw} circuit={circuit} useLabel="Open in /code" onUse={onUseCode} compact />
        )}
      </div>
    );
  }

  if (tool === "plan") {
    const today = companion.data?.studyPlan?.today ?? [];
    return (
      <div className="flex flex-col gap-4 p-4">
        {back}
        {signedOut ? (
          <SignInBlock pathname={pathname} what="make a study plan" />
        ) : (
          <>
            <section aria-label="Today" className="flex flex-col gap-2">
              <h4 className="text-small font-medium text-ink-2">Today</h4>
              {companion.status === "loading" ? (
                <LoadingBlock label="Loading your plan" lines={3} />
              ) : today.length > 0 ? (
                <PlanToday items={today} compact />
              ) : (
                <p className="text-small text-ink-2">No plan yet. Tell me your goal and I will draft one.</p>
              )}
            </section>
            <section aria-label="New plan" className="flex flex-col gap-2 border-t border-line pt-4">
              <h4 className="text-small font-medium text-ink-2">New plan</h4>
              <PlanForm initialGoal={companion.data?.settings.goal ?? null} onCreated={() => companion.reload()} />
            </section>
            <Link href="/plan" className="text-small text-accent-ink underline underline-offset-2">
              Open the full plan
            </Link>
          </>
        )}
      </div>
    );
  }

  const debugFramework = page.code && page.code.framework !== "qasm" ? page.code.framework : undefined;
  return (
    <div className="flex flex-col gap-4 p-4">
      {back}
      <ResultView
        mode={tool}
        state={results.results[tool]}
        signedOut={signedOut}
        pathname={pathname}
        framework={debugFramework}
        onRun={(note) => results.run(tool, note)}
        onStop={() => results.stop(tool)}
        onExplain={onExplain}
      />
    </div>
  );
}
