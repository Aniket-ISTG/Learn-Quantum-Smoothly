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
  const compact = s < 80;
  const r = (compact ? 0.44 : 0.3) * s;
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
  const fontSize = Math.max(10, s * 0.1);
  const showLabels = !compact;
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
        shapeRendering="geometricPrecision"
        aria-label={label ? `${label} Bloch sphere: ${title}` : `Bloch sphere: ${title}`}
      >
        <title>{title}</title>
        <g className={compact ? "text-ink/25" : "text-ink/30"} stroke="currentColor" fill="none" strokeWidth={compact ? 0.75 : 1}>
          {axes.map(([x, y, z], i) => {
            const [px, py] = project(x, y, z);
            return <line key={i} x1={c} y1={c} x2={px} y2={py} />;
          })}
        </g>
        <g className="text-ink/80" stroke="currentColor" fill="none" strokeWidth={compact ? 1 : 1}>
          <circle cx={c} cy={c} r={r} />
          <polyline points={equator} />
        </g>
        <g className="text-ink-3" fill="currentColor" fontSize={fontSize} textAnchor="middle">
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
          <line x1={c} y1={c} x2={tx} y2={ty} strokeWidth={compact ? 2 : 1.5} strokeLinecap="round" />
          <circle cx={tx} cy={ty} r={compact ? 2.75 : 3} stroke="none" />
        </g>
        {length < 0.999 && !compact && (
          <text
            x={2}
            y={s - fontSize / 2}
            textAnchor="start"
            fontSize={fontSize}
            className="text-ink-3"
            fill="currentColor"
          >
            mixed
          </text>
        )}
      </svg>
      {(label || measured) && (
        <figcaption className="flex items-center gap-2 font-mono text-meta tabular-nums text-ink-2">
          {label && <span>{label}</span>}
          {measured && <span className="text-ink-3">measured</span>}
        </figcaption>
      )}
    </figure>
  );
}
