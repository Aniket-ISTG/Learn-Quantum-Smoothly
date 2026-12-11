"use client";

import { initLabel } from "@/lib/circuit-builder/gates";
import type { InitValue } from "@/lib/circuit-builder/types";
import { CELL_PX } from "./circuit-cell";
import { Wire } from "./notation";

export const LABEL_PX = 96;

export interface CircuitWireProps {
  wire: number;
  init: InitValue;
  onCycleInit: (wire: number) => void;
  /** Px from the start of the wire where a measurement sits; the wire is classical (doubled) after it. */
  measuredFrom?: number;
}

export function CircuitWire({ wire, init, onCycleInit, measuredFrom }: CircuitWireProps) {
  const label = initLabel(init);
  return (
    <div className="flex" style={{ height: CELL_PX }}>
      <div
        className="flex shrink-0 items-center gap-2 pr-2"
        style={{ width: LABEL_PX }}
      >
        <span className="w-6 font-mono text-meta tabular-nums text-ink-3">q{wire}</span>
        <button
          type="button"
          title="Initial state, click to cycle"
          aria-label={`q${wire} initial state ${label}. Activate to change.`}
          onClick={() => onCycleInit(wire)}
          className="h-6 rounded-sm px-1.5 font-mono text-small text-ink-2 transition-colors duration-150 ease-out hover:text-ink"
        >
          {label}
        </button>
      </div>
      <div className="relative flex-1">
        {measuredFrom === undefined ? (
          <Wire />
        ) : (
          <>
            <div
              aria-hidden="true"
              className="absolute left-0 top-1/2 h-px -translate-y-1/2 bg-ink/50"
              style={{ width: measuredFrom }}
            />
            <div
              aria-hidden="true"
              title="Classical bit after measurement"
              className="absolute right-0 top-1/2 h-1.5 -translate-y-1/2 border-y border-ink/50"
              style={{ left: measuredFrom }}
            />
          </>
        )}
      </div>
    </div>
  );
}
