import type { Column, PlacedGate } from "@/lib/circuit-builder/types";

export type Glyph =
  | "box"
  | "control"
  | "anti-control"
  | "target"
  | "swap"
  | "measure"
  | "display";

const DISPLAYS = ["Bloch", "Chance", "Amps", "Density"];

function isControl(gate: PlacedGate | null): boolean {
  return gate?.gate === "Control" || gate?.gate === "AntiControl";
}

export function glyphFor(gate: PlacedGate, column: Column): Glyph {
  switch (gate.gate) {
    case "Control":
      return "control";
    case "AntiControl":
      return "anti-control";
    case "Swap":
      return "swap";
    case "Measure":
      return "measure";
    case "X":
      return column.some(isControl) ? "target" : "box";
    default:
      return DISPLAYS.includes(gate.gate) ? "display" : "box";
  }
}

/** The vertical line joining a column's gates, as wire indexes, or null. */
export function columnLink(column: Column): { from: number; to: number } | null {
  let from = -1;
  let to = -1;
  let controls = 0;
  let swaps = 0;
  column.forEach((gate, wire) => {
    if (gate === null) return;
    if (from === -1) from = wire;
    to = Math.max(to, wire + Math.max(gate.span, 1) - 1);
    if (isControl(gate)) controls += 1;
    if (gate.gate === "Swap") swaps += 1;
  });
  if (from === -1 || (controls === 0 && swaps < 2)) return null;
  return { from, to };
}
