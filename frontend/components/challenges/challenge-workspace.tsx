"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { ApiError, errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import type { ChallengeDetail, SubmissionResult as Result } from "@/lib/api/types";
import type { QuirkCircuit } from "@/lib/circuit-builder/types";
import { clearTutorContext, publishTutorContext } from "@/lib/ai/tutor-context";
import { moduleById } from "@/content/curriculum";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Markdown } from "@/components/ui/markdown";
import { ResizableGroup, ResizablePanel, ResizeHandle } from "@/components/ui/resizable";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { CircuitBuilder } from "@/components/circuit-builder/circuit-builder";
import { CodeEditor } from "@/components/code/code-editor";
import { SubmissionResult } from "./submission-result";

const CHECK_COPY: Record<ChallengeDetail["checkType"], string> = {
  state: "Your circuit must prepare exactly this state (up to global phase)",
  unitary: "Your circuit must implement this operation on every input",
  distribution: "Your measurement distribution must match",
  outcome: "The marked wires must read the expected bits with probability ≥ 0.99",
};

type Kind = "circuit" | "code";
const KIND_LABEL: Record<Kind, string> = { circuit: "Circuit", code: "Code" };

const FALLBACK_CODE =
  "from qiskit import QuantumCircuit\n\n\ndef build(**params):\n    qc = QuantumCircuit(1)\n    return qc\n";

function loadCode(id: string, starter: string | null): string {
  try {
    const saved = window.localStorage.getItem(`lqs.challenge.${id}.code`);
    if (saved !== null) return saved;
  } catch {
    /* storage unavailable */
  }
  return starter ?? FALLBACK_CODE;
}

export function ChallengeWorkspace({ id }: { id: string }) {
  const res = useResource(`challenges:${id}`, () => api.challenges.get(id));

  useEffect(() => {
    publishTutorContext({ challengeId: id });
    return () => clearTutorContext(["challengeId"]);
  }, [id]);

  if (res.status === "idle" || res.status === "loading") {
    return (
      <div role="status" aria-busy="true" className="flex h-full gap-4 p-4">
        <span className="sr-only">Loading challenge</span>
        <Skeleton className="h-full w-2/5" />
        <Skeleton className="h-full flex-1" />
      </div>
    );
  }

  if (res.status === "error" || !res.data) {
    const err = res.error;
    if (err instanceof ApiError && err.status === 404) {
      return (
        <div className="p-6">
          <EmptyState
            icon={<Icon name="search" size={24} />}
            title="Challenge not found"
            description="It may have been removed, or the link is wrong."
            action={<ButtonLink href="/challenges">Back to challenges</ButtonLink>}
          />
        </div>
      );
    }
    return (
      <div className="p-6">
        <ErrorState
          message={err ? errorMessage(err) : "Could not load this challenge."}
          code={err?.code}
          onRetry={res.reload}
          action={<ButtonLink href="/challenges">Back to challenges</ButtonLink>}
        />
      </div>
    );
  }

  return <Workspace key={res.data.challenge.id} challenge={res.data.challenge} />;
}

