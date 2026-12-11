"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FocusEvent, PointerEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import { GATES } from "@/lib/circuit-builder/gates";
import { GATE_BRIEFS } from "@/lib/circuit-builder/gate-briefs";
import type { GateKey } from "@/lib/circuit-builder/types";

const DELAY_MS = 350;
const WIDTH = 272;
const GAP = 8;

type Side = "right" | "below";

interface Anchor {
  left: number;
  top: number;
}

function place(rect: DOMRect, side: Side): Anchor {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = side === "right" ? rect.right + GAP : rect.left + rect.width / 2 - WIDTH / 2;
  let top = side === "right" ? rect.top : rect.bottom + GAP;
  left = Math.max(GAP, Math.min(left, vw - WIDTH - GAP));
  top = Math.max(GAP, Math.min(top, vh - 140));
  return { left, top };
}

export interface GateHintHandlers {
  onPointerEnter: (e: PointerEvent<HTMLElement>) => void;
  onPointerLeave: () => void;
  onPointerDown: () => void;
  onFocus: (e: FocusEvent<HTMLElement>) => void;
  onBlur: () => void;
}

/**
 * Hover and focus brief for one gate. Returns the handlers to spread on the
 * trigger and the card to render. Pressing hides it, so it never sits under a
 * drag. Pass `gate: null` to disable.
 */
export function useGateHint(
  gate: GateKey | null,
  opts: { side?: Side; arg?: string; span?: number; resizable?: boolean } = {},
): { hintHandlers: GateHintHandlers; hint: ReactNode } {
  const { side = "right", arg, span, resizable = false } = opts;
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const timer = useRef<number | null>(null);

  const clear = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const hide = useCallback(() => {
    clear();
    setAnchor(null);
  }, [clear]);
  const showFor = useCallback(
    (el: HTMLElement, delay: number) => {
      if (!gate) return;
      clear();
      timer.current = window.setTimeout(() => setAnchor(place(el.getBoundingClientRect(), side)), delay);
    },
    [gate, side, clear],
  );

  useEffect(() => {
    if (!anchor) return;
    const off = () => hide();
    window.addEventListener("scroll", off, true);
    window.addEventListener("resize", off);
    return () => {
      window.removeEventListener("scroll", off, true);
      window.removeEventListener("resize", off);
    };
  }, [anchor, hide]);
  useEffect(() => clear, [clear]);

  const hintHandlers: GateHintHandlers = {
    onPointerEnter: (e) => {
      if (e.buttons === 0) showFor(e.currentTarget, DELAY_MS);
    },
    onPointerLeave: hide,
    onPointerDown: hide,
    onFocus: (e) => {
      if (e.currentTarget.matches(":focus-visible")) showFor(e.currentTarget, 0);
    },
    onBlur: hide,
  };

  let hint: ReactNode = null;
  if (gate && anchor && typeof document !== "undefined") {
    const def = GATES[gate];
    const info = GATE_BRIEFS[gate];
    const canResize = def.maxSpan > def.minSpan;
    hint = createPortal(
      <div
        role="tooltip"
        className="pointer-events-none fixed z-50 rounded-md border border-line bg-card p-3 shadow-float enter"
        style={{ left: anchor.left, top: anchor.top, width: WIDTH }}
      >
        <p className="text-body font-medium text-ink">
          {def.title}
          {arg ? <span className="ml-1.5 font-mono text-small text-ink-2">({arg})</span> : null}
        </p>
        <p className="mt-1 text-small text-ink-2">{info.brief}</p>
        <p className="mt-2 font-mono text-meta text-ink-3">{info.effect}</p>
        {canResize && (
          <p className="mt-2 border-t border-line pt-2 text-meta text-ink-3">
            {span ? `Covers ${span} of ${def.minSpan}–${def.maxSpan} qubits` : `Covers ${def.minSpan}–${def.maxSpan} qubits`}
            {resizable ? ", drag its bottom edge to resize" : ", resize it on the circuit"}
          </p>
        )}
      </div>,
      document.body,
    );
  }
  return { hintHandlers, hint };
}

/** Calls every handler in order, skipping missing ones. */
export function chain<E>(...fns: (((e: E) => void) | undefined)[]): (e: E) => void {
  return (e: E) => {
    for (const fn of fns) fn?.(e);
  };
}
