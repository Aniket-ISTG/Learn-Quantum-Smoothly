"use client";

import type { ReactNode } from "react";
import type { GateKey, GateTileProps } from "@/lib/circuit-builder/types";
import { glyphFor } from "./notation-layout";
import type { Glyph } from "./notation-layout";
import { GateGlyph } from "./notation";

/**
 * The glyph a gate wears outside any column: Control, AntiControl, Swap and
 * Measure keep their own marks, displays show the display box, and everything
 * else (X included) is a box.
 */
export function paletteGlyph(gate: GateKey): Glyph {
  return glyphFor({ gate, span: 1 }, []);
}

export interface GateTileViewProps extends GateTileProps {
  /** Overrides the glyph. Defaults to `paletteGlyph(gate)`. */
  glyph?: Glyph;
  cellPx?: number;
  children?: ReactNode;
}

export function GateTile({
  gate,
  span = 1,
  arg,
  tone = "idle",
  glyph,
  cellPx,
  children,
}: GateTileViewProps) {
  return (
    <GateGlyph
      gate={gate}
      glyph={glyph ?? paletteGlyph(gate)}
      span={span}
      arg={arg}
      tone={tone}
      cellPx={cellPx}
    >
      {children}
    </GateGlyph>
  );
}