function Workspace({ challenge }: { challenge: ChallengeDetail }) {
  const kinds: Kind[] = challenge.kinds.length ? challenge.kinds : ["circuit"];
  const [kind, setKind] = useState<Kind>(kinds[0]);
  const [circuit, setCircuit] = useState<QuirkCircuit>(challenge.starter.circuit ?? { cols: [] });
  const [code, setCode] = useState(() => loadCode(challenge.id, challenge.starter.code));
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const busy = useRef(false);

  function onCodeChange(v: string) {
    setCode(v);
    try {
      window.localStorage.setItem(`lqs.challenge.${challenge.id}.code`, v);
    } catch {
      /* storage unavailable */
    }
  }

  async function submit() {
    if (busy.current) return;
    busy.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const body =
        kind === "circuit"
          ? ({ kind: "circuit", circuit } as const)
          : ({ kind: "code", framework: "qiskit", code } as const);
      setResult(await api.challenges.submit(challenge.id, body));
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e : new Error("Submission failed."));
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  const params = Object.entries(challenge.visibleParams);

  return (
    <ResizableGroup id="challenge-main" orientation="horizontal">
      <ResizablePanel id="challenge-prompt" defaultSize={38} minSize={22} className="min-h-0">
        <div className="h-full min-h-0 overflow-auto p-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={challenge.difficulty === "intro" ? "success" : challenge.difficulty === "core" ? "accent" : "violet"}>
              {challenge.difficulty}
            </Badge>
            <span className="text-small text-fg-muted">
              {moduleById(challenge.moduleId)?.title ?? challenge.moduleId}
            </span>
          </div>
          <h1 className="mt-2 text-h2 font-semibold text-fg">{challenge.title}</h1>
          <Markdown className="mt-3">{challenge.prompt}</Markdown>

          <h2 className="mt-5 text-label text-fg-muted">Constraints</h2>
          <ul className="mt-2 space-y-1 text-small text-fg">
            <li>
              {challenge.qubits} qubit{challenge.qubits === 1 ? "" : "s"}
            </li>
            <li>{CHECK_COPY[challenge.checkType]}</li>
            {challenge.forbiddenGates.length > 0 && (
              <li>Not allowed: {challenge.forbiddenGates.join(", ")}</li>
            )}
            {challenge.maxGates !== null && <li>At most {challenge.maxGates} gates</li>}
          </ul>

          {params.length > 0 && (
            <>
              <h2 className="mt-5 text-label text-fg-muted">Example parameters</h2>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-small">
                {params.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="font-mono text-fg-muted">{k}</dt>
                    <dd className="font-mono text-fg">{JSON.stringify(v)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-caption text-fg-faint">
                Hidden cases use other parameters, so solve the general problem.
              </p>
            </>
          )}
        </div>
      </ResizablePanel>
      <ResizeHandle label="Resize prompt and workspace" />
      <ResizablePanel id="challenge-work" defaultSize={62} minSize={30} className="min-h-0">
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex shrink-0 items-end justify-between gap-3 px-4 pt-2">
            {kinds.length > 1 ? (
              <Tabs
                tabs={kinds.map((k) => ({ id: k, label: KIND_LABEL[k] }))}
                value={kind}
                onChange={(k) => setKind(k as Kind)}
                ariaLabel="Submission type"
                idPrefix="challenge-kind"
              />
            ) : (
              <span className="pb-2 text-label text-fg-muted">{KIND_LABEL[kinds[0]]}</span>
            )}
            <Button variant="primary" size="sm" icon="play" loading={submitting} onClick={submit} className="mb-1">
              Submit
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-4">
            <div
              role={kinds.length > 1 ? "tabpanel" : undefined}
              id={`challenge-kind-panel-circuit`}
              aria-labelledby="challenge-kind-tab-circuit"
              hidden={kind !== "circuit"}
            >
              {kinds.includes("circuit") && (
                <CircuitBuilder
                  initialCircuit={challenge.starter.circuit ?? undefined}
                  minQubits={challenge.qubits}
                  onCircuitChange={setCircuit}
                />
              )}
            </div>
            <div
              role={kinds.length > 1 ? "tabpanel" : undefined}
              id={`challenge-kind-panel-code`}
              aria-labelledby="challenge-kind-tab-code"
              hidden={kind !== "code"}
            >
              {kinds.includes("code") && (
                <div className="flex flex-col gap-2">
                  <p className="text-small text-fg-muted">
                    Qiskit only. Define <code className="font-mono">build(**params)</code> and return a QuantumCircuit.
                    Ctrl/Cmd+Enter submits.
                  </p>
                  <CodeEditor
                    value={code}
                    onChange={onCodeChange}
                    language="python"
                    onRun={submit}
                    height="360px"
                    ariaLabel="Challenge solution code"
                  />
                </div>
              )}
            </div>

            <div className="mt-4" aria-live="polite">
              {submitting && <Skeleton className="h-24" />}
              {error && !submitting && (
                <ErrorState
                  title="Submission failed"
                  message={errorMessage(error)}
                  code={error instanceof ApiError ? error.code : undefined}
                  onRetry={submit}
                />
              )}
              {result && !submitting && !error && (
                <SubmissionResult result={result} challengeTitle={challenge.title} />
              )}
            </div>
          </div>
        </div>
      </ResizablePanel>
    </ResizableGroup>
  );
}
