"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { ApiError, errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import type {
  ChallengeDetailV4,
  CheckTypeV4,
  Framework,
  SubmissionResultV4 as Result,
} from "@/lib/api/types";
import type { InitValue, QuirkCircuit } from "@/lib/circuit-builder/types";
import { emitKetEvent } from "@/lib/ket/events";
import { clearTutorContext, publishTutorContext } from "@/lib/ai/tutor-context";
import { moduleById } from "@/content/curriculum";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Markdown } from "@/components/ui/markdown";
import { ResizableGroup, ResizablePanel, ResizeHandle } from "@/components/ui/resizable";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { ConceptChips } from "@/components/concepts/concept-chips";
import { CircuitBuilder } from "@/components/circuit-builder/circuit-builder";
import { CodeEditor } from "@/components/code/code-editor";
import { ParamsView } from "./params-view";
import { REASON_MESSAGE, SubmissionResult, type SubmittedCode } from "./submission-result";

const CHECK_COPY: Record<CheckTypeV4, string> = {
  state: "Your circuit must prepare exactly this state (up to global phase)",
  unitary: "Your circuit must implement this operation on every input",
  distribution: "Your measurement distribution must match",
  outcome: "The marked wires must read the expected bits with probability ≥ 0.99",
  expected_cut: "Your angles must reach the target share of the best cut on every graph",
  energy: "Your parameters must bring the energy within 1.6 mHa of the ground state",
};

type Kind = "circuit" | "code";
const KIND_LABEL: Record<Kind, string> = { circuit: "Circuit", code: "Code" };

const FRAMEWORK_LABEL: Record<Framework, string> = {
  qiskit: "Qiskit",
  cirq: "Cirq",
  pennylane: "PennyLane",
};

const FALLBACK_CODE: Record<Framework, string> = {
  qiskit:
    "from qiskit import QuantumCircuit\n\n\ndef build(**params):\n    qc = QuantumCircuit(1)\n    return qc\n",
  cirq: "import cirq\n\n\ndef build(**params):\n    q = cirq.LineQubit.range(1)\n    return cirq.Circuit()\n",
  pennylane:
    "import pennylane as qml\n\n\ndef build(**params):\n    return qml.tape.QuantumScript([])\n",
};

function storageKey(id: string, fw: Framework): string {
  return `lqs.challenge.${id}.code.${fw}`;
}

function starterFor(c: ChallengeDetailV4, fw: Framework): string {
  return c.starter.codeByFramework[fw] ?? (fw === "qiskit" ? c.starter.code : null) ?? FALLBACK_CODE[fw];
}

function loadCode(c: ChallengeDetailV4, fw: Framework): string {
  try {
    const saved = window.localStorage.getItem(storageKey(c.id, fw));
    if (saved !== null) return saved;
    if (fw === "qiskit") {
      const old = window.localStorage.getItem(`lqs.challenge.${c.id}.code`);
      if (old !== null) return old;
    }
  } catch {
    /* storage unavailable */
  }
  return starterFor(c, fw);
}

// toQuirkJson trims idle wires and zero init, so the qubit count would shrink with them.
function padInit(circuit: QuirkCircuit, qubits: number): QuirkCircuit {
  const init = circuit.init ?? [];
  if (init.length >= qubits) return circuit;
  const padded: InitValue[] = Array.from({ length: qubits }, (_, i) => init[i] ?? 0);
  return { ...circuit, init: padded };
}

function columnsCopy(range: { from: number; to: number }): string {
  const first = range.from + 1;
  const last = range.to;
  return first >= last
    ? `Column ${first} holds the oracle. Keep it unchanged`
    : `Columns ${first}\u2013${last} hold the oracle. Keep them unchanged`;
}

