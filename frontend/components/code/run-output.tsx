"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import type { ApiError } from "@/lib/api/client";
import type { CircuitRunResult, CodeRunResult, CompareResponse } from "@/lib/api/types";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { ProbabilityBars, type ProbabilitySeries } from "@/components/viz/probability-bars";
import { countsToProbs, probsToRecord } from "@/components/viz/data";

export interface RunOutputProps {
  status: "idle" | "running" | "error" | "success";
  result: CodeRunResult | CircuitRunResult | CompareResponse | null;
  error: ApiError | null;
  elapsedS: number;
  debug?: ReactNode;
}

type Tab = "output" | "results" | "debug";

function isCompare(r: NonNullable<RunOutputProps["result"]>): r is CompareResponse {
  return "results" in r && "agreement" in r;
}
function isCode(r: NonNullable<RunOutputProps["result"]>): r is CodeRunResult {
  return "stdout" in r;
}

function circuitValues(r: CircuitRunResult): Record<string, number> {
  if (r.probabilities) return probsToRecord(r.probabilities, r.qubits);
  return countsToProbs(r.counts);
}

function seriesOf(r: CompareResponse | CircuitRunResult): ProbabilitySeries[] {
  if (!isCompareResult(r)) return [{ id: r.backend, label: r.backend, values: circuitValues(r) }];
  const out: ProbabilitySeries[] = [];
  for (const e of r.results) {
    if (e.ok) out.push({ id: e.backend, label: e.backend, values: circuitValues(e.result) });
  }
  return out;
}
function isCompareResult(r: CompareResponse | CircuitRunResult): r is CompareResponse {
  return "agreement" in r;
}

export function RunOutput({ status, result, error, elapsedS, debug }: RunOutputProps) {
  const [tab, setTab] = useState<Tab>("output");
  const hasResults = result !== null && (isCompare(result) || !isCode(result));
  const tabs = [
    { id: "output", label: "Output" },
    ...(hasResults ? [{ id: "results", label: "Results" }] : []),
    ...(debug ? [{ id: "debug", label: "Debug" }] : []),
  ];
  const active: Tab = tabs.some((t) => t.id === tab) ? tab : "output";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Tabs tabs={tabs} value={active} onChange={(id) => setTab(id as Tab)} ariaLabel="Run output" idPrefix="run-output" />
      <div
        role="tabpanel"
        id={`run-output-panel-${active}`}
        aria-labelledby={`run-output-tab-${active}`}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto p-3"
      >
        {active === "output" && <OutputPane status={status} result={result} error={error} elapsedS={elapsedS} />}
        {active === "results" && result && hasResults && !isCode(result) && <ResultsPane result={result} />}
        {active === "debug" && debug}
      </div>
    </div>
  );
}

function OutputPane({ status, result, error, elapsedS }: Omit<RunOutputProps, "debug">) {
  if (status === "idle") {
    return <p className="text-small text-fg-faint">Run with Ctrl/Cmd+Enter</p>;
  }
  if (status === "running") {
    return <Spinner label={`Running... ${elapsedS}s`} />;
  }
  if (status === "error" || !result) {
    return (
      <ErrorState
        title="Run failed"
        message={error?.message ?? "The run did not return a result."}
        code={error ? `${error.code}${error.line ? ` (line ${error.line})` : ""}` : undefined}
      />
    );
  }
  if (isCode(result)) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Badge tone={result.exitCode === 0 ? "success" : "danger"}>exit {result.exitCode ?? "none"}</Badge>
          <Badge>{result.durationMs} ms</Badge>
          {result.truncated && <Badge tone="warning">truncated</Badge>}
          {result.timedOut && <Badge tone="danger">timed out</Badge>}
        </div>
        {result.stdout.length === 0 && result.stderr.length === 0 ? (
          <p className="text-small text-fg-faint">No output.</p>
        ) : null}
        {result.stdout.length > 0 && (
          <pre className="whitespace-pre-wrap break-words font-mono text-small tabular-nums text-fg">{result.stdout}</pre>
        )}
        {result.stderr.length > 0 && (
          <pre className="whitespace-pre-wrap break-words font-mono text-small tabular-nums text-danger">{result.stderr}</pre>
        )}
      </div>
    );
  }
  if (isCompare(result)) {
    return (
      <ul className="flex flex-col gap-2 text-small">
        {result.results.map((e) => (
          <li key={e.backend} className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-fg">{e.backend}</span>
            {e.ok ? <Badge tone="success">ok, {e.result.durationMs} ms</Badge> : <Badge tone="danger">{e.error.error}</Badge>}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Badge tone="success">{result.backend}</Badge>
      <Badge>{result.qubits} qubits</Badge>
      <Badge>{result.shots} shots</Badge>
      <Badge>{result.durationMs} ms</Badge>
    </div>
  );
}

function ResultsPane({ result }: { result: CircuitRunResult | CompareResponse }) {
  const series = seriesOf(result);
  if (series.length === 0) {
    return <EmptyState title="No results" description="Every backend failed. See the Output tab." />;
  }
  return (
    <div className="flex flex-col gap-4">
      <ProbabilityBars
        series={series}
        ariaLabel={isCompareResult(result) ? "Outcome probabilities by backend" : "Outcome probabilities"}
      />
      {isCompareResult(result) && (
        <div>
          <h3 className="mb-1 text-label text-fg-muted">
            Agreement{result.agreement.maxTvd !== null ? ` (max TVD ${result.agreement.maxTvd.toFixed(4)})` : ""}
          </h3>
          {result.agreement.pairs.length === 0 ? (
            <p className="text-small text-fg-faint">Need two successful backends to compare.</p>
          ) : (
            <table className="w-full text-small">
              <thead>
                <tr className="text-left text-fg-muted">
                  <th scope="col" className="py-1 font-medium">Pair</th>
                  <th scope="col" className="py-1 text-right font-medium">TVD</th>
                </tr>
              </thead>
              <tbody>
                {result.agreement.pairs.map((p) => (
                  <tr key={`${p.a}-${p.b}`} className="border-t border-line">
                    <td className="py-1 font-mono text-fg">{p.a} vs {p.b}</td>
                    <td className="py-1 text-right font-mono tabular-nums text-fg">{p.tvd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
