"use client";

import type { BlochPanelProps } from "@/lib/circuit-builder/types";
import { BlochSphere } from "./bloch-sphere";

export function BlochPanel({ bloch, measuredWires }: BlochPanelProps) {
  return (
    <div className="flex flex-wrap gap-4">
      {bloch.map((vector, w) => (
        <BlochSphere
          key={w}
          vector={vector}
          size={120}
          label={`q${w}`}
          measured={measuredWires.includes(w)}
        />
      ))}
    </div>
  );
}
