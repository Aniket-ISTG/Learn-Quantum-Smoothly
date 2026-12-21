"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { ResultsPanelProps, SimulateResponse } from "@/lib/circuit-builder/types";
import { SIMULATE_URL } from "@/lib/circuit-builder/api";
import { cn } from "@/lib/ui/cn";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, Skeleton, Spinner } from "@/components/ui/states";
import { AmplitudeTable } from "./amplitude-table";
import { BlochPanel } from "./bloch-panel";
import { ProbabilityHistogram } from "./probability-histogram";
import { formatPercent } from "./display-size";
import { diffResults, headerLabel, partitionRows } from "./results-diff";

const HIGHLIGHT_MS = 2500;
const MAX_OUTCOMES = 64;
const SECTION = "text-small text-ink-2";

interface Tracked {
  data: SimulateResponse | null;
  prev: SimulateResponse | null;
  version: number;
}

function Shell({ right, children }: { right?: ReactNode; children: ReactNode }) {
  return (
    <section
      data-results-panel
      aria-label="Results"
      className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-card"
    >
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
        <h2 className="text-small text-ink-2">Results</h2>
        <span aria-live="polite" className="flex items-center">
          {right}
        </span>
      </header>
      {children}
    </section>
  );
}

function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details open className="group border-t border-line">
      <summary className="flex h-10 cursor-pointer list-none items-center justify-between px-4 text-small text-ink-2 transition-colors duration-150 hover:text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <Icon
          name="chevron-down"
          className="transition-transform duration-150 ease-out group-open:rotate-180"
        />
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}

export function ResultsPanel({ view, isEmpty, qubits }: ResultsPanelProps) {
  const { status, data, error, retry } = view;

  // Diff state: adjusted during render when the result identity changes.
  const [tracked, setTracked] = useState<Tracked>({ data, prev: null, version: 0 });
  if (data !== null && data !== tracked.data) {
    setTracked({ data, prev: tracked.data, version: tracked.version + 1 });
  }
  const [fadedVersion, setFadedVersion] = useState(0);
  const [expanded, setExpanded] = useState(false);

  const { version, prev } = tracked;
  useEffect(() => {
    if (version === 0) return;
    const id = setTimeout(() => setFadedVersion(version), HIGHLIGHT_MS);
    return () => clearTimeout(id);
  }, [version]);

  const diff = useMemo(() => (data ? diffResults(prev, data) : null), [prev, data]);

  if (isEmpty) {
    return (
      <Shell>
        <div className="p-4">
          <EmptyState
            title="Drag a gate onto a wire, or press Enter on a gate"
            description="Probabilities, amplitudes and Bloch spheres appear here"
          />
        </div>
      </Shell>
    );
  }

  if (status === "error" && error) {
    const unreachable = error.kind === "network" || error.kind === "timeout";
    const where =
      error.kind === "http" && error.col !== undefined && error.wire !== undefined
        ? `column ${error.col + 1}, qubit q${error.wire}`
        : null;
    return (
      <Shell right={<span className="font-mono text-meta text-ink-2">Failed</span>}>
        <div className="p-4">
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
        </div>
      </Shell>
    );
  }

  const loading = status === "loading";
  const spinner = <Spinner label="Simulating" />;

  if (!data || !diff) {
    return (
      <Shell right={spinner}>
        <div aria-busy="true" className="flex flex-col gap-3 p-4">
          <Skeleton className="h-6" />
          <Skeleton className="h-6" />
          <Skeleton className="h-6" />
          <Skeleton className="h-24" />
        </div>
      </Shell>
    );
  }

  const n = data.qubits || qubits;
  const highlight = diff.comparable && fadedVersion < version;
  const collapsed = partitionRows(diff.rows, false);
  const { shown } = expanded ? partitionRows(diff.rows, true) : collapsed;
  const changedAmps = new Set<number>(
    highlight ? diff.rows.filter((r) => r.ampChanged).map((r) => r.index) : [],
  );
  const allOutcomes = Object.entries(data.measurementDistribution);
  const outcomes = allOutcomes.slice(0, MAX_OUTCOMES);
  const measuredLabel = data.measuredWires.map((w) => `q${w}`).join(", ");

  return (
    <Shell
      right={
        loading ? (
          spinner
        ) : (
          <span className="font-mono text-meta tabular-nums text-ink-2">{headerLabel(diff)}</span>
        )
      }
    >
      <div
        aria-busy={loading}
        className={cn("transition-opacity duration-150 ease-out", loading && "opacity-60")}
      >
        <div className="p-4">
          <p className={cn(SECTION, "mb-3")}>Probabilities</p>
          <ProbabilityHistogram
            rows={shown}
            qubits={n}
            highlight={highlight}
            zeroCount={collapsed.hiddenZero}
            expanded={expanded}
            onToggleExpanded={() => setExpanded((e) => !e)}
          />
        </div>

        {outcomes.length > 0 && (
          <div className="border-t border-line p-4">
            <p className={cn(SECTION, "mb-3")}>Measurement outcomes</p>
            <ul className="space-y-2">
              {outcomes.map(([bits, p]) => (
                <li key={bits} className="flex h-6 items-center gap-3">
                  <span
                    className="shrink-0 font-mono text-meta tabular-nums text-ink-2"
                    style={{ width: `${bits.length + 2}ch` }}
                  >
                    {`|${bits}⟩`}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-[2px] bg-raised">
                    <div
                      className="h-full w-full origin-left rounded-[2px] bg-accent transition-transform duration-200 ease-out"
                      style={{ transform: `scaleX(${Math.min(1, Math.max(0, p))})` }}
                    />
                  </div>
                  <span className="w-14 shrink-0 text-right font-mono text-meta tabular-nums text-ink">
                    {formatPercent(p)}
                  </span>
                </li>
              ))}
            </ul>
            {allOutcomes.length > MAX_OUTCOMES && (
              <p className="mt-3 font-mono text-meta tabular-nums text-ink-3">
                {`Showing ${MAX_OUTCOMES} of ${allOutcomes.length}`}
              </p>
            )}
            <p className="mt-3 text-meta text-ink-3">
              {`Measured qubits ${measuredLabel} (highest qubit leftmost)`}
            </p>
          </div>
        )}

        <Fold title="Amplitudes">
          <AmplitudeTable
            amplitudes={data.amplitudes}
            qubits={n}
            deferred={data.measuredWires.length > 0}
            changed={changedAmps}
          />
        </Fold>

        <Fold title="Bloch spheres">
          <BlochPanel bloch={data.bloch} measuredWires={data.measuredWires} />
        </Fold>
      </div>
    </Shell>
  );
}
