"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import type { BackendId, CircuitRunResult, CompareResponse } from "@/lib/api/types";
import type { QuirkCircuit } from "@/lib/circuit-builder/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { ProbabilityBars } from "@/components/viz/probability-bars";
import { countsToProbs, probsToRecord } from "@/components/viz/data";
import { BackendPicker, useBackends } from "./backend-picker";

export interface RunPanelProps {
  circuit: QuirkCircuit;
  qubits: number;
  isEmpty: boolean;
}

type Outcome = { key: string } & (
  | { kind: "run"; result: CircuitRunResult }
  | { kind: "compare"; data: CompareResponse }
);

const DEFAULT_COMPARE: BackendId[] = ["aer", "pennylane"];
const UNREACHABLE = new Set(["EXECUTOR_UNAVAILABLE", "EXECUTOR_NOT_CONFIGURED"]);

function valuesOf(r: CircuitRunResult): Record<string, number> {
  if (r.measuredWires.length > 0) return countsToProbs(r.measurementCounts);
  if (r.probabilities) return probsToRecord(r.probabilities, r.qubits);
  return countsToProbs(r.counts);
}

function labelOf(r: CircuitRunResult): string {
  return r.deviceId ? `${r.backend} (${r.deviceId})` : r.backend;
}

function Metadata({ r }: { r: CircuitRunResult }) {
  return (
    <p className="font-mono text-meta tabular-nums text-ink-3">
      {labelOf(r)} · {r.shots} shots · seed {r.seed} · {r.durationMs} ms · counts {r.countsSource}
      {r.measuredWires.length > 0 && ` · measured wires ${r.measuredWires.join(", ")}`}
    </p>
  );
}

