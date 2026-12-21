/** Hue on the cyclic wheel: 0 degrees maps to cobalt (220), never red. */
export function phaseHue(deg: number): number {
  const d = Number.isFinite(deg) ? deg : 0;
  return Math.round((((220 + d) % 360) + 360) % 360);
}

export function phaseColor(deg: number): string {
  return `hsl(${phaseHue(deg)} 60% 45%)`;
}
