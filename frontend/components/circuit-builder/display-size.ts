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

/** One decimal percent; nonzero values under 0.05% print as "<0.1%". */
export function formatPercent(p: number): string {
  if (!Number.isFinite(p) || p <= 0) return "0.0%";
  const v = p * 100;
  if (v < 0.05) return "<0.1%";
  return `${v.toFixed(1)}%`;
}

export interface ChanceLayout {
  mode: "box" | "rows" | "bars";
  rows: number;
  height: number;
  rowHeight: number;
  showPercent: boolean;
}

/**
 * Chance display: span 1 is a filled box, spans 2-3 one row per outcome,
 * wider spans bars only. The percent is dropped once a row is under 14px.
 */
export function chanceLayout(span: number): ChanceLayout {
  const n = Math.max(1, span);
  const rows = 2 ** n;
  const height = n * ROW_PX - 8;
  const rowHeight = height / rows;
  const mode = n === 1 ? "box" : n <= 3 ? "rows" : "bars";
  return { mode, rows, height, rowHeight, showPercent: mode === "box" || (mode === "rows" && rowHeight >= 14) };
}
