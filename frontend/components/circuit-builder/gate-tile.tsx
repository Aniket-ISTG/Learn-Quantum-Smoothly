"use client";

import { FAMILY_CLASSES, GATES } from "@/lib/circuit-builder/gates";
import type { GateTileProps } from "@/lib/circuit-builder/types";

const TONE_CLASSES: Record<NonNullable<GateTileProps["tone"]>, string> = {
  idle: "",
  armed: "ring-2 ring-cyan-500",
  selected: "ring-2 ring-cyan-600 ring-offset-1",
  error: "ring-2 ring-red-400",
  ghost: "opacity-70 shadow-lg",
};

const TILE_PX = 40;
const CELL_PX = 56;

export function GateTile({ gate, span = 1, arg, tone = "idle" }: GateTileProps) {
  const def = GATES[gate];
  const height = TILE_PX + CELL_PX * (Math.max(span, 1) - 1);
  const title = arg ? `${def.title} (${arg})` : def.title;
  return (
    <span
      title={title}
      style={{ width: TILE_PX, height }}
      className={`inline-flex select-none items-center justify-center overflow-hidden rounded-lg border font-semibold ${
        def.label.length > 3 ? "px-0.5 text-[10px] tracking-tighter" : "text-sm"
      } ${FAMILY_CLASSES[def.family]} ${TONE_CLASSES[tone]}`}
    >
      {def.label}
    </span>
  );
}
