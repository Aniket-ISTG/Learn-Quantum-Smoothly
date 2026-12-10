import { cn } from "@/lib/ui/cn";
import { formatPct, topOutcomes } from "./data";

export interface ProbabilitySeries {
  id: string;
  label: string;
  values: Record<string, number>;
}

export interface ProbabilityBarsProps {
  series: ProbabilitySeries[];
  max?: number;
  ariaLabel: string;
  height?: number;
}

const SERIES_BG = ["bg-accent", "bg-accent-2", "bg-success", "bg-warning"];

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

export function ProbabilityBars({ series, max = 32, ariaLabel, height = 160 }: ProbabilityBarsProps) {
  const shown = series.slice(0, 4);
  // Rank by value to pick the top outcomes, then show them in bit order.
  const keys = topOutcomes(
    shown.map((s) => s.values),
    max,
  ).sort();
  const total = new Set(shown.flatMap((s) => Object.keys(s.values))).size;

  return (
    <figure className="m-0">
      <div role="img" aria-label={ariaLabel}>
        {shown.length > 1 && (
          <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-caption text-fg-muted" aria-hidden="true">
            {shown.map((s, i) => (
              <li key={s.id} className="flex items-center gap-1.5">
                <span className={cn("inline-block h-2 w-2 rounded-sm", SERIES_BG[i])} />
                {s.label}
              </li>
            ))}
          </ul>
        )}
        {keys.length === 0 ? (
          <p className="text-small text-fg-faint" aria-hidden="true">
            No outcomes to show.
          </p>
        ) : (
          <div className="overflow-x-auto" aria-hidden="true">
            <div className="flex min-w-min items-end gap-2 border-b border-line" style={{ height }}>
              {keys.map((k) => (
                <div key={k} className="flex h-full min-w-6 flex-1 items-end justify-center gap-0.5">
                  {shown.map((s, i) => {
                    const v = clamp01(s.values[k] ?? 0);
                    return (
                      <div key={s.id} className="flex h-full max-w-6 flex-1 flex-col justify-end">
                        <div
                          className={cn("w-full rounded-sm", SERIES_BG[i])}
                          style={{ height: `${v * 100}%`, minHeight: v > 0 ? 2 : 0 }}
                          title={`${s.label} ${k}: ${formatPct(v)}`}
                        />
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="flex items-start gap-2 pt-1">
              {keys.map((k) => (
                <div key={k} className="min-w-6 flex-1 text-center font-mono text-caption tabular-nums text-fg-muted">
                  {k}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {total > keys.length && (
        <figcaption className="mt-1 font-mono text-caption tabular-nums text-fg-faint">
          Showing top {keys.length} of {total} outcomes
        </figcaption>
      )}
      <table className="sr-only">
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            <th scope="col">Outcome</th>
            {shown.map((s) => (
              <th key={s.id} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              {shown.map((s) => (
                <td key={s.id}>{formatPct(clamp01(s.values[k] ?? 0))}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
