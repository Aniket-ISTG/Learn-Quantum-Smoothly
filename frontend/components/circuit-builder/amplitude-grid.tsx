"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Complex } from "@/lib/circuit-builder/types";
import { ampsLayout } from "./display-size";
import { phaseColor } from "./phase-color";

const INK = "rgba(28, 25, 23, 0.85)";
const GRID = "rgba(28, 25, 23, 0.12)";
const MIXED = "rgba(120, 113, 108, 0.45)";

function fmt(v: number): string {
  return (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3);
}

/**
 * Quirk-style amplitude display. Pure state: each basis state is a circle whose
 * area is its probability and a line pointing at its phase. Entangled with the
 * rest of the circuit: no amplitudes exist, so probabilities are drawn hatched.
 */
export function AmplitudeGrid({
  span,
  amplitudes,
  probabilities,
  pure,
}: {
  span: number;
  amplitudes: Complex[] | null;
  probabilities: number[] | null;
  pure: boolean | null;
}) {
  const { rows, cols, cell, width, height } = ampsLayout(span);
  const n = rows * cols;
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [hover, setHover] = useState<{ k: number; x: number; y: number } | null>(null);
  const hasAmps = pure === true && amplitudes !== null;
  const hasAny = hasAmps || probabilities !== null;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    for (let k = 0; k < n; k++) {
      const x = (k % cols) * cell;
      const y = Math.floor(k / cols) * cell;
      ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
    }
    if (!hasAny) return;

    const maxR = cell / 2 - Math.max(1.5, cell * 0.08);
    for (let k = 0; k < n; k++) {
      const cx = (k % cols) * cell + cell / 2;
      const cy = Math.floor(k / cols) * cell + cell / 2;
      if (hasAmps) {
        const [re, im] = amplitudes![k] ?? [0, 0];
        const mag = Math.hypot(re, im);
        if (mag < 1e-3) continue;
        const a = Math.atan2(im, re);
        ctx.fillStyle = phaseColor((a * 180) / Math.PI);
        ctx.beginPath();
        ctx.arc(cx, cy, maxR * mag, 0, Math.PI * 2);
        ctx.fill();
        if (cell >= 14) {
          ctx.strokeStyle = INK;
          ctx.lineWidth = cell >= 30 ? 1.5 : 1;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + maxR * Math.cos(a), cy - maxR * Math.sin(a));
          ctx.stroke();
        }
      } else {
        const p = probabilities![k] ?? 0;
        if (p < 1e-6) continue;
        ctx.strokeStyle = MIXED;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.arc(cx, cy, maxR * Math.sqrt(p), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(120, 113, 108, 0.18)";
        ctx.fill();
      }
    }
  }, [amplitudes, probabilities, hasAmps, hasAny, width, height, cell, cols, n]);

  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!hasAny || e.buttons !== 0) return setHover(null);
    const box = e.currentTarget.getBoundingClientRect();
    const c = Math.floor(((e.clientX - box.left) / box.width) * cols);
    const r = Math.floor(((e.clientY - box.top) / box.height) * rows);
    if (c < 0 || r < 0 || c >= cols || r >= rows) return setHover(null);
    setHover({ k: r * cols + c, x: e.clientX, y: e.clientY });
  };

  const label = (k: number) => k.toString(2).padStart(Math.max(1, span), "0");
  let tip: React.ReactNode = null;
  if (hover) {
    const p = probabilities?.[hover.k] ?? null;
    if (hasAmps) {
      const [re, im] = amplitudes![hover.k] ?? [0, 0];
      const sign = im < 0 && Math.abs(im) >= 5e-4 ? "−" : "+";
      tip = (
        <>
          <p>
            |{label(hover.k)}⟩ amplitude {fmt(re)} {sign} {fmt(Math.abs(im))}i
          </p>
          <p className="text-ink-3">
            |a| {fmt(Math.hypot(re, im))} · phase {Math.round((Math.atan2(im, re) * 180) / Math.PI)}° · P{" "}
            {fmt(Math.hypot(re, im) ** 2)}
          </p>
        </>
      );
    } else {
      tip = (
        <>
          <p>
            |{label(hover.k)}⟩ probability {p === null ? "—" : fmt(p)}
          </p>
          <p className="text-ink-3">Entangled with the rest of the circuit, so these qubits have no amplitudes of their own</p>
        </>
      );
    }
  }

  return (
    <span className="relative inline-flex flex-col items-center">
      <canvas
        ref={ref}
        role="img"
        aria-label={
          !hasAny ? "Amplitudes, no state yet" : hasAmps ? `Amplitudes of ${n} basis states` : "Entangled, showing probabilities"
        }
        style={{ width, height }}
        className={hasAny ? undefined : "opacity-40"}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      />
      {hasAny && !hasAmps && (
        <span className="pointer-events-none absolute bottom-0.5 right-1 font-mono text-meta leading-none text-ink-3">
          entangled
        </span>
      )}
      {tip && hover && typeof document !== "undefined"
        ? createPortal(
            <div
              role="tooltip"
              className="pointer-events-none fixed z-50 max-w-72 rounded-md border border-line bg-card px-2.5 py-1.5 font-mono text-meta tabular-nums text-ink shadow-float"
              style={{ left: hover.x + 14, top: hover.y + 14 }}
            >
              {tip}
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
