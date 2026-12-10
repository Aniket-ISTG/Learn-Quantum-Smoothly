"use client";

import { useState } from "react";
import type { ResultsPanelProps } from "@/lib/circuit-builder/types";
import { SIMULATE_URL } from "@/lib/circuit-builder/api";
import { Panel } from "@/components/ui/panel";
import { Tabs } from "@/components/ui/tabs";
import { EmptyState, ErrorState, Skeleton, Spinner } from "@/components/ui/states";
import { AmplitudeTable } from "./amplitude-table";
import { BlochPanel } from "./bloch-panel";
import { ProbabilityHistogram } from "./probability-histogram";

const LABEL = "text-label text-fg-muted";
const TABS = [
  { id: "probabilities", label: "Probabilities" },
  { id: "amplitudes", label: "Amplitudes" },
  { id: "bloch", label: "Bloch" },
];

export function ResultsPanel({ view, isEmpty, qubits }: ResultsPanelProps) {
  const { status, data, error, retry } = view;
  const [tab, setTab] = useState("probabilities");

  if (isEmpty) {
    return (
      <Panel title="Results" bodyClassName="p-4">
        <EmptyState
          title="Drag a gate onto a wire, or press Enter on a gate"
          description="Probabilities, amplitudes and Bloch spheres appear here."
        />
      </Panel>
    );
  }

  if (status === "error" && error) {
    const unreachable = error.kind === "network" || error.kind === "timeout";
    const where =
      error.kind === "http" && error.col !== undefined && error.wire !== undefined
        ? `column ${error.col + 1}, qubit q${error.wire}`
        : null;
    return (
      <Panel title="Results" bodyClassName="p-4">
        <ErrorState
          title="Simulation failed"
          message={
            unreachable
              ? `Can't reach the simulator at ${SIMULATE_URL}. Is node-backend running?`
              : error.message
          }
          code={where ?? undefined}
          onRetry={retry}
        />
      </Panel>
    );
  }

  if (!data) {
    return (
      <Panel title="Results" bodyClassName="p-4">
        <div aria-busy="true" className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
          <Skeleton className="h-32 md:col-span-2" />
        </div>
      </Panel>
    );
  }

  const loading = status === "loading";
  const n = data.qubits || qubits;
  const outcomes = Object.entries(data.measurementDistribution);
  const measuredLabel = data.measuredWires.map((w) => `q${w}`).join(", ");

  return (
    <Panel
      title="Results"
      actions={loading ? <Spinner label="Simulating" /> : undefined}
      bodyClassName={`p-4 ${loading ? "opacity-60" : ""}`}
    >
      <div aria-busy={loading} aria-live="polite" className="flex flex-col gap-4">
        <Tabs tabs={TABS} value={tab} onChange={setTab} ariaLabel="Result views" idPrefix="results" />
        <div
          role="tabpanel"
          id={`results-panel-${tab}`}
          aria-labelledby={`results-tab-${tab}`}
        >
          {tab === "probabilities" && (
            <ProbabilityHistogram probabilities={data.probabilities} qubits={n} />
          )}
          {tab === "amplitudes" && (
            <AmplitudeTable
              amplitudes={data.amplitudes}
              qubits={n}
              deferred={data.measuredWires.length > 0}
            />
          )}
          {tab === "bloch" && <BlochPanel bloch={data.bloch} measuredWires={data.measuredWires} />}
        </div>

        {outcomes.length > 0 && (
          <div>
            <p className={`${LABEL} mb-2`}>Measurement outcomes</p>
            <ul className="space-y-1">
              {outcomes.map(([bits, p]) => (
                <li key={bits} className="flex items-center gap-2">
                  <span className="w-16 shrink-0 font-mono text-caption tabular-nums text-accent">
                    {bits}
                  </span>
                  <div className="h-0.5 flex-1 bg-line">
                    <div
                      className="h-full bg-accent"
                      style={{ width: `${Math.min(100, Math.max(0, p * 100))}%` }}
                    />
                  </div>
                  <span className="w-14 shrink-0 text-right font-mono text-caption tabular-nums text-fg-muted">
                    {(p * 100).toFixed(1)}%
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-caption text-fg-faint">
              {`Measured qubits ${measuredLabel} (highest qubit leftmost)`}
            </p>
          </div>
        )}
      </div>
    </Panel>
  );
}
