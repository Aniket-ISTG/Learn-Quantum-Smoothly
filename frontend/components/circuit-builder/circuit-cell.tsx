"use client";

import type { Ref } from "react";
import { FAMILY_CLASSES, GATES } from "@/lib/circuit-builder/gates";
import type {
  CellRef,
  Display,
  DragPayload,
  GateSourceProps,
  PlacedGate,
} from "@/lib/circuit-builder/types";
import { DisplayReadout } from "./display-readout";
import { GateTile } from "./gate-tile";

export const CELL_PX = 56;

export interface CircuitCellProps {
  at: CellRef;
  /** The gate whose top cell this is, or null for an empty slot. */
  gate: PlacedGate | null;
  display: Display | null;
  tabIndex: 0 | -1;
  selected: boolean;
  armed: boolean;
  over: boolean;
  error: boolean;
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
  display,
  tabIndex,
  selected,
  armed,
  over,
  error,
  dragging,
  placing,
  buttonRef,
  sourceProps,
  onActivate,
  onFocusCell,
}: CircuitCellProps) {
  const span = gate ? Math.max(gate.span, 1) : 1;
  const def = gate ? GATES[gate.gate] : null;

  let state = "";
  if (error) state = "border border-danger";
  else if (over) state = "bg-accent/15 border border-accent";
  else if (armed) state = "bg-accent/10 border border-accent";
  else if (selected) state = "bg-accent/10";
  else if (!gate && placing) state = "hover:bg-accent/10";
  else if (!gate) state = "hover:bg-accent/5";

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
      className={`relative z-10 flex w-14 items-center justify-center rounded-sm ${state} ${dragging ? "opacity-40" : ""}`}
      style={{
        ...source?.style,
        gridRow: `${at.wire + 1} / span ${span}`,
        height: CELL_PX * span,
      }}
      onPointerDown={source?.onPointerDown}
      onPointerMove={source?.onPointerMove}
      onPointerUp={source?.onPointerUp}
      onPointerCancel={source?.onPointerCancel}
      onClickCapture={source?.onClickCapture}
      onDragStart={source?.onDragStart}
      onFocus={() => onFocusCell(at)}
      onClick={() => onActivate(at)}
    >
      {gate && def ? (
        def.family === "display" ? (
          <span
            title={def.title}
            style={{ width: 44, height: 44 + CELL_PX * (span - 1) }}
            className={`inline-flex select-none items-center justify-center overflow-hidden rounded-sm ${FAMILY_CLASSES.display}`}
          >
            <DisplayReadout gate={gate} display={display} />
          </span>
        ) : (
          <GateTile
            gate={gate.gate}
            span={span}
            arg={gate.arg}
            tone={error ? "error" : selected ? "selected" : "idle"}
          />
        )
      ) : null}
    </button>
  );
}
