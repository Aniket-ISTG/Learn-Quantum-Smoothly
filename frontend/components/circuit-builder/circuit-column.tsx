"use client";

import type { Ref } from "react";
import type {
  ArmedItem,
  CellRef,
  Column,
  Display,
  DragPayload,
  DragState,
  GateSourceProps,
  PlacedGate,
} from "@/lib/circuit-builder/types";
import { CELL_PX, CircuitCell } from "./circuit-cell";
import { displayWidth } from "./display-size";
import { LinkLine } from "./notation";
import { columnLink, glyphFor } from "./notation-layout";

export const COLUMN_PX = 64;

/** A column widens to fit a wide display (density matrix, amplitudes); otherwise it is COLUMN_PX. */
export function columnWidth(column: Column | undefined): number {
  let w = COLUMN_PX;
  for (const g of column ?? []) {
    const d = g ? displayWidth(g.gate, g.span) : null;
    if (d) w = Math.max(w, d + 18);
  }
  return w;
}

export interface CircuitColumnProps {
  col: number;
  /** Undefined for the dashed append column. */
  column: Column | undefined;
  qubits: number;
  focus: CellRef;
  selected: CellRef | null;
  armed: ArmedItem | null;
  drag: DragState | null;
  errorCell: CellRef | null;
  displays: Map<string, Display>;
  sourceProps: (payload: DragPayload) => GateSourceProps;
  cellRef: (at: CellRef) => Ref<HTMLButtonElement>;
  onActivate: (at: CellRef) => void;
  onFocusCell: (at: CellRef) => void;
  onResize?: (at: CellRef, span: number) => void;
}

interface Slot {
  wire: number;
  gate: PlacedGate | null;
  span: number;
}

function slotsOf(column: Column | undefined, qubits: number): Slot[] {
  const slots: Slot[] = [];
  let w = 0;
  while (w < qubits) {
    const gate = column?.[w] ?? null;
    const span = gate ? Math.max(1, Math.min(gate.span, qubits - w)) : 1;
    slots.push({ wire: w, gate, span });
    w += span;
  }
  return slots;
}

/** How many wires a gate at `wire` may cover before it reaches the next gate. */
function roomBelow(column: Column | undefined, wire: number, qubits: number): number {
  let w = wire + 1;
  while (w < qubits && !column?.[w]) w++;
  return w - wire;
}

const same = (a: CellRef | null | undefined, b: CellRef) =>
  a != null && a.col === b.col && a.wire === b.wire;

export function CircuitColumn({
  col,
  column,
  qubits,
  focus,
  selected,
  armed,
  drag,
  errorCell,
  displays,
  sourceProps,
  cellRef,
  onActivate,
  onFocusCell,
  onResize,
}: CircuitColumnProps) {
  const slots = slotsOf(column, qubits);
  const link = column ? columnLink(column) : null;
  const isAppend = column === undefined;
  const armedFrom = armed?.kind === "cell" ? armed.from : null;
  const dragFrom = drag?.payload.kind === "cell" ? drag.payload.from : null;
  const dragGate = drag
    ? drag.payload.kind === "palette"
      ? drag.payload.gate
      : drag.payload.gate.gate
    : null;
  const isDropColumn = drag?.over?.col === col;

  return (
    <div
      className={`relative grid justify-center rounded-sm transition-colors duration-150 ease-out ${isAppend ? "border border-dashed border-line-strong" : ""} ${isDropColumn ? "bg-accent/5" : ""}`}
      style={{
        width: columnWidth(column),
        gridTemplateRows: `repeat(${qubits}, ${CELL_PX}px)`,
      }}
    >
      {link && (
        <LinkLine
          top={link.from * CELL_PX + CELL_PX / 2}
          height={(link.to - link.from) * CELL_PX}
        />
      )}
      {slots.map((slot) => {
        const at: CellRef = { col, wire: slot.wire };
        return (
          <CircuitCell
            key={slot.wire}
            at={at}
            gate={slot.gate}
            glyph={slot.gate && column ? glyphFor(slot.gate, column) : "box"}
            display={displays.get(`${col}:${slot.wire}`) ?? null}
            tabIndex={same(focus, at) ? 0 : -1}
            selected={same(selected, at)}
            armed={same(armedFrom, at)}
            over={same(drag?.over, at)}
            preview={same(drag?.over, at) && !same(dragFrom, at) ? dragGate : null}
            error={same(errorCell, at)}
            dragging={same(dragFrom, at)}
            placing={armed !== null}
            buttonRef={cellRef(at)}
            sourceProps={sourceProps}
            onActivate={onActivate}
            onFocusCell={onFocusCell}
            maxSpan={slot.gate ? roomBelow(column, slot.wire, qubits) : undefined}
            onResize={onResize}
          />
        );
      })}
    </div>
  );
}
