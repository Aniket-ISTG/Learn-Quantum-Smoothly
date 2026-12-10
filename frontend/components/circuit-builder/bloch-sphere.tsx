"use client";

import type { Bloch } from "@/lib/circuit-builder/types";

interface BlochSphereProps {
  vector: Bloch;
  size?: number;
  label?: string;
  measured?: boolean;
}

export function BlochSphere({ vector, size = 120, label, measured = false }: BlochSphereProps) {
  const s = size;
  const c = s / 2;
  const r = 0.3 * s;
  const project = (x: number, y: number, z: number): [number, number] => [
    c + r * (y - 0.45 * x),
    c + r * (0.3 * x - z),
  ];
  const equator = Array.from({ length: 48 }, (_, i) => {
    const t = (i / 48) * Math.PI * 2;
    const [px, py] = project(Math.cos(t), Math.sin(t), 0);
    return `${px.toFixed(2)},${py.toFixed(2)}`;
  }).join(" ");
  const axes: [number, number, number][] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const [tx, ty] = project(vector.x, vector.y, vector.z);
  const length = Math.hypot(vector.x, vector.y, vector.z);
  const fontSize = Math.max(8, s * 0.09);
  const showLabels = s >= 80;
  const labels: { text: string; at: [number, number, number] }[] = [
    { text: "|0⟩", at: [0, 0, 1.25] },
    { text: "|1⟩", at: [0, 0, -1.25] },
    { text: "|+⟩", at: [1.5, 0, 0] },
    { text: "|+i⟩", at: [0, 1.2, 0] },
  ];
  const title = `x ${vector.x.toFixed(2)}, y ${vector.y.toFixed(2)}, z ${vector.z.toFixed(2)}`;

  return (
    <figure className="m-0 inline-flex flex-col items-center gap-1">
      <svg
        viewBox={`0 0 ${s} ${s}`}
        width={s}
        height={s}
        role="img"
        aria-label={label ? `${label} Bloch sphere: ${title}` : `Bloch sphere: ${title}`}
      >
        <title>{title}</title>
        <g className="text-line-strong" stroke="currentColor" fill="none" strokeWidth={1}>
          <circle cx={c} cy={c} r={r} />
          <polyline points={equator} />
          {axes.map(([x, y, z], i) => {
            const [px, py] = project(x, y, z);
            return <line key={i} x1={c} y1={c} x2={px} y2={py} strokeDasharray="2 2" />;
          })}
        </g>
        <g className="text-fg-faint" fill="currentColor" fontSize={fontSize} textAnchor="middle">
          {showLabels && labels.map((l) => {
            const [px, py] = project(...l.at);
            return (
              <text key={l.text} x={px} y={py} dominantBaseline="middle">
                {l.text}
              </text>
            );
          })}
        </g>
        <g className="text-accent" stroke="currentColor" fill="currentColor">
          <line x1={c} y1={c} x2={tx} y2={ty} strokeWidth={2} />
          <circle cx={tx} cy={ty} r={3} stroke="none" />
        </g>
        {length < 0.999 && (
          <text
            x={2}
            y={s - fontSize / 2}
            textAnchor="start"
            fontSize={fontSize}
            className="text-fg-faint"
            fill="currentColor"
          >
            mixed
          </text>
        )}
      </svg>
      {(label || measured) && (
        <figcaption className="flex items-center gap-1 font-mono text-caption tabular-nums text-fg-muted">
          {label && <span>{label}</span>}
          {measured && (
            <span className="rounded-sm border border-line-strong bg-bg-sunken px-1 text-fg">
              measured
            </span>
          )}
        </figcaption>
      )}
    </figure>
  );
}
