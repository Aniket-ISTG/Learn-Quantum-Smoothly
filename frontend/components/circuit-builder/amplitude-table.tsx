"use client";

import type { Complex } from "@/lib/circuit-builder/types";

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
}: {
  amplitudes: Complex[];
  qubits: number;
  deferred: boolean;
}) {
  const nonZero = amplitudes
    .map((a, i) => ({ a, i, mag: Math.hypot(a[0], a[1]) }))
    .filter((r) => r.mag > EPS);
  const rows = nonZero.slice(0, MAX_ROWS);

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-left font-mono text-caption tabular-nums text-fg">
          <thead>
            <tr className="text-fg-faint">
              <th className="pr-3 font-semibold">Basis</th>
              <th className="pr-3 font-semibold">Amplitude</th>
              <th className="pr-3 text-right font-semibold">|a|</th>
              <th className="pr-3 text-right font-semibold">Phase</th>
              <th className="text-right font-semibold">P</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ a, i, mag }) => {
              const phase = (Math.atan2(a[1], a[0]) * 180) / Math.PI;
              return (
                <tr key={i}>
                  <td className="pr-3">{`|${i.toString(2).padStart(qubits, "0")}⟩`}</td>
                  <td className="whitespace-nowrap pr-3">{formatAmp(a)}</td>
                  <td className="pr-3 text-right">{mag.toFixed(3)}</td>
                  <td className="pr-3 text-right text-accent-2">{`${phase.toFixed(1)}°`}</td>
                  <td className="text-right text-accent">{`${(mag * mag * 100).toFixed(1)}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {nonZero.length > MAX_ROWS && (
        <p className="mt-2 text-caption text-fg-faint">
          {`Showing ${rows.length} of ${nonZero.length} non-zero states`}
        </p>
      )}
      {deferred && (
        <p className="mt-2 text-caption text-fg-faint">
          Deferred-measurement state: Measure does not collapse it here
        </p>
      )}
    </div>
  );
}
