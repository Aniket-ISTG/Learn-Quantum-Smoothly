"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import type { ApiError } from "@/lib/api/client";
import type { CircuitRunResult, CodeRunResult, CompareResponse } from "@/lib/api/types";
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
  /** Where a notebook error happened, e.g. "cell 2, line 3". */
  errorWhere?: string | null;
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

export function RunOutput({ status, result, error, elapsedS, debug, errorWhere }: RunOutputProps) {
  const [tab, setTab] = useState<Tab>("output");
  const hasResults = result !== null && (isCompare(result) || !isCode(result));
  const tabs = [
    { id: "output", label: "Output" },
    ...(hasResults ? [{ id: "results", label: "Results" }] : []),
    ...(debug ? [{ id: "debug", label: "Debug" }] : []),
  ];
  const active: Tab = tabs.some((t) => t.id === tab) ? tab : "output";

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="shrink-0 px-2">
        <Tabs tabs={tabs} value={active} onChange={(id) => setTab(id as Tab)} ariaLabel="Run output" idPrefix="run-output" />
      </div>
      <div
        role="tabpanel"
        id={`run-output-panel-${active}`}
        aria-labelledby={`run-output-tab-${active}`}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto p-4 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      >
        {active === "output" && <OutputPane status={status} result={result} error={error} elapsedS={elapsedS} errorWhere={errorWhere} />}
        {active === "results" && result && hasResults && !isCode(result) && <ResultsPane result={result} />}
        {active === "debug" && debug}
      </div>
    </div>
  );
}

function OutputPane({ status, result, error, elapsedS, errorWhere }: Omit<RunOutputProps, "debug">) {
  if (status === "idle") {
    return <p className="text-small text-ink-2">Run with Ctrl/Cmd+Enter to see output here.</p>;
  }
  if (status === "running") {
    return <Spinner label={`Running, ${elapsedS} s`} />;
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
    const failed = (result.exitCode !== null && result.exitCode !== 0) || result.timedOut;
    return (
      <div className="flex flex-col gap-3">
        <p className={cn("flex flex-wrap gap-x-3 font-mono text-meta tabular-nums", failed ? "text-negative" : "text-ink-3")}>
          <span>exit {result.exitCode ?? "none"}</span>
          <span>{result.durationMs} ms</span>
          {result.truncated && <span>truncated</span>}
          {result.timedOut && <span>timed out</span>}
        </p>
        {result.error && errorWhere ? (
          <p className="text-small text-negative">
            <span className="font-mono tabular-nums">{errorWhere}</span>
            {" · "}
            {result.error.type}: {result.error.message}
          </p>
        ) : null}
        {result.stdout.length === 0 && result.stderr.length === 0 ? (
          <p className="text-small text-ink-2">No output.</p>
        ) : null}
        {result.stdout.length > 0 && (
          <pre className="rounded-md border border-line bg-sunken p-3 font-mono text-small whitespace-pre-wrap break-words tabular-nums text-ink">
            {result.stdout}
          </pre>
        )}
        {result.stderr.length > 0 && (
          <pre className="rounded-md border border-negative/45 bg-sunken p-3 font-mono text-small whitespace-pre-wrap break-words tabular-nums text-negative">
            {result.stderr}
          </pre>
        )}
      </div>
    );
  }
  if (isCompare(result)) {
    return (
      <ul className="flex flex-col divide-y divide-line text-small">
        {result.results.map((e) => (
          <li key={e.backend} className="flex min-h-8 flex-wrap items-center gap-x-3 py-1">
            <span className="font-mono text-ink">{e.backend}</span>
            {e.ok ? (
              <span className="font-mono text-meta tabular-nums text-ink-3">ok, {e.result.durationMs} ms</span>
            ) : (
              <span className="font-mono text-meta text-negative">{e.error.error}</span>
            )}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <p className="flex flex-wrap gap-x-3 font-mono text-meta tabular-nums text-ink-3">
      <span className="text-ink-2">{result.backend}</span>
      <span>{result.qubits} qubits</span>
      <span>{result.shots} shots</span>
      <span>{result.durationMs} ms</span>
    </p>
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
          <h3 className="mb-1 text-small font-medium text-ink-2">
            Agreement{result.agreement.maxTvd !== null ? ` (max TVD ${result.agreement.maxTvd.toFixed(4)})` : ""}
          </h3>
          {result.agreement.pairs.length === 0 ? (
            <p className="text-small text-ink-2">Need two successful backends to compare.</p>
          ) : (
            <table className="w-full text-small">
              <thead>
                <tr className="text-left text-ink-2">
                  <th scope="col" className="py-1 font-medium">Pair</th>
                  <th scope="col" className="py-1 text-right font-medium">TVD</th>
                </tr>
              </thead>
              <tbody>
                {result.agreement.pairs.map((p) => (
                  <tr key={`${p.a}-${p.b}`} className="border-t border-line">
                    <td className="py-1 font-mono text-ink">{p.a} vs {p.b}</td>
                    <td className="py-1 text-right font-mono tabular-nums text-ink">{p.tvd.toFixed(4)}</td>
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
