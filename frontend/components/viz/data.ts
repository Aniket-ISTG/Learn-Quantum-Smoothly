// Pure helpers for the viz components. Bit keys: highest wire leftmost, wire 0 rightmost.

export function countsToProbs(counts: Record<string, number>): Record<string, number> {
  const keys = Object.keys(counts);
  let total = 0;
  for (const k of keys) total += counts[k];
  const out: Record<string, number> = {};
  for (const k of keys) out[k] = total > 0 ? counts[k] / total : 0;
  return out;
}

export function probsToRecord(probs: number[], qubits: number, min = 1e-9): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < probs.length; i++) {
    if (probs[i] < min) continue;
    out[i.toString(2).padStart(qubits, "0")] = probs[i];
  }
  return out;
}

export function topOutcomes(series: Record<string, number>[], max: number): string[] {
  const best = new Map<string, number>();
  for (const s of series) {
    for (const [k, v] of Object.entries(s)) {
      if (!best.has(k) || v > (best.get(k) as number)) best.set(k, v);
    }
  }
  return [...best.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, Math.max(0, max))
    .map(([k]) => k);
}

export function formatPct(p: number, digits = 1): string {
  return `${(p * 100).toFixed(digits)}%`;
}
