"use client";

import type { BlochPanelProps } from "@/lib/circuit-builder/types";
import { BlochSphere } from "./bloch-sphere";

export function BlochPanel({ bloch, measuredWires }: BlochPanelProps) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] justify-items-center gap-3">
      {bloch.map((vector, w) => (
        <BlochSphere
          key={w}
          vector={vector}
          size={96}
          label={`q${w}`}
          measured={measuredWires.includes(w)}
        />
      ))}
    </div>
  );
}
