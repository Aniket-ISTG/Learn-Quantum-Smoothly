import type { Complex, SimulateResponse } from "@/lib/circuit-builder/types";

export const DIFF_EPS = 0.0005;

export interface ResultRow {
  index: number;
  bits: string;
  p: number;
  prevP: number | null;
  delta: number;
  changed: boolean;
  ampChanged: boolean;
}

export interface ResultsDiff {
  comparable: boolean;
  prevQubits: number | null;
  rows: ResultRow[];
  changes: number;
  phaseOnly: number;
}

const ZERO: Complex = [0, 0];

export function diffResults(prev: SimulateResponse | null, next: SimulateResponse): ResultsDiff {
  const comparable = prev !== null && prev.qubits === next.qubits;
  const rows: ResultRow[] = next.probabilities.map((p, index) => {
    const bits = index.toString(2).padStart(next.qubits, "0");
    if (!comparable || prev === null) {
      return { index, bits, p, prevP: null, delta: 0, changed: false, ampChanged: false };
    }
    const prevP = prev.probabilities[index] ?? 0;
    const delta = p - prevP;
    const a = prev.amplitudes[index] ?? ZERO;
    const b = next.amplitudes[index] ?? ZERO;
    const ampChanged = Math.abs(a[0] - b[0]) > DIFF_EPS || Math.abs(a[1] - b[1]) > DIFF_EPS;
    return { index, bits, p, prevP, delta, changed: Math.abs(delta) > DIFF_EPS, ampChanged };
  });
  return {
    comparable,
    prevQubits: prev ? prev.qubits : null,
    rows,
    changes: rows.filter((r) => r.changed).length,
    phaseOnly: rows.filter((r) => !r.changed && r.ampChanged).length,
  };
}

export function partitionRows(
  rows: ResultRow[],
  expanded: boolean,
): { shown: ResultRow[]; hiddenZero: number } {
  if (expanded) return { shown: rows, hiddenZero: 0 };
  const shown = rows.filter((r) => r.p > 1e-9 || r.changed);
  return { shown, hiddenZero: rows.length - shown.length };
}

export function formatProb(p: number): string {
  return p.toFixed(3);
}

export function formatDelta(d: number): string {
  const s = Math.abs(d).toFixed(3);
  if (d > 0) return `+${s}`;
  if (d < 0) return `−${s}`;
  return s;
}

export function headerLabel(diff: ResultsDiff | null): string {
  if (!diff || diff.prevQubits === null) return "Ready";
  if (!diff.comparable) return "Updated";
  if (diff.changes > 0) return `Updated · ${diff.changes} ${diff.changes === 1 ? "change" : "changes"}`;
  if (diff.phaseOnly > 0) return "Updated · phase only";
  return "Updated · no change";
}
