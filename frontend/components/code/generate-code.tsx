"use client";

import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/lib/api";
import { ApiError, errorMessage } from "@/lib/api/client";
import type { Framework, GenerateCodeRequest, GenerateCodeResponse, QuirkCircuit } from "@/lib/api/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { Field, Select, Textarea } from "@/components/ui/field";
import { ErrorState } from "@/components/ui/states";
import { cn } from "@/lib/ui/cn";

const MAX_TASK = 1000;
const FRAMEWORKS: { id: Framework; label: string }[] = [
  { id: "qiskit", label: "Qiskit" },
  { id: "pennylane", label: "PennyLane" },
  { id: "cirq", label: "Cirq" },
];

type SourceKind = "task" | "circuit";
type Phase = "idle" | "working" | "error" | "done";

function statusLine(r: GenerateCodeResponse): { tone: "success" | "warning" | "danger"; label: string; detail: string } {
  if (r.status === "verified") {
    return {
      tone: "success",
      label: "Verified",
      detail: r.source === "exporter" ? "exporter code ran" : "ran and matched the check",
    };
  }
  if (r.status === "unverified") {
    return { tone: "warning", label: "Unverified", detail: r.run ? "ran, no check" : "not run" };
  }
  return {
    tone: "danger",
    label: "Failed",
    detail: `after ${r.attempts} ${r.attempts === 1 ? "attempt" : "attempts"}`,
  };
}

function tail(text: string, max = 600) {
  return text.length > max ? `…${text.slice(-max)}` : text;
}

