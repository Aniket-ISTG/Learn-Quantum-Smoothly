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

export const COLUMN_PX = 64;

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
}: CircuitColumnProps) {
  const slots = slotsOf(column, qubits);
  const gates = slots.filter((s) => s.gate !== null);
  const links = gates.filter(
    (s) => s.gate?.gate === "Control" || s.gate?.gate === "AntiControl",
  ).length;
  const swaps = gates.filter((s) => s.gate?.gate === "Swap").length;
  const connector = links > 0 || swaps >= 2;
  let lineTop = 0;
  let lineHeight = 0;
  if (connector && gates.length > 0) {
    const first = gates[0];
    const last = gates[gates.length - 1];
    lineTop = first.wire * CELL_PX + CELL_PX / 2;
    lineHeight = (last.wire + last.span - 1 - first.wire) * CELL_PX;
  }
  const isAppend = column === undefined;
  const armedFrom = armed?.kind === "cell" ? armed.from : null;
  const dragFrom = drag?.payload.kind === "cell" ? drag.payload.from : null;

  return (
    <div
      className={`relative grid justify-center rounded-sm ${isAppend ? "border border-dashed border-line-strong" : ""}`}
      style={{
        width: COLUMN_PX,
        gridTemplateRows: `repeat(${qubits}, ${CELL_PX}px)`,
      }}
    >
      {connector && lineHeight > 0 && (
        <div
          aria-hidden="true"
          className="absolute left-1/2 z-0 w-0.5 -translate-x-1/2 bg-line-strong"
          style={{ top: lineTop, height: lineHeight }}
        />
      )}
      {slots.map((slot) => {
        const at: CellRef = { col, wire: slot.wire };
        return (
          <CircuitCell
            key={slot.wire}
            at={at}
            gate={slot.gate}
            display={displays.get(`${col}:${slot.wire}`) ?? null}
            tabIndex={same(focus, at) ? 0 : -1}
            selected={same(selected, at)}
            armed={same(armedFrom, at)}
            over={same(drag?.over, at)}
            error={same(errorCell, at)}
            dragging={same(dragFrom, at)}
            placing={armed !== null}
            buttonRef={cellRef(at)}
            sourceProps={sourceProps}
            onActivate={onActivate}
            onFocusCell={onFocusCell}
          />
        );
      })}
    </div>
  );
}
