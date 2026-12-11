import type { GateKey } from "@/lib/circuit-builder/types";
import { GateGlyph, LinkLine, NOTATION, Wire } from "@/components/circuit-builder/notation";
import type { Glyph } from "@/components/circuit-builder/notation-layout";
import { cn } from "@/lib/ui/cn";

export interface DiagramCell {
  wire: number;
  gate: GateKey;
  glyph: Glyph;
}

/** A static circuit drawn with the lab's notation. Columns left to right, one link per column. */
export function CircuitDiagram({
  wires,
  columns,
  className,
}: {
  wires: number;
  columns: DiagramCell[][];
  className?: string;
}) {
  const row = NOTATION.cell;
  const col = NOTATION.column;
  return (
    <div className={cn("flex items-start", className)}>
      <div className="w-10 shrink-0">
        {Array.from({ length: wires }, (_, w) => (
          <div key={w} className="flex items-center font-mono text-meta text-ink-2" style={{ height: row }}>
            {`q${w}`}
          </div>
        ))}
      </div>
      <div className="relative" style={{ width: col * columns.length, height: row * wires }}>
        {Array.from({ length: wires }, (_, w) => (
          <div key={w} className="absolute inset-x-0" style={{ top: w * row, height: row }}>
            <Wire />
          </div>
        ))}
        {columns.map((cells, c) => {
          const lo = Math.min(...cells.map((x) => x.wire));
          const hi = Math.max(...cells.map((x) => x.wire));
          return (
            <div key={c} className="absolute top-0" style={{ left: c * col, width: col, height: row * wires }}>
              {hi > lo ? <LinkLine top={lo * row + row / 2} height={(hi - lo) * row} /> : null}
              {cells.map((cell) => (
                <div
                  key={cell.wire}
                  className="absolute inset-x-0 flex items-center justify-center"
                  style={{ top: cell.wire * row, height: row }}
                >
                  <GateGlyph gate={cell.gate} glyph={cell.glyph} />
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const BELL: DiagramCell[][] = [
  [{ wire: 0, gate: "H", glyph: "box" }],
  [
    { wire: 0, gate: "Control", glyph: "control" },
    { wire: 1, gate: "X", glyph: "target" },
  ],
  [
    { wire: 0, gate: "Measure", glyph: "measure" },
    { wire: 1, gate: "Measure", glyph: "measure" },
  ],
];

function ResultRow({ bits, changed }: { bits: string; changed?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-10 shrink-0 font-mono text-small text-ink">{`|${bits}⟩`}</span>
      <div className="h-2 flex-1 rounded-[2px] bg-raised">
        <div className="h-full w-full origin-left scale-x-50 rounded-[2px] bg-accent" />
      </div>
      <span className="w-12 shrink-0 text-right font-mono text-small tabular-nums text-ink">0.500</span>
      <span className="w-12 shrink-0 font-mono text-meta tabular-nums text-accent-ink">{changed ? "+0.500" : ""}</span>
    </div>
  );
}

/** Static preview of the lab: the Bell circuit on graph paper and its results. No motion. */
export function MiniCircuit() {
  return (
    <div
      className="w-full overflow-hidden rounded-xl border border-line bg-paper-card"
      role="img"
      aria-label="Example from the lab: Hadamard on qubit 0, then a CNOT from qubit 0 to qubit 1, then measurement. Outcomes 00 and 11 each have probability 0.500."
    >
      <div aria-hidden="true" className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="bg-graph flex min-h-[280px] items-center justify-center overflow-x-auto p-6 md:border-r md:border-line">
          <CircuitDiagram wires={2} columns={BELL} />
        </div>
        <div className="border-t border-line bg-card md:border-t-0">
          <div className="flex h-10 items-center justify-between border-b border-line px-4">
            <span className="text-small font-medium text-ink">Results</span>
            <span className="font-mono text-meta text-ink-2">Updated · 2 changes</span>
          </div>
          <div className="space-y-3 px-4 py-5">
            <ResultRow bits="00" />
            <div className="rounded-md outline-2 outline-offset-4 outline-accent">
              <ResultRow bits="11" changed />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