export function GenerateCode({
  framework,
  circuit,
  useLabel,
  onUse,
  compact = false,
}: {
  framework: Framework;
  circuit?: QuirkCircuit | null;
  useLabel: string;
  onUse(code: string, framework: Framework): void;
  compact?: boolean;
}) {
  const uid = useId();
  const [kind, setKind] = useState<SourceKind>("task");
  const [text, setText] = useState("");
  const [fw, setFw] = useState<Framework>(framework);
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsedS, setElapsedS] = useState(0);
  const [error, setError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<GenerateCodeResponse | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (phase !== "working") return;
    const t0 = Date.now();
    const id = setInterval(() => setElapsedS(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [phase]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const hasCircuit = !!circuit;
  const activeKind: SourceKind = kind === "circuit" && !hasCircuit ? "task" : kind;
  const trimmed = text.trim();
  const taskOk = trimmed.length >= 1 && text.length <= MAX_TASK;
  const canGenerate = phase !== "working" && (activeKind === "circuit" ? hasCircuit : taskOk);

  async function generate() {
    if (!canGenerate) return;
    const body: GenerateCodeRequest =
      activeKind === "circuit" && circuit
        ? { source: { kind: "circuit", framework: fw, circuit } }
        : { source: { kind: "task", framework: fw, text: trimmed } };
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPhase("working");
    setElapsedS(0);
    setError(null);
    setResult(null);
    try {
      const res = await api.ai.generateCode(body, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setResult(res);
      setPhase("done");
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(
        e instanceof ApiError
          ? e
          : new ApiError({ kind: "network", code: "NETWORK", message: e instanceof Error ? e.message : "Request failed" }),
      );
      setPhase("error");
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
    }
  }

  function stop() {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase("idle");
  }

  const status = result ? statusLine(result) : null;
  const toneClass = { success: "text-positive", warning: "text-warning", danger: "text-negative" } as const;
  const run = result?.run ?? null;

  return (
    <div className={cn("flex flex-col", compact ? "gap-3" : "gap-4")}>
      <fieldset className="flex flex-wrap gap-x-4 gap-y-1" disabled={phase === "working"}>
        <legend className="sr-only">Source</legend>
        <label className="inline-flex h-8 items-center gap-2 text-small text-ink">
          <input
            type="radio"
            name={`${uid}-source`}
            checked={activeKind === "task"}
            onChange={() => setKind("task")}
            className="accent-accent"
          />
          From a task
        </label>
        <label
          className={cn("inline-flex h-8 items-center gap-2 text-small", hasCircuit ? "text-ink" : "text-ink-3")}
        >
          <input
            type="radio"
            name={`${uid}-source`}
            checked={activeKind === "circuit"}
            disabled={!hasCircuit}
            onChange={() => setKind("circuit")}
            className="accent-accent"
          />
          From my circuit
        </label>
      </fieldset>
      {!hasCircuit && <p className="-mt-2 text-meta text-ink-3">Build a circuit in the lab to enable this</p>}

      {activeKind === "task" && (
        <Field
          label="Task"
          htmlFor={`${uid}-task`}
          hint={`${text.length} / ${MAX_TASK}`}
          error={text.length > MAX_TASK ? `Shorten the task to ${MAX_TASK} characters` : undefined}
        >
          <Textarea
            id={`${uid}-task`}
            rows={compact ? 3 : 4}
            value={text}
            disabled={phase === "working"}
            onChange={(e) => setText(e.target.value)}
            placeholder="Prepare a Bell state and measure both qubits"
          />
        </Field>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40">
          <Field label="Framework" htmlFor={`${uid}-fw`}>
            <Select
              id={`${uid}-fw`}
              value={fw}
              disabled={phase === "working"}
              onChange={(e) => setFw(e.target.value as Framework)}
            >
              {FRAMEWORKS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {phase === "working" ? (
          <>
            <Button variant="secondary" icon="stop" onClick={stop}>
              Stop
            </Button>
            <span role="status" className="pb-2 font-mono text-small tabular-nums text-ink-2">
              Working, {elapsedS} s
            </span>
          </>
        ) : (
          <Button variant="primary" icon="code" onClick={generate} disabled={!canGenerate}>
            Generate
          </Button>
        )}
      </div>

      {phase === "error" && error && (
        <ErrorState
          title="Could not generate code"
          message={errorMessage(error)}
          code={error.code}
          onRetry={generate}
        />
      )}

      {phase === "done" && result && status && (
        <section aria-label="Generated code" className="flex flex-col gap-3">
          <p className="flex flex-wrap items-baseline gap-x-2 text-body">
            <span className={cn("font-medium", toneClass[status.tone])}>{status.label}</span>
            <span className="text-ink-2">{status.detail}</span>
            {result.source === "llm" && <Badge>{result.attempts} of 3 attempts</Badge>}
            {result.check && <Badge>{result.check.detail}</Badge>}
          </p>
          {result.code ? (
            <CodeBlock code={result.code} language="python" title={`${result.framework} code`} maxHeight={compact ? 240 : 360} />
          ) : (
            <p className="text-small text-ink-2">No code was produced.</p>
          )}
          {run && (
            <details className="rounded-md border border-line px-3 py-2">
              <summary className="cursor-pointer text-small text-ink-2">
                Run output, exit {run.exitCode ?? "none"}, <span className="font-mono tabular-nums">{run.durationMs} ms</span>
              </summary>
              <div className="mt-2 flex flex-col gap-2">
                {run.stdout && (
                  <pre className="overflow-auto font-mono text-small text-ink">{run.truncated ? tail(run.stdout, 4000) : run.stdout}</pre>
                )}
                {run.stderr && <pre className="overflow-auto font-mono text-small text-negative">{tail(run.stderr, 2000)}</pre>}
                {!run.stdout && !run.stderr && <p className="text-small text-ink-3">No output</p>}
                {run.timedOut && <p className="text-small text-warning">The run timed out</p>}
              </div>
            </details>
          )}
          {result.explanation && (
            <div className="flex flex-col gap-1">
              <p className="text-meta text-ink-3">
                {result.source === "llm" ? "AI-written, not checked by a human" : "Written by the circuit exporter"}
              </p>
              <p className="text-small text-ink">{result.explanation}</p>
            </div>
          )}
          {result.uncertainty.length > 0 && (
            <div>
              <h3 className="text-small font-medium text-ink-2">Not certain about</h3>
              <ul className="mt-1 list-disc pl-5 text-small text-ink">
                {result.uncertainty.map((u, i) => (
                  <li key={i}>{u}</li>
                ))}
              </ul>
            </div>
          )}
          {result.code && (
            <div>
              <Button variant="primary" icon="code" onClick={() => onUse(result.code, result.framework)}>
                {useLabel}
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
