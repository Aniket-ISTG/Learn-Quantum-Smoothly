"use client";

import { useState } from "react";
import { MAX_QUBITS, MIN_QUBITS } from "@/lib/circuit-builder/gates";
import type { BuilderToolbarProps, SimulationStatus } from "@/lib/circuit-builder/types";
import { Button } from "@/components/ui/button";
import { JsonPanel } from "./json-panel";

function statusFor(status: SimulationStatus, hasGates: boolean) {
  if (status === "loading") return { text: "Simulating", className: "text-accent-ink" };
  if (status === "error") return { text: "Error", className: "text-negative" };
  if (status === "success") return { text: "Up to date", className: "text-ink-2" };
  return {
    text: hasGates ? "Up to date" : "Empty circuit",
    className: "text-ink-3",
  };
}

const SEP = <span aria-hidden className="mx-1 h-5 w-px bg-line-strong" />;

export function BuilderToolbar({
  canUndo,
  canRedo,
  qubits,
  hasGates,
  status,
  exportText,
  onUndo,
  onRedo,
  onClear,
  onAddQubit,
  onRemoveQubit,
  onImport,
}: BuilderToolbarProps) {
  const [panel, setPanel] = useState<"export" | "import" | null>(null);
  const state = statusFor(status, hasGates);

  const toggle = (mode: "export" | "import") => setPanel((p) => (p === mode ? null : mode));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!canUndo} onClick={onUndo}>
          Undo
        </Button>
        <Button size="sm" disabled={!canRedo} onClick={onRedo}>
          Redo
        </Button>
        {SEP}
        <Button size="sm" disabled={!hasGates} onClick={onClear}>
          Clear
        </Button>
        {SEP}
        <div className="flex items-center gap-2" role="group" aria-label="Qubit count">
          <Button
            size="sm"
            disabled={qubits <= MIN_QUBITS}
            onClick={onRemoveQubit}
            aria-label="Remove qubit"
          >
            −
          </Button>
          <span className="font-mono text-small tabular-nums text-ink">
            {qubits} {qubits === 1 ? "qubit" : "qubits"}
          </span>
          <Button
            size="sm"
            disabled={qubits >= MAX_QUBITS}
            onClick={onAddQubit}
            aria-label="Add qubit"
          >
            +
          </Button>
          <span className="font-mono text-meta tabular-nums text-ink-3">up to {MAX_QUBITS}</span>
        </div>
        {SEP}
        <Button size="sm" aria-pressed={panel === "export"} onClick={() => toggle("export")}>
          Export
        </Button>
        <Button size="sm" aria-pressed={panel === "import"} onClick={() => toggle("import")}>
          Import
        </Button>
        <span role="status" className={`ml-auto font-mono text-meta tabular-nums ${state.className}`}>
          {state.text}
        </span>
      </div>
      {panel && (
        <JsonPanel
          key={panel}
          mode={panel}
          exportText={exportText}
          onImport={onImport}
          onClose={() => setPanel(null)}
        />
      )}
    </div>
  );
}
