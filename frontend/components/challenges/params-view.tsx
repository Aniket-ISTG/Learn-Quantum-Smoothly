import type { ReactNode } from "react";

type Edge = [number, number];
type Term = [number, string];

function isEdges(v: unknown): v is Edge[] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every(
      (e) =>
        Array.isArray(e) &&
        e.length === 2 &&
        Number.isInteger(e[0]) &&
        Number.isInteger(e[1]) &&
        e[0] >= 0 &&
        e[1] >= 0,
    )
  );
}

function isHamiltonian(v: unknown): v is Term[] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every((t) => Array.isArray(t) && t.length === 2 && typeof t[0] === "number" && typeof t[1] === "string")
  );
}

const SIZE = 200;
const RADIUS = 68;
const NODE_R = 12;

function EdgeGraph({ n, edges }: { n: number; edges: Edge[] }) {
  const c = SIZE / 2;
  const at = (i: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { x: c + RADIUS * Math.cos(a), y: c + RADIUS * Math.sin(a) };
  };
  const nodes = Array.from({ length: n }, (_, i) => i);
  const desc = `Graph with ${n} nodes and ${edges.length} edges: ${edges.map(([u, v]) => `${u} to ${v}`).join(", ")}`;
  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        width={SIZE}
        height={SIZE}
        role="img"
        aria-label={desc}
        className="max-w-full rounded-md border border-line bg-sunken text-ink"
      >
        {edges.map(([u, v], k) => {
          const a = at(u);
          const b = at(v);
          return <line key={`l${k}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="currentColor" strokeWidth={1.5} />;
        })}
        {edges.map(([u, v], k) => {
          const a = at(u);
          const b = at(v);
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const dx = mx - c;
          const dy = my - c;
          const d = Math.hypot(dx, dy) || 1;
          const lx = mx + (dx / d) * 10;
          const ly = my + (dy / d) * 10;
          return (
            <text
              key={`t${k}`}
              x={lx}
              y={ly}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={12}
              className="fill-ink-2 font-mono"
              stroke="var(--color-sunken)"
              strokeWidth={3}
              paintOrder="stroke"
            >
              {u}-{v}
            </text>
          );
        })}
        {nodes.map((i) => {
          const p = at(i);
          return (
            <g key={`n${i}`}>
              <circle cx={p.x} cy={p.y} r={NODE_R} fill="var(--color-card)" stroke="currentColor" strokeWidth={1.5} />
              <text
                x={p.x}
                y={p.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={12}
                className="fill-ink font-mono"
              >
                {i}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function coefficient(c: number): string {
  return String(Number(c.toPrecision(6)));
}

function HamiltonianTable({ terms }: { terms: Term[] }) {
  return (
    <table className="w-full max-w-xs border-collapse text-small">
      <caption className="sr-only">Hamiltonian terms</caption>
      <thead>
        <tr className="text-left text-ink-2">
          <th scope="col" className="py-1 pr-3 text-right font-normal">Coefficient</th>
          <th scope="col" className="py-1 font-normal">Pauli</th>
        </tr>
      </thead>
      <tbody>
        {terms.map(([c, p], i) => (
          <tr key={`${p}-${i}`} className="border-t border-line">
            <td className="py-1 pr-3 text-right font-mono tabular-nums text-ink">{coefficient(c)}</td>
            <td className="py-1 font-mono text-ink">{p}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function KeyValues({ entries }: { entries: [string, unknown][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-small">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="font-mono text-ink-2">{k}</dt>
          <dd className="break-words font-mono text-ink">{JSON.stringify(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ParamsView({ params }: { params: Record<string, unknown> }) {
  const entries = Object.entries(params);
  if (entries.length === 0) return null;

  const edges = isEdges(params.edges) ? params.edges : null;
  const nParam = typeof params.n === "number" && Number.isInteger(params.n) && params.n > 0 ? params.n : null;
  const nodeCount = edges ? Math.max(nParam ?? 0, ...edges.flat().map((i) => i + 1)) : 0;
  const showGraph = edges !== null && nodeCount <= 24;
  const terms = isHamiltonian(params.hamiltonian) ? params.hamiltonian : null;

  const blocks: ReactNode[] = [];
  const rest: [string, unknown][] = [];
  for (const [k, v] of entries) {
    if (showGraph && k === "edges" && edges) {
      blocks.push(
        <div key="edges" className="flex flex-col gap-2">
          <span className="font-mono text-small text-ink-2">edges</span>
          <EdgeGraph n={nodeCount} edges={edges} />
          <span className="text-meta text-ink-3">
            {nodeCount} nodes, {edges.length} edges
          </span>
        </div>,
      );
    } else if (showGraph && k === "n") {
      continue;
    } else if (terms && k === "hamiltonian") {
      blocks.push(
        <div key="hamiltonian" className="flex flex-col gap-2">
          <span className="font-mono text-small text-ink-2">hamiltonian</span>
          <HamiltonianTable terms={terms} />
        </div>,
      );
    } else {
      rest.push([k, v]);
    }
  }
  if (rest.length > 0) blocks.unshift(<KeyValues key="rest" entries={rest} />);
  return <div className="flex flex-col gap-4">{blocks}</div>;
}
