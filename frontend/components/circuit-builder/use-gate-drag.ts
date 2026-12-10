"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MouseEvent, PointerEvent } from "react";
import type {
  CellRef,
  DragPayload,
  DragState,
  GateSourceProps,
} from "@/lib/circuit-builder/types";

const DRAG_THRESHOLD_PX = 4;

interface Session {
  payload: DragPayload;
  pointerId: number;
  startX: number;
  startY: number;
  active: boolean;
}

interface UseGateDragOptions {
  onDrop: (payload: DragPayload, over: CellRef | null, overGrid: boolean) => void;
}

interface UseGateDragResult {
  drag: DragState | null;
  sourceProps: (payload: DragPayload) => GateSourceProps;
}

function hitTest(x: number, y: number): { over: CellRef | null; overGrid: boolean } {
  const el = document.elementFromPoint(x, y);
  if (!el) return { over: null, overGrid: false };
  const overGrid = el.closest("[data-circuit-grid]") !== null;
  const cell = el.closest<HTMLElement>("[data-cell-col]");
  if (!cell) return { over: null, overGrid };
  const col = Number(cell.dataset.cellCol);
  const wire = Number(cell.dataset.cellWire);
  if (!Number.isInteger(col) || !Number.isInteger(wire)) return { over: null, overGrid };
  return { over: { col, wire }, overGrid };
}

export function useGateDrag({ onDrop }: UseGateDragOptions): UseGateDragResult {
  const [drag, setDrag] = useState<DragState | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const suppressClickRef = useRef(false);
  const onDropRef = useRef(onDrop);

  useEffect(() => {
    onDropRef.current = onDrop;
  }, [onDrop]);

  const dragging = drag !== null;

  const cancel = useCallback(() => {
    sessionRef.current = null;
    setDrag(null);
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dragging, cancel]);

  const sourceProps = useCallback(
    (payload: DragPayload): GateSourceProps => ({
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0 || !e.isPrimary) return;
        suppressClickRef.current = false;
        sessionRef.current = {
          payload,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          active: false,
        };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Pointer no longer active; drag continues without capture.
        }
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const s = sessionRef.current;
        if (!s || s.pointerId !== e.pointerId) return;
        if (e.buttons === 0) {
          cancel();
          return;
        }
        if (!s.active) {
          const dx = e.clientX - s.startX;
          const dy = e.clientY - s.startY;
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
          s.active = true;
        }
        const { over, overGrid } = hitTest(e.clientX, e.clientY);
        setDrag({ payload: s.payload, x: e.clientX, y: e.clientY, over, overGrid });
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        const s = sessionRef.current;
        if (!s || s.pointerId !== e.pointerId) return;
        sessionRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        if (!s.active) return;
        suppressClickRef.current = true;
        const { over, overGrid } = hitTest(e.clientX, e.clientY);
        setDrag(null);
        onDropRef.current(s.payload, over, overGrid);
      },
      onPointerCancel: (e: PointerEvent<HTMLElement>) => {
        const s = sessionRef.current;
        if (!s || s.pointerId !== e.pointerId) return;
        if (s.active) suppressClickRef.current = true;
        cancel();
      },
      onClickCapture: (e: MouseEvent<HTMLElement>) => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      },
      onDragStart: (e) => e.preventDefault(),
      style: { touchAction: "none" },
    }),
    [cancel],
  );

  return { drag, sourceProps };
}
