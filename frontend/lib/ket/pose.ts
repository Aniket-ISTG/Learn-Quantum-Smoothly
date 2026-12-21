import type { KetMood } from "./store";

export interface KetPose {
  /** Degrees clockwise from straight up, in [0, 360). */
  arrowDeg: number;
  eyes: "open" | "raised" | "arc";
  brows: boolean;
  ticks: boolean;
  blink: boolean;
}

const POSES: Record<KetMood, Omit<KetPose, "blink">> = {
  idle: { arrowDeg: 0, eyes: "open", brows: false, ticks: false },
  listening: { arrowDeg: 30, eyes: "open", brows: false, ticks: false },
  thinking: { arrowDeg: 90, eyes: "raised", brows: false, ticks: false },
  happy: { arrowDeg: 0, eyes: "arc", brows: false, ticks: false },
  concerned: { arrowDeg: 150, eyes: "open", brows: true, ticks: false },
  celebrating: { arrowDeg: 0, eyes: "arc", brows: false, ticks: true },
};

export function poseFor(mood: KetMood): KetPose {
  const p = POSES[mood];
  return { ...p, blink: p.eyes === "open" };
}