export function ChallengeWorkspace({ id }: { id: string }) {
  const res = useResource(`challengesV4:${id}`, () => api.challengesV4.get(id));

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

function Workspace({ challenge }: { challenge: ChallengeDetailV4 }) {
  const kinds: Kind[] = challenge.kinds.length ? challenge.kinds : ["circuit"];
  const frameworks: Framework[] = challenge.frameworks.length ? challenge.frameworks : ["qiskit"];
  const [kind, setKind] = useState<Kind>(kinds[0]);
  const [framework, setFramework] = useState<Framework>(frameworks[0]);
  const [circuit, setCircuit] = useState<QuirkCircuit>(challenge.starter.circuit ?? { cols: [] });
  const [codes, setCodes] = useState<Record<string, string>>(() =>
    Object.fromEntries(frameworks.map((fw) => [fw, loadCode(challenge, fw)])),
  );
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<{ result: Result; submitted: SubmittedCode | null } | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const busy = useRef(false);
  const code = codes[framework] ?? "";
  const values = challenge.entry === "values";

  function onCodeChange(v: string) {
    setCodes((prev) => ({ ...prev, [framework]: v }));
    try {
      window.localStorage.setItem(storageKey(challenge.id, framework), v);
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
      const submitted: SubmittedCode | null = kind === "code" ? { framework, source: code } : null;
      const body =
        kind === "circuit"
          ? ({ kind: "circuit", circuit: padInit(circuit, challenge.qubits) } as const)
          : ({ kind: "code", framework, code } as const);
      const result = await api.challengesV4.submit(challenge.id, body);
      setOutcome({ result, submitted });
      if (result.passed) {
        emitKetEvent({ type: "activity", kind: "challenge" });
      } else {
        const failing = result.cases.find((c) => !c.passed);
        const reason = failing?.reason ?? "wrong_value";
        emitKetEvent({
          type: "challenge-failed",
          challengeId: challenge.id,
          reason,
          reasonText: REASON_MESSAGE[reason] ?? failing?.message ?? "",
        });
      }
    } catch (e) {
      setOutcome(null);
      setError(e instanceof Error ? e : new Error("Submission failed."));
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  const params = Object.entries(challenge.visibleParams);

  return (
    <ResizableGroup id="challenge-main" orientation="horizontal">
      <ResizablePanel id="challenge-prompt" defaultSize={38} minSize={22} className="min-h-0 bg-card">
        <div className="h-full min-h-0 overflow-auto p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{challenge.difficulty}</Badge>
            <span className="text-small text-ink-2">
              {moduleById(challenge.moduleId)?.title ?? challenge.moduleId}
            </span>
          </div>
          <h1 className="mt-2 text-section font-medium text-ink">{challenge.title}</h1>
          <ConceptChips ids={challenge.concepts} className="mt-2" />
          <Markdown className="mt-3">{challenge.prompt}</Markdown>

          <h2 className="mt-6 text-small text-ink-2">Constraints</h2>
          <ul className="mt-2 space-y-1 text-small text-ink">
            <li>
              {challenge.qubits} qubit{challenge.qubits === 1 ? "" : "s"}
            </li>
            <li>{CHECK_COPY[challenge.checkType]}</li>
            {challenge.forbiddenGates.length > 0 && (
              <li>Not allowed: {challenge.forbiddenGates.join(", ")}</li>
            )}
            {challenge.maxGates !== null && <li>At most {challenge.maxGates} gates</li>}
            {challenge.lockedColumns && kinds.includes("circuit") && <li>{columnsCopy(challenge.lockedColumns)}</li>}
          </ul>

          {params.length > 0 && (
            <>
              <h2 className="mt-6 text-small text-ink-2">Example parameters</h2>
              <div className="mt-2">
                <ParamsView params={challenge.visibleParams} />
              </div>
              <p className="mt-2 text-meta text-ink-3">
                Hidden cases use other parameters, so solve the general problem.
              </p>
            </>
          )}
        </div>
      </ResizablePanel>
      <ResizeHandle label="Resize prompt and workspace" />
      <ResizablePanel id="challenge-work" defaultSize={62} minSize={30} className="min-h-0">
        <div data-ket-avoid className="h-full min-h-0">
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
              <span className="pb-2 text-small text-ink-2">{KIND_LABEL[kinds[0]]}</span>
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-small text-ink-2">
                      {values ? (
                        "Return the numbers from the function in the starter code; the grader scores them itself."
                      ) : (
                        <>
                          Define <code className="font-mono">build(**params)</code> and return a{" "}
                          {FRAMEWORK_LABEL[framework]} circuit.
                        </>
                      )}{" "}
                      Ctrl/Cmd+Enter submits.
                    </p>
                    {frameworks.length > 1 ? (
                      <Select
                        aria-label="Framework"
                        value={framework}
                        onChange={(e) => setFramework(e.target.value as Framework)}
                        className="w-auto"
                      >
                        {frameworks.map((fw) => (
                          <option key={fw} value={fw}>
                            {FRAMEWORK_LABEL[fw]}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <span className="text-small text-ink-2">{FRAMEWORK_LABEL[framework]}</span>
                    )}
                  </div>
                  <CodeEditor
                    value={code}
                    onChange={onCodeChange}
                    language="python"
                    onRun={submit}
                    height="360px"
                    ariaLabel={`Challenge solution code, ${FRAMEWORK_LABEL[framework]}`}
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
              {outcome && !submitting && !error && (
                <SubmissionResult
                  result={outcome.result}
                  challengeTitle={challenge.title}
                  submitted={outcome.submitted}
                />
              )}
            </div>
          </div>
        </div>
        </div>
      </ResizablePanel>
    </ResizableGroup>
  );
}
