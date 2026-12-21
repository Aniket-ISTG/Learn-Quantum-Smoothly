import { columnLink, glyphFor } from "@/components/circuit-builder/notation-layout";
import { GATES } from "@/lib/circuit-builder/gates";
import { fromQuirkJson } from "@/lib/circuit-builder/quirk-json";
import type { CircuitState, Column, QuirkCircuit } from "@/lib/circuit-builder/types";

export type Tone = "ink" | "ink-2" | "accent";

export type Prim =
  | { k: "line"; x1: number; y1: number; x2: number; y2: number; tone: Tone; w: number; dash?: string }
  | {
      k: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      r: number;
      fill: "paper" | "card" | "ink" | "none";
      stroke: Tone | "line" | "none";
      dash?: string;
    }
  | { k: "circle"; cx: number; cy: number; r: number; fill: "ink" | "card" | "accent" | "none"; stroke: Tone | "none" }
  | { k: "text"; x: number; y: number; s: string; size: number; anchor: "start" | "middle" | "end"; tone: Tone | "card" }
  | { k: "path"; d: string; tone: Tone; w: number };

export interface FigureModel {
  width: number;
  height: number;
  prims: Prim[];
  cells: { col: number; wire: number; x: number; y: number; w: number; h: number }[];
}

export interface FigureOptions {
  wireLabels?: boolean;
  markers?: { col: number; wire: number; label: string }[];
}

/** Literal colours: exports cannot read CSS variables. Values are design.md. */
export const FIGURE_COLOURS: Record<"ink" | "ink-2" | "accent" | "paper" | "card" | "line", string> = {
  ink: "#1c1917",
  "ink-2": "#57534e",
  accent: "#1d4ed8",
  paper: "#fbfbf9",
  card: "#ffffff",
  line: "rgba(28,25,23,.14)",
};

const MARGIN = 16;
const WIRE_PITCH = 48;
const COL_PITCH = 56;
const BOX = 36;
const RADIUS = 4;
const STROKE = 1.5;
const DOT_R = 4;
const TARGET_R = 14;
const SWAP_ARM = 7;
const METER_W = 36;
const METER_H = 28;
const LABEL_SIZE = 13;
const ARG_SIZE = 9;
const WIRE_LABEL_W = 24;
const WIRE_LABEL_GAP = 8;
const CLASSICAL_GAP = 3;
const MARKER_R = 7;
const DASH = "4 3";
const MAX_ARG = 6;

function shortArg(arg: string): string {
  return arg.length > MAX_ARG ? arg.slice(0, MAX_ARG - 1) + "…" : arg;
}

function num(n: number): number {
  return Math.round(n * 100) / 100;
}

