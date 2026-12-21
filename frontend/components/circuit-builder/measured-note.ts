import { GATES } from "@/lib/circuit-builder/gates";
import type { CircuitState } from "@/lib/circuit-builder/types";

export function measuredWireMessage(c: CircuitState, col: number, wire: number): string {
  let measuredAt = -1;
  for (let i = 0; i < col && i < c.columns.length; i++) {
    const cell = c.columns[i]?.[wire];
    if (cell && cell.gate === "Measure") {
      measuredAt = i;
      break;
    }
  }
  if (measuredAt < 0) return `q${wire} was measured earlier`;
  const placed = c.columns[col]?.[wire];
  const label = placed ? GATES[placed.gate].label : "gate";
  return `q${wire} is measured in column ${measuredAt + 1}, so the ${label} in column ${col + 1} cannot act on it. Move the gate before column ${measuredAt + 1} or onto another wire.`;
}
