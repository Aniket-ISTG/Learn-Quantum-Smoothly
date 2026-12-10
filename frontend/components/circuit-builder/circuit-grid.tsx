"use client";

import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { MAX_COLUMNS } from "@/lib/circuit-builder/gates";
import { gateAt } from "@/lib/circuit-builder/state";
import type { CellRef, CircuitGridProps } from "@/lib/circuit-builder/types";
import { CELL_PX } from "./circuit-cell";
import { CircuitColumn, COLUMN_PX } from "./circuit-column";
import { CircuitWire, LABEL_PX } from "./circuit-wire";

const HINT_PX = 280;

const cellKey = (at: CellRef) => `${at.col}:${at.wire}`;

export function CircuitGrid({
  circuit,
  selected,
  armed,
  drag,
  sourceProps,
  displays,
  errorCell,
  onCellActivate,
  onCellDelete,
  onCycleInit,
  onEscape,
}: CircuitGridProps) {
  const { qubits, columns } = circuit;
  const hasAppend = columns.length < MAX_COLUMNS;
  const colCount = columns.length + (hasAppend ? 1 : 0);
  const isEmpty = !columns.some((c) => c.some((g) => g !== null));

  // Roving focus lives in state; refs are only touched inside handlers.
  const [focusRaw, setFocusRaw] = useState<CellRef>({ col: 0, wire: 0 });
  const cellRefs = useRef(new Map<string, HTMLButtonElement>());

  const clamped: CellRef = {
    col: Math.min(Math.max(focusRaw.col, 0), colCount - 1),
    wire: Math.min(Math.max(focusRaw.wire, 0), qubits - 1),
  };
  // A cell covered by a multi-wire gate resolves to that gate's top cell.
  const focus = gateAt(circuit, clamped)?.top ?? clamped;

  const displayMap = useMemo(() => {
    const map = new Map<string, NonNullable<typeof displays>[number]>();
    for (const d of displays ?? []) map.set(`${d.col}:${d.wire}`, d);
    return map;
  }, [displays]);

  const cellRef = (at: CellRef) => (el: HTMLButtonElement | null) => {
    const key = cellKey(at);
    if (el) cellRefs.current.set(key, el);
    else cellRefs.current.delete(key);
  };

  const moveFocus = (target: CellRef) => {
    const to: CellRef = {
      col: Math.min(Math.max(target.col, 0), colCount - 1),
      wire: Math.min(Math.max(target.wire, 0), qubits - 1),
    };
    const top = gateAt(circuit, to)?.top ?? to;
    setFocusRaw(top);
    cellRefs.current.get(cellKey(top))?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (!(e.target as HTMLElement).closest("[data-cell-col]")) return;
    switch (e.key) {
      case "ArrowLeft":
        e.preventDefault();
        moveFocus({ col: focus.col - 1, wire: focus.wire });
        break;
      case "ArrowRight":
        e.preventDefault();
        moveFocus({ col: focus.col + 1, wire: focus.wire });
        break;
      case "ArrowUp":
        e.preventDefault();
        moveFocus({ col: focus.col, wire: focus.wire - 1 });
        break;
      case "ArrowDown": {
        e.preventDefault();
        const span = gateAt(circuit, focus)?.gate.span ?? 1;
        moveFocus({ col: focus.col, wire: focus.wire + Math.max(span, 1) });
        break;
      }
      case "Delete":
      case "Backspace":
        e.preventDefault();
        if (gateAt(circuit, focus)) onCellDelete(focus);
        break;
      case "Escape":
        onEscape();
        break;
    }
  };

  const minWidth =
    LABEL_PX + colCount * COLUMN_PX + (isEmpty ? HINT_PX : COLUMN_PX / 2);

  return (
    <div>
      <div className="overflow-x-auto rounded-md border border-line bg-bg-sunken bg-grid">
        <div
          data-circuit-grid=""
          role="group"
          aria-label={`Circuit, ${qubits} qubits`}
          className="p-2"
          onKeyDown={onKeyDown}
        >
          <div className="relative" style={{ minWidth }}>
            {Array.from({ length: qubits }, (_, wire) => (
              <CircuitWire
                key={wire}
                wire={wire}
                init={circuit.init[wire] ?? 0}
                onCycleInit={onCycleInit}
              />
            ))}
            <div
              className="absolute top-0 flex"
              style={{ left: LABEL_PX, height: qubits * CELL_PX }}
            >
              {Array.from({ length: colCount }, (_, col) => (
                <CircuitColumn
                  key={col}
                  col={col}
                  column={columns[col]}
                  qubits={qubits}
                  focus={focus}
                  selected={selected}
                  armed={armed}
                  drag={drag}
                  errorCell={errorCell}
                  displays={displayMap}
                  sourceProps={sourceProps}
                  cellRef={cellRef}
                  onActivate={onCellActivate}
                  onFocusCell={setFocusRaw}
                />
              ))}
              {isEmpty && (
                <p
                  className="pointer-events-none z-20 flex items-center pl-3 text-caption text-fg-faint"
                  style={{ width: HINT_PX }}
                >
                  Drag a gate onto a wire, or click a gate then a cell
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
      <p className="mt-2 text-caption text-fg-faint">
        {qubits > 1
          ? `Basis states read q${qubits - 1}…q0; q0 is the rightmost bit.`
          : "Basis states read q0; q0 is the only bit."}
      </p>
    </div>
  );
}
