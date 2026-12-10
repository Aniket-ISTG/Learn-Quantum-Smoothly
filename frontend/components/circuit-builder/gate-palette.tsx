"use client";

import { PALETTE_GROUPS } from "@/lib/circuit-builder/gates";
import type { GatePaletteProps } from "@/lib/circuit-builder/types";
import { GateTile } from "./gate-tile";

export function GatePalette({ armed, sourceProps, onArm }: GatePaletteProps) {
  const armedGate = armed?.kind === "palette" ? armed.gate : null;
  return (
    <div className="space-y-4">
      {PALETTE_GROUPS.map((group) => (
        <div key={group.title}>
          <p className="mb-2 text-xs font-bold uppercase tracking-[.2em] text-cyan-600">
            {group.title}
          </p>
          <div className="flex flex-wrap gap-2">
            {group.gates.map((gate) => (
              <button
                key={gate}
                type="button"
                aria-pressed={armedGate === gate}
                className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                {...sourceProps({ kind: "palette", gate })}
                onClick={() => onArm(gate)}
              >
                <GateTile gate={gate} tone={armedGate === gate ? "armed" : "idle"} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
