"use client";

import { initLabel } from "@/lib/circuit-builder/gates";
import type { InitValue } from "@/lib/circuit-builder/types";
import { CELL_PX } from "./circuit-cell";

export const LABEL_PX = 96;

export interface CircuitWireProps {
  wire: number;
  init: InitValue;
  onCycleInit: (wire: number) => void;
}

export function CircuitWire({ wire, init, onCycleInit }: CircuitWireProps) {
  const label = initLabel(init);
  return (
    <div className="flex" style={{ height: CELL_PX }}>
      <div
        className="flex shrink-0 items-center gap-2 pr-2"
        style={{ width: LABEL_PX }}
      >
        <span className="font-mono text-[10px] tabular-nums text-fg-faint">q{wire}</span>
        <button
          type="button"
          title="Initial state. Click to cycle."
          aria-label={`q${wire} initial state ${label}. Activate to change.`}
          onClick={() => onCycleInit(wire)}
          className="rounded-sm border border-line bg-bg-raised px-2 py-1 font-mono text-caption text-accent hover:border-line-strong"
        >
          {label}
        </button>
      </div>
      <div className="relative flex-1">
        <div className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
      </div>
    </div>
  );
}
