"use client";

import type { ResultsPanelProps } from "@/lib/circuit-builder/types";
import { SIMULATE_URL } from "@/lib/circuit-builder/api";
import { AmplitudeTable } from "./amplitude-table";
import { BlochPanel } from "./bloch-panel";
import { ProbabilityHistogram } from "./probability-histogram";

const EYEBROW = "text-xs font-bold uppercase tracking-[.2em] text-cyan-600";

export function ResultsPanel({ view, isEmpty, qubits }: ResultsPanelProps) {
  const { status, data, error, retry } = view;

  if (isEmpty) {
    return (
      <section className="panel rounded-2xl border border-cyan-100 bg-white p-5">
        <p className="text-sm text-slate-600">
          Add a gate to see probabilities, amplitudes and Bloch spheres.
        </p>
      </section>
    );
  }

  if (status === "error" && error) {
    const unreachable = error.kind === "network" || error.kind === "timeout";
    const where =
      error.kind === "http" && error.col !== undefined && error.wire !== undefined
        ? `column ${error.col + 1}, qubit q${error.wire}`
        : null;
    return (
      <section className="panel rounded-2xl border border-cyan-100 bg-white p-5">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <p>
            {unreachable
              ? `Can't reach the simulator at ${SIMULATE_URL}. Is node-backend running?`
              : error.message}
          </p>
          {where && <p className="mt-1">{where}</p>}
          <button type="button" className="btn-secondary !text-xs mt-3" onClick={retry}>
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (!data) {
    return (
      <section
        className="panel rounded-2xl border border-cyan-100 bg-white p-5"
        aria-busy="true"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-32 animate-pulse rounded-xl bg-slate-100 md:col-span-2" />
        </div>
      </section>
    );
  }

  const loading = status === "loading";
  const n = data.qubits || qubits;
  const outcomes = Object.entries(data.measurementDistribution);
  const measuredLabel = data.measuredWires.map((w) => `q${w}`).join(", ");

  return (
    <section
      className={`panel rounded-2xl border border-cyan-100 bg-white p-5 ${loading ? "opacity-60" : ""}`}
      aria-busy={loading}
    >
      <div className="mb-4 flex items-center justify-between">
        <p className={EYEBROW}>Results</p>
        {loading && (
          <span
            role="status"
            aria-label="Simulating"
            className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-500 border-t-transparent"
          />
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <p className={`${EYEBROW} mb-2`}>Probabilities</p>
          <ProbabilityHistogram probabilities={data.probabilities} qubits={n} />
        </div>
        <div>
          <p className={`${EYEBROW} mb-2`}>Amplitudes</p>
          <AmplitudeTable
            amplitudes={data.amplitudes}
            qubits={n}
            deferred={data.measuredWires.length > 0}
          />
        </div>
      </div>

      <div className="mt-6">
        <p className={`${EYEBROW} mb-2`}>Bloch spheres</p>
        <BlochPanel bloch={data.bloch} measuredWires={data.measuredWires} />
      </div>

      {outcomes.length > 0 && (
        <div className="mt-6">
          <p className={`${EYEBROW} mb-2`}>Measurement outcomes</p>
          <ul className="space-y-1">
            {outcomes.map(([bits, p]) => (
              <li key={bits} className="flex items-center gap-2">
                <span className="w-16 shrink-0 font-mono text-[10px] text-cyan-600">
                  {bits}
                </span>
                <div className="progress-bar flex-1">
                  <div
                    className="progress-bar-fill"
                    style={{ width: `${Math.min(100, Math.max(0, p * 100))}%` }}
                  />
                </div>
                <span className="w-14 shrink-0 text-right font-mono text-[10px] text-slate-600">
                  {(p * 100).toFixed(1)}%
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            {`Measured qubits ${measuredLabel} (highest qubit leftmost)`}
          </p>
        </div>
      )}
    </section>
  );
}
