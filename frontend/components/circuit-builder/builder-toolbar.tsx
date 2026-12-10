"use client";

import { useState } from "react";
import { MAX_QUBITS, MIN_QUBITS } from "@/lib/circuit-builder/gates";
import type { BuilderToolbarProps, SimulationStatus } from "@/lib/circuit-builder/types";
import { JsonPanel } from "./json-panel";

const BTN = "btn-secondary !text-xs !px-3 !py-2 disabled:cursor-not-allowed disabled:opacity-50";

function chipFor(status: SimulationStatus, hasGates: boolean) {
  if (status === "loading") return { text: "Simulating…", cls: "border-cyan-200 bg-cyan-50 text-cyan-700" };
  if (status === "error") return { text: "Error", cls: "border-red-200 bg-red-50 text-red-700" };
  if (status === "success") return { text: "Up to date", cls: "border-cyan-200 bg-cyan-50 text-cyan-700" };
  return {
    text: hasGates ? "Up to date" : "Empty circuit",
    cls: "border-slate-300 bg-white text-slate-600",
  };
}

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
  const chip = chipFor(status, hasGates);

  const toggle = (mode: "export" | "import") => setPanel((p) => (p === mode ? null : mode));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={BTN} disabled={!canUndo} onClick={onUndo}>
          Undo
        </button>
        <button type="button" className={BTN} disabled={!canRedo} onClick={onRedo}>
          Redo
        </button>
        <span aria-hidden className="mx-1 h-5 w-px bg-slate-300" />
        <button type="button" className={BTN} disabled={!hasGates} onClick={onClear}>
          Clear
        </button>
        <span aria-hidden className="mx-1 h-5 w-px bg-slate-300" />
        <div className="flex items-center gap-2" role="group" aria-label="Qubit count">
          <button
            type="button"
            className={BTN}
            disabled={qubits <= MIN_QUBITS}
            onClick={onRemoveQubit}
            aria-label="Remove qubit"
          >
            −
          </button>
          <span className="font-mono text-xs text-slate-700">
            {qubits} {qubits === 1 ? "qubit" : "qubits"}
          </span>
          <button
            type="button"
            className={BTN}
            disabled={qubits >= MAX_QUBITS}
            onClick={onAddQubit}
            aria-label="Add qubit"
          >
            +
          </button>
          <span className="font-mono text-[10px] text-cyan-600">up to {MAX_QUBITS}</span>
        </div>
        <span aria-hidden className="mx-1 h-5 w-px bg-slate-300" />
        <button type="button" className={BTN} aria-pressed={panel === "export"} onClick={() => toggle("export")}>
          Export
        </button>
        <button type="button" className={BTN} aria-pressed={panel === "import"} onClick={() => toggle("import")}>
          Import
        </button>
        <span
          role="status"
          className={`ml-auto rounded-full border px-3 py-1 text-xs font-semibold ${chip.cls}`}
        >
          {chip.text}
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
