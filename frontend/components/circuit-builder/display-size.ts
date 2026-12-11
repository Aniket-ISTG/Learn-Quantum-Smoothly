import type { GateKey } from "@/lib/circuit-builder/types";

/** Height of one wire row on the canvas; mirrors NOTATION.cell. */
export const ROW_PX = 56;

/** Side of the square density display for a gate covering `span` wires. */
export function densitySide(span: number): number {
  return Math.max(1, span) * ROW_PX - 8;
}

export interface AmpsLayout {
  rows: number;
  cols: number;
  cell: number;
  width: number;
  height: number;
}

/**
 * Grid for the amplitude display, as in Quirk: 2^ceil(n/2) columns by
 * 2^floor(n/2) rows, basis state k at (k mod cols, k div cols). Cells are at
 * most 40px and the grid at most 192px wide so a column stays readable.
 */
export function ampsLayout(span: number): AmpsLayout {
  const n = Math.max(1, span);
  const cols = 2 ** Math.ceil(n / 2);
  const rows = 2 ** Math.floor(n / 2);
  const cell = Math.max(6, Math.floor(Math.min(40, (n * ROW_PX - 8) / rows, 192 / cols)));
  return { rows, cols, cell, width: cols * cell, height: rows * cell };
}

/** Width a display gate needs inside its cell, or null for the standard 56px cell. */
export function displayWidth(gate: GateKey, span: number): number | null {
  if (gate === "Density") return densitySide(span);
  if (gate === "Amps") return ampsLayout(span).width;
  return null;
}
