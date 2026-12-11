"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Complex } from "@/lib/circuit-builder/types";
import { densitySide } from "./display-size";

export { densitySide };


const INK = "rgba(28, 25, 23, 0.85)";
const GRID = "rgba(28, 25, 23, 0.10)";
const DIAG = "rgba(29, 78, 216, 0.06)";
const ACCENT = "rgba(29, 78, 216, 0.85)";

function fmt(v: number): string {
  const r = Math.abs(v) < 5e-4 ? 0 : v;
  return r.toFixed(3);
}

function complexText([re, im]: Complex): string {
  const sign = im < 0 && Math.abs(im) >= 5e-4 ? "−" : "+";
  return `${fmt(re)} ${sign} ${fmt(Math.abs(im))}i`;
}

/**
 * Quirk-style density matrix: an N×N grid where each entry ρᵢⱼ is a circle
 * whose area is |ρᵢⱼ| and a line from its centre pointing at arg(ρᵢⱼ).
 * Rows and columns are basis states in the same order as the results panel.
 */
export function DensityMatrixView({ rho, span, faded = false }: { rho: Complex[][] | null; span: number; faded?: boolean }) {
  const side = densitySide(span);
  const n = rho?.length ?? 2 ** Math.max(1, span);
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [hover, setHover] = useState<{ i: number; j: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(side * dpr);
    canvas.height = Math.round(side * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, side, side);
    const cell = side / n;

    // diagonal (populations) tint, then the grid
    ctx.fillStyle = DIAG;
    for (let k = 0; k < n; k++) ctx.fillRect(k * cell, k * cell, cell, cell);
    if (cell >= 4) {
      ctx.strokeStyle = GRID;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 1; k < n; k++) {
        const p = Math.round(k * cell) + 0.5;
        ctx.moveTo(p, 0);
        ctx.lineTo(p, side);
        ctx.moveTo(0, p);
        ctx.lineTo(side, p);
      }
      ctx.stroke();
    }
    if (!rho) return;

    const maxR = cell / 2 - Math.min(1.5, cell * 0.08);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const [re, im] = rho[i]?.[j] ?? [0, 0];
        const mag = Math.hypot(re, im);
        if (mag < 1e-4) continue;
        const cx = (j + 0.5) * cell;
        const cy = (i + 0.5) * cell;
        const r = maxR * Math.sqrt(Math.min(1, mag));
        ctx.fillStyle = ACCENT;
        if (cell < 4) {
          ctx.globalAlpha = Math.min(1, mag * 1.5);
          ctx.fillRect(j * cell, i * cell, cell, cell);
          ctx.globalAlpha = 1;
          continue;
        }
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        if (cell >= 10 && mag > 0.01) {
          const a = Math.atan2(im, re);
          ctx.strokeStyle = INK;
          ctx.lineWidth = cell >= 24 ? 1.5 : 1;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + maxR * Math.cos(a), cy - maxR * Math.sin(a));
          ctx.stroke();
        }
      }
    }
  }, [rho, side, n]);

  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!rho || e.buttons !== 0) return setHover(null);
    const box = e.currentTarget.getBoundingClientRect();
    const j = Math.floor(((e.clientX - box.left) / box.width) * n);
    const i = Math.floor(((e.clientY - box.top) / box.height) * n);
    if (i < 0 || j < 0 || i >= n || j >= n) return setHover(null);
    setHover({ i, j, x: e.clientX, y: e.clientY });
  };

  const label = (k: number) => k.toString(2).padStart(Math.log2(n), "0");
  const entry = hover && rho ? rho[hover.i]?.[hover.j] : null;

  return (
    <>
      <canvas
        ref={ref}
        role="img"
        aria-label={rho ? `Density matrix, ${n} by ${n}` : "Density matrix, no state yet"}
        style={{ width: side, height: side }}
        className={faded ? "opacity-40" : undefined}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      />
      {hover && entry && typeof document !== "undefined"
        ? createPortal(
            <div
              role="tooltip"
              className="pointer-events-none fixed z-50 rounded-md border border-line bg-card px-2.5 py-1.5 font-mono text-meta tabular-nums text-ink shadow-float"
              style={{ left: hover.x + 14, top: hover.y + 14 }}
            >
              <p>
                ρ(|{label(hover.i)}⟩, |{label(hover.j)}⟩) = {complexText(entry)}
              </p>
              <p className="text-ink-3">
                |ρ| {fmt(Math.hypot(entry[0], entry[1]))} · phase {Math.round((Math.atan2(entry[1], entry[0]) * 180) / Math.PI)}°
                {hover.i === hover.j ? " · population" : " · coherence"}
              </p>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
