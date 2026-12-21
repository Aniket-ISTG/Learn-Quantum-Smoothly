"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSession } from "@/lib/auth/use-session";
import { emitKetEvent, subscribeKetEvents, type StampedKetEvent } from "@/lib/ket/events";
import { useKet } from "@/lib/ket/hooks";
import {
  evaluate,
  INITIAL_NUDGE_STATE,
  type Nudge,
  type NudgeState,
} from "@/lib/ket/nudges";
import { bubbleCandidates, placeBubble, type Rect } from "@/lib/ket/placement";
import { openKet, resetKet, setKetMood, type KetActionButton } from "@/lib/ket/store";
import { resetCompanion, useCompanion } from "@/lib/ket/use-companion";
import type { CompanionState } from "@/lib/api/types";
import { KetBubble, BUBBLE_MS } from "@/components/ket/ket-bubble";
import { setKetWaiting } from "@/components/ket/ket-launcher";
import { KetPanel } from "@/components/ket/ket-panel";

const NUDGE_KEY = "lqs.ket.nudges.";
const MAX_NOTICED = 5;
const BUBBLE_WIDTH = 320;

function loadNudgeState(userId: string): NudgeState {
  try {
    const raw = sessionStorage.getItem(NUDGE_KEY + userId);
    if (!raw) return INITIAL_NUDGE_STATE;
    const p = JSON.parse(raw) as Partial<NudgeState>;
    return {
      lastShownAt: typeof p.lastShownAt === "number" ? p.lastShownAt : null,
      lastByKey: p.lastByKey ?? {},
      wrongCounts: p.wrongCounts ?? {},
    };
  } catch {
    return INITIAL_NUDGE_STATE;
  }
}

function saveNudgeState(userId: string, s: NudgeState): void {
  try {
    sessionStorage.setItem(NUDGE_KEY + userId, JSON.stringify(s));
  } catch {
    // storage blocked: the cooldown then lasts for this page only
  }
}

/** Which user (or "" when signed out) the chat history and nudge state in this tab belong to. */
const OWNER_KEY = "lqs.ket.owner";

/** Sign-out reset list (finding f05-A4): chat history, nudge state, companion cache, Ket store. */
function clearUserTraces(): void {
  try {
    const drop: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (
        k &&
        (k === "lqs.tutor.history" || k.startsWith("lqs.lesson.chat.") || k.startsWith(NUDGE_KEY))
      ) {
        drop.push(k);
      }
    }
    drop.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // storage blocked: nothing was stored
  }
  resetCompanion();
  resetKet();
  setKetWaiting(false);
}

function visibleAvoidRects(): Rect[] {
  const out: Rect[] = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  document.querySelectorAll("[data-ket-avoid]").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    if (r.right < 0 || r.bottom < 0 || r.left > vw || r.top > vh) return;
    out.push({ x: r.left, y: r.top, w: r.width, h: r.height });
  });
  return out;
}

function estimateHeight(n: Nudge, width: number): number {
  const perLine = Math.max(16, Math.floor((width - 96) / 7));
  return 64 + Math.ceil(n.text.length / perLine) * 20;
}

function dayKey(now: Date, zone: string): string {
  try {
    return now.toLocaleDateString("en-CA", { timeZone: zone });
  } catch {
    return now.toLocaleDateString("en-CA");
  }
}

interface Placed {
  nudge: Nudge;
  rect: Rect;
}

