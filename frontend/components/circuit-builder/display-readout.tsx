"use client";

import type { DisplayReadoutProps } from "@/lib/circuit-builder/types";
import { BlochSphere } from "./bloch-sphere";
import { AmplitudeGrid } from "./amplitude-grid";
import { DensityMatrixView } from "./density-matrix";
import { chanceLayout, formatPercent } from "./display-size";

const ifLine = (cond: number) => (
  <span className="text-ink-3">if {formatPercent(cond)}</span>
);

/**
 * Quirk-style chance display: filled box for one wire, bars for wider spans.
 * The cell is ~38px wide, so no percent text there (values are in aria-label/title)
 * and the bit label only fits for span 2.
 */
function ChanceView({ span, p, cond }: { span: number; p: number[]; cond: number }) {
  const layout = chanceLayout(span);
  const bits = (i: number) => i.toString(2).padStart(span, "0");
  const summary =
    layout.mode === "box"
      ? `P(1) ${formatPercent(p[1] ?? 0)}`
      : p.map((v, i) => `${bits(i)}: ${formatPercent(v)}`).join(", ");
  const label = cond < 1 ? `${summary}, if ${formatPercent(cond)}` : summary;

  if (layout.mode === "box") {
    const p1 = Math.min(1, Math.max(0, p[1] ?? 0));
    return (
      <div role="img" aria-label={label} title={label} className="flex h-full w-full flex-col items-center justify-center font-mono text-[11px] leading-3 tabular-nums text-ink">
        <div className="relative h-8 w-10 overflow-hidden rounded-[4px] border border-line-strong bg-card">
          <div
            className="absolute inset-x-0 bottom-0 border-t border-accent bg-accent/15"
            style={{ height: `${p1 * 100}%` }}
          />
          <span className="absolute inset-0 flex items-center justify-center">{formatPercent(p[1] ?? 0)}</span>
        </div>
        {cond < 1 && ifLine(cond)}
      </div>
    );
  }

  return (
    <div role="img" aria-label={label} title={label} className="flex h-full w-full flex-col items-stretch justify-center px-1 font-mono text-[11px] leading-3 tabular-nums text-ink">
      <div className="flex flex-col" style={{ height: layout.height - (cond < 1 ? 12 : 0) }}>
        {p.slice(0, layout.rows).map((v, i) => (
          <div key={i} className="flex min-h-0 flex-1 items-center gap-1">
            {layout.mode === "rows" && span <= 2 && (
              <span className="shrink-0 text-ink-2">{bits(i)}</span>
            )}
            <div className="h-1/2 min-h-px flex-1 bg-raised">
              <div className="h-full bg-accent" style={{ width: `${Math.min(1, Math.max(0, v)) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      {cond < 1 && <div className="text-center">{ifLine(cond)}</div>}
    </div>
  );
}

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
            <div className="flex h-full w-full flex-col items-center justify-center font-mono text-[11px] leading-3 tabular-nums">
              <BlochSphere vector={display.bloch} size={52} />
              {display.conditionProbability < 1 && ifLine(display.conditionProbability)}
            </div>
          );
        }
        break;
      case "chance": {
        const p = display.probabilities;
        if (p && p.length > 0) {
          return <ChanceView span={gate.span} p={p} cond={display.conditionProbability} />;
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
      {showIf && ifLine(display.conditionProbability)}
    </div>
  );
}