export function layoutFigure(c: CircuitState, o: FigureOptions = {}): FigureModel {
  const labels = o.wireLabels !== false;
  const x0 = MARGIN + (labels ? WIRE_LABEL_W + WIRE_LABEL_GAP : 0);
  const cols = c.columns.length;
  const runCols = Math.max(cols, 1);
  const wireY = (w: number) => MARGIN + BOX / 2 + w * WIRE_PITCH;
  const colX = (i: number) => x0 + i * COL_PITCH + COL_PITCH / 2;
  const width = Math.ceil(x0 + runCols * COL_PITCH + MARGIN);
  const height = Math.ceil(2 * MARGIN + BOX + Math.max(c.qubits - 1, 0) * WIRE_PITCH);
  const prims: Prim[] = [];
  const cells: FigureModel["cells"] = [];

  prims.push({ k: "rect", x: 0, y: 0, w: width, h: height, r: 0, fill: "paper", stroke: "none" });

  // First measure on each wire turns the rest of it into a classical wire.
  const measuredAt: (number | null)[] = Array(c.qubits).fill(null);
  c.columns.forEach((col, ci) => {
    col.forEach((g, w) => {
      if (g !== null && g.gate === "Measure" && w < c.qubits && measuredAt[w] === null) measuredAt[w] = ci;
    });
  });

  const wireEnd = x0 + runCols * COL_PITCH;
  for (let w = 0; w < c.qubits; w++) {
    const y = wireY(w);
    if (labels) {
      prims.push({ k: "text", x: x0 - WIRE_LABEL_GAP, y: y + 4.5, s: `q${w}`, size: LABEL_SIZE, anchor: "end", tone: "ink-2" });
    }
    const m = measuredAt[w];
    if (m === null) {
      prims.push({ k: "line", x1: x0, y1: y, x2: wireEnd, y2: y, tone: "ink", w: STROKE });
    } else {
      const cx = colX(m);
      prims.push({ k: "line", x1: x0, y1: y, x2: cx, y2: y, tone: "ink", w: STROKE });
      for (const dy of [-CLASSICAL_GAP / 2, CLASSICAL_GAP / 2]) {
        prims.push({ k: "line", x1: cx, y1: y + dy, x2: wireEnd, y2: y + dy, tone: "ink", w: STROKE });
      }
    }
  }

  const gateAt = (col: Column, w: number) => col[w] ?? null;

  c.columns.forEach((col, ci) => {
    const cx = colX(ci);
    for (let w = 0; w < c.qubits; w++) {
      const g = gateAt(col, w);
      cells.push({
        col: ci,
        wire: w,
        x: cx - COL_PITCH / 2,
        y: wireY(w) - WIRE_PITCH / 2,
        w: COL_PITCH,
        h: WIRE_PITCH * (g ? Math.max(g.span, 1) : 1),
      });
    }

    const link = columnLink(col);
    if (link !== null) {
      prims.push({ k: "line", x1: cx, y1: wireY(link.from), x2: cx, y2: wireY(Math.min(link.to, c.qubits - 1)), tone: "ink", w: 1 });
    }

    for (let w = 0; w < c.qubits; w++) {
      const g = gateAt(col, w);
      if (g === null) continue;
      const y = wireY(w);
      const def = GATES[g.gate];
      switch (glyphFor(g, col)) {
        case "control":
          prims.push({ k: "circle", cx, cy: y, r: DOT_R, fill: "ink", stroke: "ink" });
          break;
        case "anti-control":
          prims.push({ k: "circle", cx, cy: y, r: DOT_R, fill: "card", stroke: "ink" });
          break;
        case "target":
          prims.push({ k: "circle", cx, cy: y, r: TARGET_R, fill: "card", stroke: "ink" });
          prims.push({ k: "line", x1: cx - TARGET_R, y1: y, x2: cx + TARGET_R, y2: y, tone: "ink", w: STROKE });
          prims.push({ k: "line", x1: cx, y1: y - TARGET_R, x2: cx, y2: y + TARGET_R, tone: "ink", w: STROKE });
          break;
        case "swap":
          prims.push({ k: "line", x1: cx - SWAP_ARM, y1: y - SWAP_ARM, x2: cx + SWAP_ARM, y2: y + SWAP_ARM, tone: "ink", w: STROKE });
          prims.push({ k: "line", x1: cx - SWAP_ARM, y1: y + SWAP_ARM, x2: cx + SWAP_ARM, y2: y - SWAP_ARM, tone: "ink", w: STROKE });
          break;
        case "measure": {
          prims.push({ k: "rect", x: cx - METER_W / 2, y: y - METER_H / 2, w: METER_W, h: METER_H, r: RADIUS, fill: "card", stroke: "ink" });
          prims.push({ k: "path", d: `M${num(cx - 9)} ${num(y + 7)}A9 9 0 0 1 ${num(cx + 9)} ${num(y + 7)}`, tone: "ink", w: STROKE });
          prims.push({ k: "path", d: `M${num(cx)} ${num(y + 7)}L${num(cx + 6)} ${num(y - 6)}`, tone: "ink", w: STROKE });
          break;
        }
        default: {
          const display = glyphFor(g, col) === "display";
          const h = BOX + WIRE_PITCH * (Math.max(g.span, 1) - 1);
          const top = y - BOX / 2;
          const mid = top + h / 2;
          prims.push({
            k: "rect",
            x: cx - BOX / 2,
            y: top,
            w: BOX,
            h,
            r: RADIUS,
            fill: "card",
            stroke: "ink",
            ...(display ? { dash: DASH } : {}),
          });
          const size = def.label.length > 3 ? ARG_SIZE : LABEL_SIZE;
          const arg = g.arg ?? (def.param !== null ? def.defaultArg : undefined);
          const withArg = arg !== undefined && arg !== "" && h === BOX;
          prims.push({ k: "text", x: cx, y: num(mid + (withArg ? -1 : 4.5)), s: def.label, size, anchor: "middle", tone: "ink" });
          if (withArg) {
            prims.push({ k: "text", x: cx, y: num(mid + 11), s: shortArg(arg), size: ARG_SIZE, anchor: "middle", tone: "ink-2" });
          }
        }
      }
    }
  });

  for (const m of o.markers ?? []) {
    const cell = cells.find((cl) => cl.col === m.col && cl.wire === m.wire);
    if (!cell) continue;
    const mx = cell.x + cell.w - MARKER_R - 1;
    const my = cell.y + MARKER_R + 1;
    prims.push({ k: "circle", cx: mx, cy: my, r: MARKER_R, fill: "accent", stroke: "none" });
    prims.push({ k: "text", x: mx, y: my + 3, s: m.label, size: ARG_SIZE, anchor: "middle", tone: "card" });
  }

  return { width, height, prims, cells };
}

export function layoutQuirk(
  q: QuirkCircuit,
  qubits?: number,
  o?: FigureOptions,
): FigureModel | { error: string } {
  const r = fromQuirkJson(q);
  if (!r.ok) return { error: r.error };
  let c = r.circuit;
  if (qubits !== undefined && qubits > c.qubits) {
    const n = qubits;
    c = {
      qubits: n,
      init: [...c.init, ...Array(n - c.qubits).fill(0)],
      columns: c.columns.map((col) => [...col, ...Array(n - c.qubits).fill(null)]),
    };
  }
  return layoutFigure(c, o);
}
