"use client";

import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, Ref } from "react";
import { GATES } from "@/lib/circuit-builder/gates";
import type {
  CellRef,
  Display,
  DragPayload,
  GateKey,
  GateSourceProps,
  PlacedGate,
} from "@/lib/circuit-builder/types";
import { displayWidth } from "./display-size";
import { DisplayReadout } from "./display-readout";
import { chain, useGateHint } from "./gate-hint";
import { paletteGlyph } from "./gate-tile";
import { GateGlyph } from "./notation";
import type { Glyph } from "./notation-layout";

export const CELL_PX = 56;

export interface CircuitCellProps {
  at: CellRef;
  /** The gate whose top cell this is, or null for an empty slot. */
  gate: PlacedGate | null;
  /** How the gate is drawn in its column. Ignored for an empty slot. */
  glyph: Glyph;
  display: Display | null;
  tabIndex: 0 | -1;
  selected: boolean;
  armed: boolean;
  over: boolean;
  /** The gate being dragged over this cell, drawn faded as a landing preview. */
  preview?: GateKey | null;
  error: boolean;
  /** Largest span this gate may grow to without covering another gate. */
  maxSpan?: number;
  /** Commit a new span after the bottom-edge resize drag. */
  onResize?: (at: CellRef, span: number) => void;
  /** This cell is the source of the drag in progress. */
  dragging: boolean;
  /** Something is armed, so empty cells are click targets. */
  placing: boolean;
  buttonRef: Ref<HTMLButtonElement>;
  sourceProps: (payload: DragPayload) => GateSourceProps;
  onActivate: (at: CellRef) => void;
  onFocusCell: (at: CellRef) => void;
}

function describe(gate: PlacedGate | null): string {
  if (!gate) return "empty";
  const title = GATES[gate.gate].title;
  return gate.arg ? `${title} (${gate.arg})` : title;
}

export function CircuitCell({
  at,
  gate,
  glyph,
  display,
  tabIndex,
  selected,
  armed,
  over,
  preview = null,
  error,
  maxSpan,
  onResize,
  dragging,
  placing,
  buttonRef,
  sourceProps,
  onActivate,
  onFocusCell,
}: CircuitCellProps) {
  const span = gate ? Math.max(gate.span, 1) : 1;
  const def = gate ? GATES[gate.gate] : null;
  const canResize = !!def && !!onResize && def.maxSpan > def.minSpan && (maxSpan ?? span) >= def.minSpan;
  const [resizeSpan, setResizeSpan] = useState<number | null>(null);
  const topRef = useRef(0);
  const shown = resizeSpan ?? span;
  const wide = gate ? displayWidth(gate.gate, shown) : null;
  // The density matrix has its own per-entry hover readout, so it skips the gate brief once it has data.
  const hintGate = gate && resizeSpan === null && !((gate.gate === "Density" && display?.density) || (gate.gate === "Amps" && display?.probabilities)) ? gate.gate : null;
  const { hintHandlers, hint } = useGateHint(hintGate, {
    side: "below",
    arg: gate?.arg,
    span,
    resizable: canResize,
  });

  const spanAt = (clientY: number) => {
    const lo = def ? def.minSpan : 1;
    const hi = Math.max(lo, maxSpan ?? span);
    return Math.min(hi, Math.max(lo, Math.round((clientY - topRef.current) / CELL_PX)));
  };
  const onHandleDown = (e: ReactPointerEvent<HTMLSpanElement>) => {
    e.stopPropagation();
    e.preventDefault();
    hintHandlers.onPointerDown();
    const button = e.currentTarget.parentElement;
    topRef.current = button ? button.getBoundingClientRect().top : 0;
    e.currentTarget.setPointerCapture(e.pointerId);
    setResizeSpan(span);
  };
  const onHandleMove = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (resizeSpan === null) return;
    e.stopPropagation();
    const next = spanAt(e.clientY);
    if (next !== resizeSpan) setResizeSpan(next);
  };
  const onHandleUp = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (resizeSpan === null) return;
    e.stopPropagation();
    const next = resizeSpan;
    setResizeSpan(null);
    if (next !== span) onResize?.(at, next);
  };

  let state = "";
  if (error && !gate) state = "outline-1 outline-negative";
  else if (over) state = "bg-accent-soft outline-2 outline-dashed outline-accent -outline-offset-2";
  else if (armed) state = "bg-accent-soft outline-1 outline-accent";
  else if (!gate && placing) state = "hover:bg-accent-soft";
  else if (!gate) state = "hover:bg-ink/5";

  const tone = error ? "error" : selected ? "selected" : "idle";

  const source = gate ? sourceProps({ kind: "cell", from: at, gate }) : null;

  return (
    <button
      ref={buttonRef}
      type="button"
      tabIndex={tabIndex}
      data-cell-col={at.col}
      data-cell-wire={at.wire}
      aria-label={`q${at.wire}, column ${at.col + 1}: ${describe(gate)}`}
      aria-pressed={gate ? selected : undefined}
      className={`relative flex ${wide ? "" : "w-14"} items-center justify-center rounded-sm transition-[height,background-color,outline-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${resizeSpan !== null ? "z-30" : "z-10"} ${gate ? "group cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${state} ${dragging ? "opacity-40" : ""}`}
      style={{
        ...source?.style,
        gridRow: `${at.wire + 1} / span ${shown}`,
        height: CELL_PX * shown,
        width: wide ? wide + 10 : undefined,
      }}
      onPointerDown={chain(hintHandlers.onPointerDown, source?.onPointerDown)}
      onPointerEnter={hintHandlers.onPointerEnter}
      onPointerLeave={hintHandlers.onPointerLeave}
      onBlur={hintHandlers.onBlur}
      onPointerMove={source?.onPointerMove}
      onPointerUp={source?.onPointerUp}
      onPointerCancel={source?.onPointerCancel}
      onClickCapture={source?.onClickCapture}
      onDragStart={source?.onDragStart}
      onFocus={(e) => {
        hintHandlers.onFocus(e);
        onFocusCell(at);
      }}
      onClick={() => onActivate(at)}
    >
      {gate ? (
        <GateGlyph
          gate={gate.gate}
          glyph={glyph}
          span={shown}
          arg={gate.arg}
          tone={tone}
          cellPx={CELL_PX}
        >
          {glyph === "display" ? <DisplayReadout gate={gate} display={display} /> : undefined}
        </GateGlyph>
      ) : preview ? (
        <span className="pointer-events-none opacity-50" aria-hidden="true">
          <GateGlyph gate={preview} glyph={paletteGlyph(preview)} tone="armed" cellPx={CELL_PX} />
        </span>
      ) : null}
      {canResize && (
        <span
          aria-hidden="true"
          title="Drag to resize"
          className={`absolute inset-x-3 bottom-0 flex h-3 cursor-ns-resize items-end justify-center pb-0.5 transition-opacity duration-150 ease-out ${resizeSpan !== null ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={() => setResizeSpan(null)}
          onClick={(e) => e.stopPropagation()}
        >
          <span className="h-1 w-6 rounded-full bg-accent" />
        </span>
      )}
      {resizeSpan !== null && (
        <span className="pointer-events-none absolute -right-1 top-1 translate-x-full rounded-sm bg-ink px-1.5 py-0.5 font-mono text-meta text-card">
          {resizeSpan} qubit{resizeSpan > 1 ? "s" : ""}
        </span>
      )}
      {hint}
    </button>
  );
}
