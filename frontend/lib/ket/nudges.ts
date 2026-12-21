import type { StampedKetEvent } from "./events";
import type { KetActionButton, KetMood } from "./store";

export const NUDGE_COOLDOWN_MS = 180_000;
export const KEY_REPEAT_MS = 1_800_000;

export type RuleId =
  | "simulate-error"
  | "measured-wire"
  | "code-run-failed"
  | "check-wrong-twice"
  | "challenge-failed"
  | "lesson-finished"
  | "goal-met"
  | "review-due"
  | "streak-broken";

export interface Nudge {
  id: string;
  rule: RuleId;
  key: string;
  text: string;
  mood: KetMood;
  actions: KetActionButton[];
  at: number;
}

export interface NudgeState {
  lastShownAt: number | null;
  lastByKey: Record<string, number>;
  wrongCounts: Record<string, number>;
}

export const INITIAL_NUDGE_STATE: NudgeState = {
  lastShownAt: null,
  lastByKey: {},
  wrongCounts: {},
};

interface Candidate {
  rule: RuleId;
  key: string;
  text: string;
  mood: KetMood;
  actions: KetActionButton[];
  /** Once per key per day: never repeats after the 30-minute window. */
  daily?: boolean;
}

const MEASURED_REMIX = "MEASURED_REMIX";

function onPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(prefix + "/");
}

function trimEnd(s: string): string {
  return s.trim().replace(/[.\s]+$/, "");
}

function candidateFor(
  e: StampedKetEvent,
  wrongCounts: Record<string, number>,
): Candidate | null {
  const ev = e.event;
  switch (ev.type) {
    case "simulate-error": {
      if (!onPath(e.pathname, "/lab")) return null;
      const col = ev.col === null ? null : ev.col;
      if (ev.code === MEASURED_REMIX) {
        const wire = ev.wire === null ? "?" : String(ev.wire);
        const c = col === null ? "?" : String(col);
        return {
          rule: "measured-wire",
          key: `mw:${col}:${ev.wire}`,
          text: `q${wire} is already measured when column ${c} acts on it. Move that gate before the measurement or onto another wire.`,
          mood: "concerned",
          actions: [
            {
              label: "Why?",
              action: {
                kind: "open",
                mode: "chat",
                prompt: `Why can't a gate act on q${wire} after it is measured in column ${c}?`,
              },
            },
          ],
        };
      }
      const where = col === null ? "The simulator stopped" : `The simulator stopped at column ${col}`;
      return {
        rule: "simulate-error",
        key: `sim:${ev.code}:${col}:${ev.wire}`,
        text: `${where}: ${trimEnd(ev.message)}. I can look at it with you.`,
        mood: "concerned",
        actions: [
          {
            label: "Explain",
            action: {
              kind: "open",
              mode: "explain",
              prompt: `Explain this simulator error and how to fix it: ${trimEnd(ev.message)}`,
            },
          },
        ],
      };
    }
    case "code-run-failed": {
      if (!onPath(e.pathname, "/code")) return null;
      const text =
        ev.line === null || ev.errorType === null
          ? "Your run failed. Want me to debug it?"
          : `${ev.errorType} on line ${ev.line}. Want me to debug it?`;
      return {
        rule: "code-run-failed",
        key: `run:${ev.errorType}:${ev.line}`,
        text,
        mood: "concerned",
        actions: [{ label: "Debug", action: { kind: "open", mode: "debug" } }],
      };
    }
    case "check-wrong": {
      if ((wrongCounts[ev.questionKey] ?? 0) < 2) return null;
      return {
        rule: "check-wrong-twice",
        key: `qw:${ev.questionKey}`,
        text: "Second miss on this question. I can give a hint without the answer.",
        mood: "listening",
        actions: [
          {
            label: "Hint",
            action: {
              kind: "open",
              mode: "chat",
              prompt: "Give me a hint for the check question I just missed twice. Do not tell me the answer.",
            },
          },
        ],
      };
    }
    case "challenge-failed":
      return {
        rule: "challenge-failed",
        key: `ch:${ev.challengeId}:${ev.reason}`,
        text: `${trimEnd(ev.reasonText)}. I can explain what the grader checks, without the solution.`,
        mood: "concerned",
        actions: [
          {
            label: "Ask Ket",
            action: {
              kind: "open",
              mode: "explain",
              prompt: `My challenge submission failed: ${trimEnd(ev.reasonText)}. Explain what the grader checks, without giving the solution.`,
            },
          },
        ],
      };
    case "lesson-finished":
      return {
        rule: "lesson-finished",
        key: `lf:${ev.lessonId}`,
        text: `Lesson done: ${trimEnd(ev.title)}.`,
        mood: "celebrating",
        actions: [{ label: "Open my plan", action: { kind: "link", href: "/plan" } }],
      };
    case "goal-met":
      return {
        rule: "goal-met",
        key: `gm:${ev.day}`,
        text: `Daily goal met: ${ev.target} of ${ev.target}.`,
        mood: "celebrating",
        actions: [],
        daily: true,
      };
    case "review-due":
      return {
        rule: "review-due",
        key: `rd:${ev.day}`,
        text: `${ev.count} ${ev.count === 1 ? "concept" : "concepts"} due for review today.`,
        mood: "idle",
        actions: [{ label: "Review now", action: { kind: "link", href: "/dashboard#reviews" } }],
        daily: true,
      };
    case "streak-broken":
      return {
        rule: "streak-broken",
        key: `sb:${ev.day}`,
        text: `Your ${ev.previous}-day streak ended yesterday. One lesson today starts a new one.`,
        mood: "concerned",
        actions: [{ label: "Pick a lesson", action: { kind: "open", mode: "today" } }],
        daily: true,
      };
    case "activity":
      return null;
  }
}

/**
 * Pure. Order: counters update, then Quiet, panel open, cooldown, key repeat.
 * A dropped nudge is not queued. The caller stores the returned state.
 */
export function evaluate(
  state: NudgeState,
  e: StampedKetEvent,
  opts: { quiet: boolean; panelOpen: boolean },
): { state: NudgeState; nudge: Nudge | null } {
  let next = state;
  if (e.event.type === "check-wrong") {
    const k = e.event.questionKey;
    next = { ...state, wrongCounts: { ...state.wrongCounts, [k]: (state.wrongCounts[k] ?? 0) + 1 } };
  }

  const c = candidateFor(e, next.wrongCounts);
  if (!c) return { state: next, nudge: null };
  if (opts.quiet || opts.panelOpen) return { state: next, nudge: null };
  if (next.lastShownAt !== null && e.at - next.lastShownAt < NUDGE_COOLDOWN_MS) {
    return { state: next, nudge: null };
  }
  const seen = next.lastByKey[c.key];
  if (seen !== undefined && (c.daily || e.at - seen < KEY_REPEAT_MS)) {
    return { state: next, nudge: null };
  }

  const nudge: Nudge = {
    id: `${c.rule}:${c.key}:${e.at}`,
    rule: c.rule,
    key: c.key,
    text: c.text,
    mood: c.mood,
    actions: c.actions,
    at: e.at,
  };
  return {
    state: { ...next, lastShownAt: e.at, lastByKey: { ...next.lastByKey, [c.key]: e.at } },
    nudge,
  };
}
