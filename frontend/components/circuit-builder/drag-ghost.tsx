"use client";

import type { DragGhostProps } from "@/lib/circuit-builder/types";
import { GateTile } from "./gate-tile";

export function DragGhost({ drag }: DragGhostProps) {
  if (!drag) return null;
  const { payload } = drag;
  const tile =
    payload.kind === "palette" ? (
      <GateTile gate={payload.gate} tone="ghost" />
    ) : (
      <GateTile
        gate={payload.gate.gate}
        span={payload.gate.span}
        arg={payload.gate.arg}
        tone="ghost"
      />
    );
  return (
    <div
      className="pointer-events-none fixed z-50 flex min-h-10 min-w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
      style={{ left: drag.x, top: drag.y }}
    >
      {tile}
    </div>
  );
}
