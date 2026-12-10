"use client";

import type { DisplayReadoutProps } from "@/lib/circuit-builder/types";
import { BlochSphere } from "./bloch-sphere";

const pct = (p: number) => `${Math.round(p * 100)}%`;

export function DisplayReadout({ gate, display }: DisplayReadoutProps) {
  const empty = <span className="text-[10px] text-fg-faint">—</span>;
  let body = empty;
  let title: string | undefined;

  if (display) {
    switch (display.kind) {
      case "bloch":
        if (display.bloch) {
          return (
            <div className="flex h-10 w-10 flex-col items-center justify-center">
              <BlochSphere vector={display.bloch} size={40} />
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
      className="flex h-10 w-10 flex-col items-center justify-center overflow-hidden text-center font-mono tabular-nums text-[10px] leading-tight"
    >
      {body}
      {showIf && (
        <span className="text-[8px] text-fg-faint">
          if {pct(display.conditionProbability)}
        </span>
      )}
    </div>
  );
}