export function RunPanel({ circuit, qubits, isEmpty }: RunPanelProps) {
  const backends = useBackends();
  const [mode, setMode] = useState<"run" | "compare">("run");
  const [shots, setShots] = useState("1024");
  const [seed, setSeed] = useState("");
  const [backend, setBackend] = useState<BackendId>("aer");
  const [picked, setPicked] = useState<BackendId[] | null>(null);
  const [deviceId, setDeviceId] = useState("");
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState<{ message: string; code: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!busy) return;
    const start = Date.now();
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 500);
    return () => clearInterval(t);
  }, [busy]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const availableIds = new Set(
    (backends.data?.backends ?? []).filter((b) => b.available).map((b) => b.id),
  );
  const multi = (picked ?? DEFAULT_COMPARE).filter((id) => availableIds.has(id));

  const shotsN = Number(shots);
  const shotsOk = Number.isInteger(shotsN) && shotsN >= 1 && shotsN <= 8192;
  const seedOk = seed.trim() === "" || Number.isInteger(Number(seed));
  const needsDevice = (mode === "run" ? [backend] : multi).includes("qbraid");
  const deviceOk = !needsDevice || deviceId !== "";
  const countOk = mode === "run" || (multi.length >= 2 && multi.length <= 4);
  const canGo = !isEmpty && shotsOk && seedOk && deviceOk && countOk && !busy;

  const currentKey = JSON.stringify({
    circuit,
    qubits,
    mode,
    shots: shotsN,
    seed: seed.trim(),
    backends: mode === "run" ? [backend] : multi,
    deviceId: needsDevice ? deviceId : "",
  });
  const stale = outcome !== null && outcome.key !== currentKey;

  const unreachable =
    (backends.data && (!backends.data.executor.configured || !backends.data.executor.reachable)) ||
    (error !== null && UNREACHABLE.has(error.code));

  async function go() {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setElapsed(0);
    setError(null);
    setOutcome(null);
    const runKey = currentKey;
    const common = {
      shots: shotsN,
      ...(seed.trim() !== "" ? { seed: Number(seed) } : {}),
    };
    const source = { kind: "circuit" as const, circuit, qubits };
    try {
      if (mode === "run") {
        const result = await api.run.execute(
          { source, backend, ...common, ...(backend === "qbraid" ? { deviceId } : {}) },
          ctrl.signal,
        );
        if (result.kind !== "circuit") throw new Error("Unexpected result kind.");
        setOutcome({ key: runKey, kind: "run", result });
      } else {
        const data = await api.run.compare(
          { source, backends: multi, ...common, ...(multi.includes("qbraid") ? { deviceId } : {}) },
          ctrl.signal,
        );
        setOutcome({ key: runKey, kind: "compare", data });
      }
    } catch (e) {
      if (!ctrl.signal.aborted) {
        const code = (e as { code?: string }).code ?? "ERROR";
        setError({ message: errorMessage(e), code });
      }
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setBusy(false);
      }
    }
  }

  function cancel() {
    abortRef.current?.abort();
    setBusy(false);
  }

  const okResults =
    outcome?.kind === "compare"
      ? outcome.data.results.flatMap((r) => (r.ok ? [r.result] : []))
      : outcome?.kind === "run"
        ? [outcome.result]
        : [];
  const failed =
    outcome?.kind === "compare" ? outcome.data.results.flatMap((r) => (r.ok ? [] : [r])) : [];

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-4"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.repeat && canGo) {
          e.preventDefault();
          void go();
        }
      }}
    >
      {unreachable && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-lg border border-warning/45 px-4 py-3 text-small">
          <span className="flex items-center gap-2 text-warning">
            <Icon name="alert" /> The executor is not reachable, so runs cannot start.
          </span>
          <Button size="sm" icon="refresh" onClick={() => { setError(null); backends.reload(); }}>
            Retry
          </Button>
        </div>
      )}
      <Tabs
        tabs={[
          { id: "run", label: "Run" },
          { id: "compare", label: "Compare" },
        ]}
        value={mode}
        onChange={(id) => setMode(id === "compare" ? "compare" : "run")}
        ariaLabel="Run mode"
        idPrefix="run-mode"
      />
      <div role="tabpanel" id={`run-mode-panel-${mode}`} aria-labelledby={`run-mode-tab-${mode}`} className="flex flex-col gap-3">
        <BackendPicker
          backends={backends.data}
          mode={mode === "run" ? "single" : "multi"}
          value={mode === "run" ? backend : multi}
          onChange={((v: BackendId | BackendId[]) => {
            if (Array.isArray(v)) setPicked(v.slice(0, 4));
            else setBackend(v);
          }) as never}
          deviceId={deviceId}
          onDeviceChange={setDeviceId}
        />
        {mode === "compare" && !countOk && (
          <p className="text-meta text-ink-3">Pick 2 to 4 backends to compare.</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Shots" htmlFor="run-shots" hint="1 to 8192" error={shotsOk ? undefined : "Enter a whole number from 1 to 8192."}>
            <Input id="run-shots" inputMode="numeric" value={shots} onChange={(e) => setShots(e.target.value)} aria-invalid={!shotsOk} />
          </Field>
          <Field label="Seed (optional)" htmlFor="run-seed" error={seedOk ? undefined : "Seed must be a whole number."}>
            <Input id="run-seed" inputMode="numeric" value={seed} onChange={(e) => setSeed(e.target.value)} aria-invalid={!seedOk} />
          </Field>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="primary" icon="play" loading={busy} disabled={!canGo} onClick={go}>
            {mode === "run" ? "Run" : "Compare"}
          </Button>
          {busy && (
            <>
              <span className="font-mono text-meta tabular-nums text-ink-3" role="status">{elapsed}s</span>
              <Button size="sm" icon="stop" onClick={cancel}>Cancel</Button>
            </>
          )}
        </div>
        {isEmpty && <p className="text-meta text-ink-3">Add a gate to run the circuit.</p>}
      </div>

      {error && !UNREACHABLE.has(error.code) && (
        <ErrorState message={error.message} code={error.code} onRetry={canGo && error.code !== "QUOTA_EXCEEDED" ? go : undefined} />
      )}

      {!outcome && !error && !busy && (
        <EmptyState icon={<Icon name="flask" />} title="No run yet" description="Results from a shot-based run appear here." />
      )}

      {stale && (
        <p role="status" className="text-meta text-warning">
          Circuit changed, run again. The results below are from an earlier run.
        </p>
      )}

      {outcome && okResults.length > 0 && (
        <div className={`flex flex-col gap-2 ${stale ? "opacity-50" : ""}`}>
          <ProbabilityBars
            ariaLabel="Run outcome probabilities"
            series={okResults.map((r) => ({ id: r.backend, label: labelOf(r), values: valuesOf(r) }))}
          />
          {okResults.map((r) => (
            <Metadata key={r.backend} r={r} />
          ))}
        </div>
      )}

      {failed.map((f) => (
        <p key={f.backend} role="alert" className={`rounded-md ${stale ? "opacity-50" : ""} border border-negative/45 px-3 py-2 text-small text-negative`}>
          {f.backend}: {f.error.error} ({f.error.code})
        </p>
      ))}

      {outcome?.kind === "compare" && (
        <div className={`flex flex-col gap-2 ${stale ? "opacity-50" : ""}`}>
          <div className="flex items-center gap-2 text-small">
            <span className="text-small text-ink-2">Agreement</span>
            {outcome.data.agreement.maxTvd === null ? (
              <Badge>No exact probabilities to compare</Badge>
            ) : (
              <Badge tone={outcome.data.agreement.maxTvd <= 0.01 ? "success" : "warning"}>
                max TVD {outcome.data.agreement.maxTvd.toFixed(4)}
              </Badge>
            )}
          </div>
          {outcome.data.agreement.pairs.length > 0 && (
            <table className="w-full text-small">
              <thead>
                <tr className="text-left text-ink-2">
                  <th className="py-1 font-medium">Pair</th>
                  <th className="py-1 text-right font-medium">TVD</th>
                </tr>
              </thead>
              <tbody>
                {outcome.data.agreement.pairs.map((p) => (
                  <tr key={`${p.a}-${p.b}`} className="border-t border-line">
                    <td className="py-1">{p.a} vs {p.b}</td>
                    <td className="py-1 text-right font-mono tabular-nums">{p.tvd.toFixed(4)}</td>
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
