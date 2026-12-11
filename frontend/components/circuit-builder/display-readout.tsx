"use client";

import type { DisplayReadoutProps } from "@/lib/circuit-builder/types";
import { BlochSphere } from "./bloch-sphere";
import { AmplitudeGrid } from "./amplitude-grid";
import { DensityMatrixView } from "./density-matrix";

const pct = (p: number) => `${Math.round(p * 100)}%`;

export function DisplayReadout({ gate, display }: DisplayReadoutProps) {
  if (gate.gate === "Amps") {
    return (
      <AmplitudeGrid
        span={gate.span}
        amplitudes={display?.amplitudes ?? null}
        probabilities={display?.probabilities ?? null}
        pure={display?.pure ?? null}
      />
    );
  }
  if (gate.gate === "Density") {
    return <DensityMatrixView rho={display?.density ?? null} span={gate.span} faded={!display?.density} />;
  }
  if (gate.gate === "Bloch" && !display?.bloch) {
    return (
      <div className="flex h-full w-full items-center justify-center opacity-40" title="No state yet">
        <BlochSphere vector={{ x: 0, y: 0, z: 0 }} size={52} />
      </div>
    );
  }
  const empty = <span className="text-ink-3">—</span>;
  let body = empty;
  let title: string | undefined;

  if (display) {
    switch (display.kind) {
      case "bloch":
        if (display.bloch) {
          return (
            <div className="flex h-full w-full flex-col items-center justify-center">
              <BlochSphere vector={display.bloch} size={52} />
            </div>
          );
        }
        break;
      case "chance": {
        const p = display.probabilities;
        if (p && p.length > 0) {
          if (gate.span === 1) {
            body = <span>P(1) {pct(p[1] ?? 0)}</span>;
          } else {
            let best = 0;
            p.forEach((v, i) => {
              if (v > p[best]) best = i;
            });
            body = (
              <span>
                {best.toString(2).padStart(gate.span, "0")} {pct(p[best])}
              </span>
            );
          }
        }
        break;
      }
      case "amps":
        if (display.pure != null) body = <span>{display.pure ? "pure" : "mixed"}</span>;
        break;
      case "density":
        if (display.density) {
          title = display.density
            .map((row, i) => `${i.toString(2).padStart(gate.span, "0")}: ${(row[i]?.[0] ?? 0).toFixed(3)}`)
            .join(", ");
          body = <span>ρ</span>;
        }
        break;
    }
  }

  const showIf = display != null && body !== empty && display.conditionProbability < 1;

  return (
    <div
      title={title}
      className="flex h-full w-full flex-col items-center justify-center overflow-hidden text-center font-mono text-[11px] leading-3 tabular-nums text-ink"
    >
      {body}
      {showIf && <span className="text-ink-3">if {pct(display.conditionProbability)}</span>}
    </div>
  );
}