function KetShellBody({ userId }: { userId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const ket = useKet();
  const companion = useCompanion();
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [noticed, setNoticed] = useState<Nudge[]>([]);

  const nudgeState = useRef<NudgeState | null>(null);
  const live = useRef({ quiet: companion.quiet, panelOpen: ket.open });
  useEffect(() => {
    live.current = { quiet: companion.quiet, panelOpen: ket.open };
  });

  // Events, then evaluate, then placement. Nothing else pops UI unasked.
  useEffect(() => {
    if (nudgeState.current === null) nudgeState.current = loadNudgeState(userId);
    return subscribeKetEvents((e: StampedKetEvent) => {
      const state = nudgeState.current ?? INITIAL_NUDGE_STATE;
      const out = evaluate(state, e, live.current);
      nudgeState.current = out.state;
      saveNudgeState(userId, out.state);
      const nudge = out.nudge;
      if (!nudge) return;
      const width = Math.min(BUBBLE_WIDTH, window.innerWidth - 16);
      const size = { w: width, h: estimateHeight(nudge, width) };
      const spot = placeBubble(
        bubbleCandidates({ w: window.innerWidth, h: window.innerHeight }, size),
        visibleAvoidRects(),
      );
      if (spot) {
        setPlaced({ nudge, rect: spot });
        setKetMood(nudge.mood, BUBBLE_MS);
      } else {
        setNoticed((prev) => [nudge, ...prev].slice(0, MAX_NOTICED));
        setKetWaiting(true);
      }
    });
  }, [userId]);

  // Companion-derived events, once per day each.
  const prevMet = useRef<boolean | null>(null);
  const data: CompanionState | null = companion.data;
  useEffect(() => {
    if (!data) return;
    const day = dayKey(new Date(), data.settings.timezone);
    const fired = (type: string): boolean => {
      const k = `lqs.ket.derived.${userId}.${type}`;
      try {
        if (sessionStorage.getItem(k) === day) return true;
        sessionStorage.setItem(k, day);
      } catch {
        // storage blocked: evaluate() still dedupes by key
      }
      return false;
    };
    if (data.reviews.dueCount > 0 && !fired("review-due")) {
      emitKetEvent({ type: "review-due", count: data.reviews.dueCount, day });
    }
    if (data.streak.brokenYesterday && data.streak.previous > 0 && !fired("streak-broken")) {
      emitKetEvent({ type: "streak-broken", previous: data.streak.previous, day });
    }
    const met = data.dailyGoal.met;
    if (met && prevMet.current === false && !fired("goal-met")) {
      emitKetEvent({ type: "goal-met", target: data.dailyGoal.target, day });
    }
    prevMet.current = met;
  }, [data, userId]);

  // The panel took over: a waiting dot and a visible bubble are both stale.
  useEffect(() => {
    if (!ket.open) return;
    setKetWaiting(false);
  }, [ket.open]);

  // Panel opened, quiet turned on or page changed: drop the placed nudge so it cannot
  // reappear later at a stale rect. Adjusted during render, not in an effect.
  const panelOpen = ket.open;
  const quietOn = companion.quiet;
  const [seen, setSeen] = useState({ panelOpen, quietOn, pathname });
  if (seen.panelOpen !== panelOpen || seen.quietOn !== quietOn || seen.pathname !== pathname) {
    setSeen({ panelOpen, quietOn, pathname });
    if (placed && (panelOpen || quietOn || seen.pathname !== pathname)) setPlaced(null);
  }
  const shown = panelOpen ? null : placed;

  const dismiss = useCallback(() => setPlaced(null), []);
  const act = useCallback(
    (a: KetActionButton) => {
      setPlaced(null);
      if (a.action.kind === "link") router.push(a.action.href);
      else openKet({ mode: a.action.mode, prompt: a.action.prompt });
    },
    [router],
  );
  const quiet = useCallback(() => {
    setPlaced(null);
    void companion.setQuiet(true);
  }, [companion]);

  return (
    <>
      {shown ? (
        <KetBubble nudge={shown.nudge} rect={shown.rect} onDismiss={dismiss} onAction={act} onQuiet={quiet} />
      ) : null}
      <KetPanel noticed={noticed} />
    </>
  );
}

/**
 * Mounted once in the signed-in layout. Signed out it renders only the panel (chat works
 * without auth) and no nudges. A different user starts from empty state.
 */
export function KetShell() {
  const session = useSession();
  const userId = session.user?.id ?? null;
  const prev = useRef<string | null>(null);

  // Layout effect: it runs before any passive effect, so the remounted panel's chat-history
  // load never sees the previous user's storage.
  // The owner of what this tab stored is remembered too, so a session that ended while the page
  // was closed (expiry, sign-out in another tab) is still cleared before the next person signs in.
  useLayoutEffect(() => {
    const me = userId ?? "";
    let owner: string | null = null;
    try {
      owner = sessionStorage.getItem(OWNER_KEY);
    } catch {
      // storage blocked: only the in-memory check below applies
    }
    if ((prev.current !== null && prev.current !== userId) || (owner !== null && owner !== me)) clearUserTraces();
    try {
      sessionStorage.setItem(OWNER_KEY, me);
    } catch {
      // storage blocked
    }
    prev.current = userId;
  }, [userId]);

  if (userId === null) return <KetPanel />;
  return <KetShellBody key={userId} userId={userId} />;
}
