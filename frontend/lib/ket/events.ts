export type KetEvent =
  | { type: "simulate-error"; code: string; message: string; col: number | null; wire: number | null }
  | { type: "code-run-failed"; framework: string; errorType: string | null; line: number | null }
  | { type: "check-wrong"; questionKey: string }
  | { type: "challenge-failed"; challengeId: string; reason: string; reasonText: string }
  | { type: "lesson-finished"; lessonId: string; title: string }
  | { type: "activity"; kind: "lesson" | "quiz" | "challenge" | "practice" }
  | { type: "review-due"; count: number; day: string }
  | { type: "streak-broken"; previous: number; day: string }
  | { type: "goal-met"; target: number; day: string };

export interface StampedKetEvent {
  event: KetEvent;
  at: number;
  pathname: string;
}

const subscribers = new Set<(e: StampedKetEvent) => void>();

export function emitKetEvent(e: KetEvent): void {
  const stamped: StampedKetEvent = {
    event: e,
    at: Date.now(),
    pathname: globalThis.location?.pathname ?? "",
  };
  subscribers.forEach((fn) => fn(stamped));
}

export function subscribeKetEvents(fn: (e: StampedKetEvent) => void): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}
