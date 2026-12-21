import type { ReactNode } from "react";
import { FIGURE_COLOURS, layoutFigure, layoutQuirk, type FigureOptions, type Prim } from "@/lib/figure/layout";
import type { CircuitState, QuirkCircuit } from "@/lib/circuit-builder/types";
import { cn } from "@/lib/ui/cn";

function paint(name: string): string {
  return FIGURE_COLOURS[name as keyof typeof FIGURE_COLOURS] ?? "none";
}

function fill(name: string): string {
  return name === "none" ? "none" : paint(name);
}

function shape(p: Prim, i: number): ReactNode {
  switch (p.k) {
    case "line":
      return (
        <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={paint(p.tone)} strokeWidth={p.w} strokeDasharray={p.dash} />
      );
    case "rect":
      return (
        <rect
          key={i}
          x={p.x}
          y={p.y}
          width={p.w}
          height={p.h}
          rx={p.r}
          fill={fill(p.fill)}
          stroke={fill(p.stroke)}
          strokeWidth={p.stroke === "none" ? undefined : 1.5}
          strokeDasharray={p.dash}
        />
      );
    case "circle":
      return (
        <circle
          key={i}
          cx={p.cx}
          cy={p.cy}
          r={p.r}
          fill={fill(p.fill)}
          stroke={fill(p.stroke)}
          strokeWidth={p.stroke === "none" ? undefined : 1.5}
        />
      );
    case "text":
      return (
        <text
          key={i}
          x={p.x}
          y={p.y}
          fontSize={p.size}
          textAnchor={p.anchor}
          fill={paint(p.tone)}
          className="font-mono"
        >
          {p.s}
        </text>
      );
    case "path":
      return <path key={i} d={p.d} fill="none" stroke={paint(p.tone)} strokeWidth={p.w} strokeLinecap="round" />;
  }
}

function isState(c: QuirkCircuit | CircuitState): c is CircuitState {
  return "columns" in c;
}

export function CircuitFigure({
  circuit,
  qubits,
  title,
  caption,
  markers,
  className,
}: {
  circuit: QuirkCircuit | CircuitState;
  qubits?: number;
  title: string;
  caption?: string;
  markers?: FigureOptions["markers"];
  className?: string;
}) {
  const opts: FigureOptions = { markers };
  const model = isState(circuit) ? layoutFigure(circuit, opts) : layoutQuirk(circuit, qubits, opts);
  return (
    <figure className={cn("m-0", className)}>
      {"error" in model ? (
        <p role="alert" className="rounded-md border border-line bg-raised px-3 py-2 text-small text-negative">
          This circuit could not be drawn: {model.error}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-sunken">
          <svg
            role="img"
            aria-label={title}
            width={model.width}
            height={model.height}
            viewBox={`0 0 ${model.width} ${model.height}`}
            className="block max-w-none"
          >
            <title>{title}</title>
            {model.prims.map(shape)}
          </svg>
        </div>
      )}
      {caption ? <figcaption className="mt-2 text-small text-ink-2">{caption}</figcaption> : null}
    </figure>
  );
}
