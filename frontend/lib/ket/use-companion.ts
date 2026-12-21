"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useSession } from "../auth/use-session";
import { api } from "../api/index";
import { ApiError } from "../api/client";
import type { CompanionState, SettingsPatch } from "../api/types";
import type { ResourceStatus } from "../api/use-resource";
import { subscribeKetEvents } from "./events";

const QUIET_KEY = "lqs.ket.quiet";
const RETRY_MS = 30_000;

interface CompanionSnapshot {
  status: ResourceStatus;
  data: CompanionState | null;
  error: ApiError | null;
  quiet: boolean;
}

export interface UseCompanion {
  status: ResourceStatus;
  data: CompanionState | null;
  error: ApiError | null;
  quiet: boolean;
  reload(): void;
  setQuiet(q: boolean): Promise<void>;
  setDailyGoal(n: number): Promise<void>;
}

const SERVER: CompanionSnapshot = { status: "idle", data: null, error: null, quiet: false };

function readMirror(): boolean {
  try {
    return globalThis.localStorage?.getItem(QUIET_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMirror(q: boolean): void {
  try {
    globalThis.localStorage?.setItem(QUIET_KEY, q ? "1" : "0");
  } catch {
    // storage blocked: the server copy still holds
  }
}

function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  return new ApiError({
    kind: "network",
    message: e instanceof Error ? e.message : "Something went wrong.",
    code: "NETWORK",
  });
}

let snap: CompanionSnapshot = SERVER;
let inflight = false;
let epoch = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let unsubEvents: (() => void) | null = null;
let timezoneSent = false;
const listeners = new Set<() => void>();

function publish(next: Omit<CompanionSnapshot, "quiet">): void {
  snap = { ...next, quiet: next.data ? next.data.settings.ketQuiet : readMirror() };
  listeners.forEach((l) => l());
}

function clearRetry(): void {
  if (retryTimer !== null) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function browserZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

function sendTimezoneOnce(data: CompanionState, myEpoch: number): void {
  if (timezoneSent || data.settings.updatedAt !== null) return;
  const zone = browserZone();
  if (!zone || zone === data.settings.timezone) return;
  timezoneSent = true;
  api.settings
    .update({ timezone: zone })
    .then(({ settings }) => {
      if (myEpoch !== epoch || !snap.data) return;
      publish({ ...snap, data: { ...snap.data, settings } });
    })
    .catch(() => {
      // one attempt only; the next sign-in tries again
    });
}

function fetchState(refresh: boolean): void {
  if (inflight) return;
  const myEpoch = epoch;
  inflight = true;
  clearRetry();
  if (!refresh) publish({ status: "loading", data: null, error: null });
  api.companion
    .state()
    .then((data) => {
      if (myEpoch !== epoch) return;
      publish({ status: "success", data, error: null });
      sendTimezoneOnce(data, myEpoch);
    })
    .catch((e: unknown) => {
      if (myEpoch !== epoch) return;
      const error = toApiError(e);
      if (refresh && snap.data) {
        // keep what we show; a later event or reload tries again
        if (error.code === "AUTH_UNAVAILABLE") scheduleRetry();
        return;
      }
      publish({ status: "error", data: null, error });
      if (error.code === "AUTH_UNAVAILABLE") scheduleRetry();
    })
    .finally(() => {
      if (myEpoch === epoch) inflight = false;
    });
}

function scheduleRetry(): void {
  clearRetry();
  const myEpoch = epoch;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (myEpoch === epoch) fetchState(snap.data !== null);
  }, RETRY_MS);
}

function loadCompanion(): void {
  if (!unsubEvents) {
    unsubEvents = subscribeKetEvents(({ event }) => {
      if (event.type === "activity" || event.type === "lesson-finished") fetchState(true);
    });
  }
  if (snap.status === "success" || snap.status === "loading") return;
  fetchState(false);
}

export function resetCompanion(): void {
  epoch += 1;
  inflight = false;
  timezoneSent = false;
  clearRetry();
  unsubEvents?.();
  unsubEvents = null;
  if (snap.status !== "idle" || snap.data !== null) publish({ status: "idle", data: null, error: null });
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const getSnapshot = (): CompanionSnapshot => snap;
const getServerSnapshot = (): CompanionSnapshot => SERVER;

async function save(
  patch: SettingsPatch,
  apply: (d: CompanionState) => CompanionState,
  undo: (d: CompanionState) => CompanionState,
): Promise<void> {
  const myEpoch = epoch;
  const before = snap.data;
  if (!before) return;
  publish({ status: snap.status, data: apply(before), error: null });
  if ("ketQuiet" in patch) writeMirror(Boolean(patch.ketQuiet));
  try {
    await api.settings.update(patch);
  } catch {
    if (myEpoch !== epoch || !snap.data) return;
    publish({ status: snap.status, data: undo(snap.data), error: null });
    if ("ketQuiet" in patch) writeMirror(snap.quiet);
  }
}

export function useCompanion(): UseCompanion {
  const session = useSession();
  const view = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const signedIn = session.status === "signed-in";
  const signedOut = session.status === "signed-out" || session.status === "unconfigured";

  useEffect(() => {
    if (signedOut) resetCompanion();
    else if (signedIn) loadCompanion();
  }, [signedIn, signedOut]);

  const reload = useCallback(() => {
    resetCompanion();
    loadCompanion();
  }, []);

  const setQuiet = useCallback(async (q: boolean) => {
    const prev = snap.data?.settings.ketQuiet ?? false;
    await save(
      { ketQuiet: q },
      (d) => ({ ...d, settings: { ...d.settings, ketQuiet: q } }),
      (d) => ({ ...d, settings: { ...d.settings, ketQuiet: prev } }),
    );
  }, []);

  const setDailyGoal = useCallback(async (n: number) => {
    const prev = snap.data?.settings.dailyGoal ?? n;
    const prevTarget = snap.data?.dailyGoal.target ?? n;
    await save(
      { dailyGoal: n },
      (d) => ({
        ...d,
        settings: { ...d.settings, dailyGoal: n },
        dailyGoal: { ...d.dailyGoal, target: n, met: d.dailyGoal.done >= n },
      }),
      (d) => ({
        ...d,
        settings: { ...d.settings, dailyGoal: prev },
        dailyGoal: { ...d.dailyGoal, target: prevTarget, met: d.dailyGoal.done >= prevTarget },
      }),
    );
  }, []);

  const shown = signedIn ? view : SERVER;
  return {
    status: shown.status,
    data: shown.data,
    error: shown.error,
    quiet: signedIn ? shown.quiet : false,
    reload,
    setQuiet,
    setDailyGoal,
  };
}
