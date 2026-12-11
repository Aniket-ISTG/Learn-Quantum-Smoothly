"use client";

import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { MAX_COLUMNS } from "@/lib/circuit-builder/gates";
import { gateAt } from "@/lib/circuit-builder/state";
import type { CellRef, CircuitGridProps } from "@/lib/circuit-builder/types";
import { CELL_PX } from "./circuit-cell";
import { CircuitColumn, COLUMN_PX, columnWidth } from "./circuit-column";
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
  onCellResize,
  onCycleInit,
  onEscape,
}: CircuitGridProps) {
  const { qubits, columns } = circuit;
  // First measurement on each wire: from its centre on, the wire carries a classical bit.
  // Columns can be wider than COLUMN_PX (density displays), so positions are cumulative.
  const widths = columns.map((column) => columnWidth(column));
  const leftOf = (col: number) => widths.slice(0, col).reduce((a, b) => a + b, 0);
  const measuredFrom: (number | undefined)[] = Array.from({ length: qubits }, (_, wire) => {
    const col = columns.findIndex((column) => column[wire]?.gate === "Measure");
    return col < 0 ? undefined : leftOf(col) + widths[col] / 2;
  });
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
    LABEL_PX + leftOf(columns.length) + (colCount - columns.length) * COLUMN_PX + (isEmpty ? HINT_PX : COLUMN_PX / 2);

  return (
    <div>
      <div className="overflow-x-auto">
        <div
          data-circuit-grid=""
          role="group"
          aria-label={`Circuit, ${qubits} qubits`}
          className="p-2"
          onKeyDown={onKeyDown}
        >
          <div className="relative" style={{ minWidth }}>
            {drag?.over && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 border-y border-accent/20 bg-accent/5"
                style={{ top: drag.over.wire * CELL_PX, height: CELL_PX, left: 0 }}
              />
            )}
            {Array.from({ length: qubits }, (_, wire) => (
              <CircuitWire
                key={wire}
                wire={wire}
                measuredFrom={measuredFrom[wire]}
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
                  onResize={onCellResize}
                />
              ))}
              {isEmpty && (
                <p
                  className="pointer-events-none z-20 flex items-center pl-3 text-small text-ink-2"
                  style={{ width: HINT_PX }}
                >
                  Drag a gate onto a wire, or click a gate then a cell
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
      <p className="mt-2 text-meta text-ink-3">
        {qubits > 1
          ? `Basis states read q${qubits - 1}…q0, q0 is the rightmost bit`
          : "Basis states read q0, q0 is the only bit"}
      </p>
    </div>
  );
}
