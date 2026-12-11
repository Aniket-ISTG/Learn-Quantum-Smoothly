"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/ui/cn";
import { formatDelta, formatProb } from "./results-diff";
import type { ResultRow } from "./results-diff";

const MAX_ROWS = 64;

interface ProbabilityHistogramProps {
  /** Rows to draw, already partitioned (zero rows collapsed unless expanded). */
  rows: ResultRow[];
  qubits: number;
  /** True for 2.5 s after an update: changed rows get an outline and a delta. */
  highlight: boolean;
  /** Number of rows at zero probability that are not part of `rows`. */
  zeroCount: number;
  expanded: boolean;
  onToggleExpanded: () => void;
}

export function ProbabilityHistogram({
  rows,
  qubits,
  highlight,
  zeroCount,
  expanded,
  onToggleExpanded,
}: ProbabilityHistogramProps) {
  const drawn = rows.slice(0, MAX_ROWS);
  const ketWidth = `${qubits + 2}ch`;

  return (
    <div>
      <ul className="space-y-2">
        {drawn.map((row) => {
          const marked = highlight && row.changed;
          const scale = Math.min(1, Math.max(0, row.p));
          return (
            <li
              key={row.index}
              data-changed={marked || undefined}
              className={cn(
                "flex h-6 items-center gap-3 rounded-md",
                marked && "outline-2 outline-offset-2 outline-accent",
              )}
            >
              <span
                className="shrink-0 font-mono text-meta tabular-nums text-ink-2"
                style={{ width: ketWidth }}
              >
                {`|${row.bits}⟩`}
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-[2px] bg-raised">
                <div
                  className="h-full w-full origin-left rounded-[2px] bg-accent transition-transform duration-200 ease-out"
                  style={{ transform: `scaleX(${scale})` }}
                />
              </div>
              <span className="w-10 shrink-0 text-right font-mono text-meta tabular-nums text-ink">
                {formatProb(row.p)}
              </span>
              <span className="w-12 shrink-0 text-right font-mono text-meta tabular-nums text-accent-ink">
                {marked ? formatDelta(row.delta) : ""}
              </span>
            </li>
          );
        })}
      </ul>
      {rows.length > MAX_ROWS && (
        <p className="mt-2 font-mono text-meta tabular-nums text-ink-3">
          {`Showing ${MAX_ROWS} of ${rows.length}`}
        </p>
      )}
      {zeroCount > 0 && (
        <div className="mt-2">
          <Button variant="ghost" size="sm" aria-expanded={expanded} onClick={onToggleExpanded}>
            {expanded ? "Hide states at 0" : `+ ${zeroCount} ${zeroCount === 1 ? "state" : "states"} at 0`}
          </Button>
        </div>
      )}
    </div>
  );
}
