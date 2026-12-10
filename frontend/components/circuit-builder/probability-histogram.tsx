"use client";

const FULL_LIMIT = 5;
const MAX_ROWS = 64;
const EPS = 1e-9;

export function ProbabilityHistogram({
  probabilities,
  qubits,
}: {
  probabilities: number[];
  qubits: number;
}) {
  const all = probabilities.map((p, i) => ({ p, i }));
  const nonZero = all.filter((r) => r.p > EPS);
  const full = qubits <= FULL_LIMIT;
  const rows = full ? all : nonZero.slice(0, MAX_ROWS);

  return (
    <div>
      <ul className="space-y-1">
        {rows.map(({ p, i }) => {
          const pct = Math.min(100, Math.max(0, p * 100));
          return (
            <li key={i} className="flex items-center gap-2">
              <span className="w-16 shrink-0 font-mono text-caption tabular-nums text-fg-muted">
                {`|${i.toString(2).padStart(qubits, "0")}⟩`}
              </span>
              <div className="h-1.5 flex-1 rounded-sm bg-line">
                <div className="h-full rounded-sm bg-accent" style={{ width: `${pct}%` }} />
              </div>
              <span className="w-14 shrink-0 text-right font-mono text-caption tabular-nums text-fg">
                {pct.toFixed(1)}%
              </span>
            </li>
          );
        })}
      </ul>
      {!full && (
        <p className="mt-2 text-caption text-fg-faint">
          {`Showing ${rows.length} of ${nonZero.length} non-zero states`}
        </p>
      )}
    </div>
  );
}
