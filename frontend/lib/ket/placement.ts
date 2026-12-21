export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const EDGE = 16;
const LAUNCHER_TOP = 56;

/** Candidate bubble spots in priority order: under the launcher, bottom-right, bottom-left. */
export function bubbleCandidates(
  viewport: { w: number; h: number },
  size: { w: number; h: number },
): Rect[] {
  const w = Math.max(0, Math.min(size.w, viewport.w - EDGE));
  const h = size.h;
  const right = Math.max(0, viewport.w - EDGE - w);
  const bottom = Math.max(0, viewport.h - EDGE - h);
  return [
    { x: right, y: LAUNCHER_TOP, w, h },
    { x: right, y: bottom, w, h },
    { x: Math.min(EDGE, right), y: bottom, w, h },
  ];
}

function collides(a: Rect, b: Rect, margin: number): boolean {
  return (
    a.x < b.x + b.w + margin &&
    a.x + a.w > b.x - margin &&
    a.y < b.y + b.h + margin &&
    a.y + a.h > b.y - margin
  );
}

/** First candidate that misses every avoid rect (inflated by margin), or null. */
export function placeBubble(candidates: Rect[], avoid: Rect[], margin = 8): Rect | null {
  for (const c of candidates) {
    if (!avoid.some((a) => collides(c, a, margin))) return c;
  }
  return null;
}
