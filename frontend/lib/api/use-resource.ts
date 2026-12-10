"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSession } from "../auth/use-session";
import { api } from "./index";
import { ApiError } from "./client";
import type { Me } from "./types";

export type ResourceStatus = "idle" | "loading" | "empty" | "error" | "success";

export interface Resource<T> {
  status: ResourceStatus;
  data: T | null;
  error: ApiError | null;
  reload(): void;
}

interface Settled<T> {
  key: string;
  run: number;
  data: T | null;
  error: ApiError | null;
}

function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  return new ApiError({
    kind: "network",
    message: e instanceof Error ? e.message : "Something went wrong.",
    code: "NETWORK",
  });
}

export function useResource<T>(
  key: string | null,
  fetcher: (signal: AbortSignal) => Promise<T>,
  opts?: { isEmpty?: (d: T) => boolean },
): Resource<T> {
  const [run, setRun] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  // Latest fetcher/isEmpty without re-triggering the effect.
  const fetcherRef = useRef(fetcher);
  const isEmptyRef = useRef(opts?.isEmpty);
  const isEmpty = opts?.isEmpty;
  useEffect(() => {
    fetcherRef.current = fetcher;
    isEmptyRef.current = isEmpty;
  });

  useEffect(() => {
    if (key === null) return;
    const ctrl = new AbortController();
    fetcherRef
      .current(ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) setSettled({ key, run, data, error: null });
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setSettled({ key, run, data: null, error: toApiError(e) });
      });
    return () => ctrl.abort();
  }, [key, run]);

  const reload = useCallback(() => setRun((n) => n + 1), []);

  if (key === null) return { status: "idle", data: null, error: null, reload };
  if (!settled || settled.key !== key || settled.run !== run) {
    return { status: "loading", data: null, error: null, reload };
  }
  if (settled.error) {
    return { status: "error", data: null, error: settled.error, reload };
  }
  const data = settled.data as T;
  const empty = isEmpty ? isEmpty(data) : false;
  return { status: empty ? "empty" : "success", data, error: null, reload };
}

// ---- useMe: module-level cache, one shared request ----

interface MeState {
  status: ResourceStatus;
  data: Me | null;
  error: ApiError | null;
}

const IDLE_ME: MeState = { status: "idle", data: null, error: null };
let meState: MeState = IDLE_ME;
let meInflight: Promise<void> | null = null;
let meEpoch = 0;
const meListeners = new Set<() => void>();

function setMe(next: MeState): void {
  meState = next;
  meListeners.forEach((l) => l());
}

function loadMe(): void {
  if (meInflight || meState.status === "success" || meState.status === "loading") return;
  const epoch = meEpoch;
  setMe({ status: "loading", data: null, error: null });
  meInflight = api
    .me()
    .then((me) => {
      if (epoch === meEpoch) setMe({ status: "success", data: me, error: null });
    })
    .catch((e: unknown) => {
      if (epoch === meEpoch) setMe({ status: "error", data: null, error: toApiError(e) });
    })
    .finally(() => {
      if (epoch === meEpoch) meInflight = null;
    });
}

function resetMe(): void {
  meEpoch += 1;
  meInflight = null;
  if (meState !== IDLE_ME) setMe(IDLE_ME);
}

function subscribeMe(l: () => void): () => void {
  meListeners.add(l);
  return () => {
    meListeners.delete(l);
  };
}

const getMe = (): MeState => meState;
const getMeServer = (): MeState => IDLE_ME;

export function useMe(): Resource<Me> & { role: "learner" | "instructor" | null } {
  const session = useSession();
  const state = useSyncExternalStore(subscribeMe, getMe, getMeServer);
  const signedIn = session.status === "signed-in";
  const signedOut = session.status === "signed-out" || session.status === "unconfigured";

  useEffect(() => {
    if (signedOut) resetMe();
    else if (signedIn) loadMe();
  }, [signedIn, signedOut]);

  const reload = useCallback(() => {
    resetMe();
    loadMe();
  }, []);

  const view = signedIn ? state : IDLE_ME;
  return {
    status: view.status,
    data: view.data,
    error: view.error,
    reload,
    role: view.data?.user.role ?? null,
  };
}
