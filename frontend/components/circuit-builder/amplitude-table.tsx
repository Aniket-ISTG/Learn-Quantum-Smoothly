"use client";

import type { Complex } from "@/lib/circuit-builder/types";
import { cn } from "@/lib/ui/cn";
import { formatProb } from "./results-diff";

const EPS = 1e-9;
const MAX_ROWS = 64;

function formatAmp([re, im]: Complex): string {
  const sign = im < 0 || Object.is(im, -0) ? "−" : "+";
  return `${re.toFixed(3).replace("-", "−")} ${sign} ${Math.abs(im).toFixed(3)}i`;
}

export function AmplitudeTable({
  amplitudes,
  qubits,
  deferred,
  changed,
}: {
  amplitudes: Complex[];
  qubits: number;
  deferred: boolean;
  /** Basis indexes whose amplitude changed on the last edit; empty once the highlight fades. */
  changed?: ReadonlySet<number>;
}) {
  const nonZero = amplitudes
    .map((a, i) => ({ a, i, mag: Math.hypot(a[0], a[1]) }))
    .filter((r) => r.mag > EPS);
  const rows = nonZero.slice(0, MAX_ROWS);

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-left font-mono text-meta tabular-nums text-ink">
          <thead>
            <tr className="text-ink-2">
              <th className="px-2 py-1 font-normal">Basis</th>
              <th className="px-2 py-1 font-normal">Amplitude</th>
              <th className="px-2 py-1 font-normal">Phase</th>
              <th className="px-2 py-1 text-right font-normal">Probability</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ a, i, mag }) => {
              const phase = (Math.atan2(a[1], a[0]) * 180) / Math.PI;
              const hue = Math.round(((phase % 360) + 360) % 360);
              const phaseText = `${phase.toFixed(1).replace("-", "−")}°`;
              return (
                <tr
                  key={i}
                  data-amp-changed={changed?.has(i) || undefined}
                  className={cn(
                    "h-7 transition-colors duration-200 ease-out",
                    changed?.has(i) && "bg-accent-soft",
                  )}
                >
                  <td className="px-2">{`|${i.toString(2).padStart(qubits, "0")}⟩`}</td>
                  <td className="whitespace-nowrap px-2">{formatAmp(a)}</td>
                  <td className="whitespace-nowrap px-2">
                    <span className="inline-flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="size-3 shrink-0 rounded-sm"
                        style={{ backgroundColor: `hsl(${hue} 65% 45%)` }}
                      />
                      <span className="text-ink-2">{phaseText}</span>
                    </span>
                  </td>
                  <td className="px-2 text-right">{formatProb(mag * mag)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {nonZero.length > MAX_ROWS && (
        <p className="mt-2 font-mono text-meta tabular-nums text-ink-3">
          {`Showing ${rows.length} of ${nonZero.length} non-zero states`}
        </p>
      )}
      {deferred && (
        <p className="mt-2 text-meta text-ink-3">
          Deferred-measurement state: Measure does not collapse it here
        </p>
      )}
    </div>
  );
}
