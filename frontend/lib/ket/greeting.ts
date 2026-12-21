import type { CompanionState } from "../api/types";
import { LESSON_OUTLINE, lessonHref, outlineById } from "../../content/curriculum";
import type { KetLine } from "./store";

const DAY_MS = 86_400_000;

function firstName(state: CompanionState): string | null {
  const word = state.user.displayName?.trim().split(/\s+/)[0];
  return word ? word : null;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function link(label: string, href: string): KetLine["action"] {
  return { label, action: { kind: "link", href } };
}

function daysAgo(iso: string, now: Date): string {
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS);
  if (!Number.isFinite(days) || days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

export function greeting(state: CompanionState, now: Date): KetLine {
  const name = firstName(state);
  const say = (plain: string, named: string): string => (name ? `${name}, ${named}` : plain);

  const { streak, reviews } = state;
  if (streak.brokenYesterday) {
    return {
      text: say(
        `Your ${streak.previous}-day streak ended yesterday. One lesson today starts a new one.`,
        `your ${streak.previous}-day streak ended yesterday. One lesson today starts a new one.`,
      ),
      mood: "concerned",
      action: link("Pick a lesson", "/learn"),
    };
  }

  if (reviews.dueCount > 0) {
    const n = reviews.dueCount;
    const titles = reviews.due.slice(0, 2).map((d) => d.title);
    const rest = n - titles.length;
    let which = "";
    if (titles.length > 0) {
      which = ` ${titles.join(" and ")}`;
      if (rest > 0) which += ` and ${rest} more`;
      which = `:${which}`;
    }
    const base = `${n} ${plural(n, "concept is", "concepts are")} due for review today${which}.`;
    return {
      text: name ? `${name}, ${base}` : base,
      mood: "idle",
      action: link("Review now", "/dashboard#reviews"),
    };
  }

  const weak = state.weakConcepts[0];
  if (weak) {
    const lesson = outlineById(weak.lessonId);
    const lessonPart = lesson ? ` The lesson is ${lesson.title}.` : "";
    const times = `${weak.lapses} ${plural(weak.lapses, "time", "times")}`;
    const base = `${weak.title} has slipped ${times}.${lessonPart}`;
    return {
      text: name ? `${name}, ${base}` : base,
      mood: "listening",
      action: link("Open lesson", lessonHref(weak.lessonId)),
    };
  }

  const item = state.studyPlan?.today.find((i) => !i.done);
  if (item) {
    const mins = `${item.minutes} ${plural(item.minutes, "minute", "minutes")}`;
    const href = item.kind === "lesson" ? lessonHref(item.ref) : "/plan";
    return {
      text: say(
        `Today's plan starts with ${item.title}, about ${mins}.`,
        `today's plan starts with ${item.title}, about ${mins}.`,
      ),
      mood: "idle",
      action: link(item.kind === "lesson" ? "Open lesson" : "Open my plan", href),
    };
  }

  const last = state.lastActivity;
  if (last) {
    const when = daysAgo(last.at, now);
    return {
      text: say(
        `You were on ${last.title} ${when}.`,
        `you were on ${last.title} ${when}.`,
      ),
      mood: "idle",
      action: null,
    };
  }

  const first = LESSON_OUTLINE[0];
  const mins = `${first.minutes} ${plural(first.minutes, "minute", "minutes")}`;
  return {
    text: say(`Start with ${first.title}, about ${mins}.`, `start with ${first.title}, about ${mins}.`),
    mood: "idle",
    action: link("Open lesson", lessonHref(first.id)),
  };
}

export function streakLabel(s: CompanionState["streak"]): string {
  return s.current > 0 ? `${s.current}-day streak` : "No streak yet";
}

export function goalLabel(g: CompanionState["dailyGoal"]): string {
  return g.met ? `Goal met: ${g.done} of ${g.target}` : `${g.done} of ${g.target} today`;
}
