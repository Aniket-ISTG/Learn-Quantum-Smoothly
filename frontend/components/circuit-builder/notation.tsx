import type { ReactNode } from "react";
import { FAMILY_CLASSES, GATES } from "@/lib/circuit-builder/gates";
import type { GateKey, GateTileProps } from "@/lib/circuit-builder/types";
import { ampsLayout } from "./display-size";
import type { Glyph } from "./notation-layout";

export const NOTATION = {
  box: 40,
  cell: 56,
  column: 64,
  dot: 10,
  target: 24,
  swap: 14,
} as const;

type Tone = NonNullable<GateTileProps["tone"]>;

export interface GateGlyphProps {
  gate: GateKey;
  glyph: Glyph;
  span?: number;
  arg?: string;
  tone?: Tone;
  cellPx?: number;
  /** The readout shown inside display boxes. */
  children?: ReactNode;
}

const BOX_TONES: Record<Tone, string> = {
  idle: "text-ink",
  armed: "text-ink border-accent",
  selected: "text-ink outline-2 outline-accent outline-offset-2",
  error: "border-negative text-negative",
  ghost: "text-ink opacity-80 shadow-float",
};

const MARK_TONES: Record<Tone, string> = {
  idle: "text-ink transition-colors duration-150 ease-out group-hover:text-accent",
  armed: "text-accent",
  selected: "text-ink outline-2 outline-accent outline-offset-2",
  error: "text-negative",
  ghost: "text-ink opacity-80 shadow-float",
};

function titleOf(gate: GateKey, arg: string | undefined): string {
  const title = GATES[gate].title;
  return arg ? `${title} (${arg})` : title;
}

export function GateGlyph({
  gate,
  glyph,
  span = 1,
  arg,
  tone = "idle",
  cellPx = NOTATION.cell,
  children,
}: GateGlyphProps) {
  const def = GATES[gate];
  const title = titleOf(gate, arg);

  if (glyph === "display" && gate === "Amps" && children) {
    // The amplitude display is a grid of basis-state cells (see display-size.ts).
    const { width, height } = ampsLayout(span);
    return (
      <span
        data-glyph="amps"
        style={{ width: width + 2, height: height + 2 }}
        className={`relative inline-flex select-none items-center justify-center overflow-hidden rounded-sm border border-ink/40 bg-card transition-[width,height,border-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:border-accent ${tone === "selected" ? "outline-2 outline-accent outline-offset-2" : ""} ${tone === "error" ? "border-negative" : ""}`}
      >
        {children}
      </span>
    );
  }

  if (glyph === "display" && gate === "Density" && children) {
    // The density display is a square matrix as tall as the wires it covers.
    const side = Math.max(1, span) * cellPx - 8;
    return (
      <span
        data-glyph="density"
        style={{ width: side + 2, height: side + 2 }}
        className={`relative inline-flex select-none items-center justify-center overflow-hidden rounded-sm border border-ink/40 bg-card transition-[width,height,border-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:border-accent ${tone === "selected" ? "outline-2 outline-accent outline-offset-2" : ""} ${tone === "error" ? "border-negative" : ""}`}
      >
        {children}
      </span>
    );
  }

  if (glyph === "display" && gate === "Bloch" && children) {
    // On the circuit the Bloch display is the sphere itself: no box, the full cell.
    const side = cellPx - 4;
    return (
      <span
        data-glyph="bloch"
        style={{ width: side, height: side }}
        className={`relative inline-flex select-none items-center justify-center rounded-full bg-card transition-[background-color,box-shadow] duration-150 ease-out group-hover:bg-accent-soft ${tone === "selected" ? "outline-2 outline-accent outline-offset-2" : ""} ${tone === "error" ? "outline-1 outline-negative" : ""}`}
      >
        {children}
      </span>
    );
  }

  if (glyph === "box" || glyph === "display" || glyph === "measure") {
    const height = NOTATION.box + cellPx * (Math.max(span, 1) - 1);
    const size = def.label.length > 3 ? "text-meta" : "text-body";
    return (
      <span
        data-glyph={glyph}
        aria-label={title}
        style={{ width: NOTATION.box, height }}
        className={`relative inline-flex select-none items-center justify-center overflow-hidden rounded-sm border border-ink/70 bg-card font-mono font-medium transition-[height,background-color,border-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:border-accent group-hover:bg-accent-soft group-hover:text-accent-ink ${size} ${FAMILY_CLASSES[def.family]} ${BOX_TONES[tone]}`}
      >
        {glyph === "measure" ? (
          <svg
            width={NOTATION.target}
            height={NOTATION.target}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            role="img"
            aria-label={title}
          >
            <path d="M3 18a9 9 0 0 1 18 0" />
            <path d="M12 18 17.5 8.5" />
          </svg>
        ) : (
          (children ?? def.label)
        )}
      </span>
    );
  }

  if (glyph === "control" || glyph === "anti-control") {
    const filled = glyph === "control";
    return (
      <svg
        data-glyph={glyph}
        width={NOTATION.dot}
        height={NOTATION.dot}
        viewBox="0 0 10 10"
        role="img"
        aria-label={title}
        className={`rounded-full ${filled ? "" : "bg-card"} ${MARK_TONES[tone]}`}
      >
        {filled ? (
          <circle cx="5" cy="5" r="5" fill="currentColor" />
        ) : (
          <circle cx="5" cy="5" r="4.25" fill="none" stroke="currentColor" strokeWidth={1.5} />
        )}
      </svg>
    );
  }

  if (glyph === "target") {
    return (
      <svg
        data-glyph="target"
        width={NOTATION.target}
        height={NOTATION.target}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        role="img"
        aria-label={title}
        className={`rounded-full bg-card ${MARK_TONES[tone]}`}
      >
        <circle cx="12" cy="12" r="11.25" />
        <path d="M12 0.75v22.5M0.75 12h22.5" />
      </svg>
    );
  }

  return (
    <svg
      data-glyph="swap"
      width={NOTATION.swap}
      height={NOTATION.swap}
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      role="img"
      aria-label={title}
      className={`rounded-sm ${MARK_TONES[tone]}`}
    >
      <path d="M1.5 1.5l11 11M12.5 1.5l-11 11" />
    </svg>
  );
}

/** The 1px ink wire behind a row of cells. Size it with the parent. */
export function Wire({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-ink/50 ${className}`}
    />
  );
}

/** The 1px vertical line joining the gates of one column. */
export function LinkLine({ top, height }: { top: number; height: number }) {
  return (
    <div
      aria-hidden="true"
      className="absolute left-1/2 w-px -translate-x-1/2 bg-ink"
      style={{ top, height }}
    />
  );
}
