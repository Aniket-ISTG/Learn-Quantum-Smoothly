"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import type { ResourceStatus } from "@/lib/api/use-resource";
import type { ConceptId, ConceptInfo, ConceptsResponse } from "@/lib/api/types";

interface State {
  status: ResourceStatus;
  byId: ReadonlyMap<ConceptId, ConceptInfo>;
  lessons: ConceptsResponse["lessons"];
}

const IDLE: State = { status: "idle", byId: new Map(), lessons: [] };
let state: State = IDLE;
let inflight = false;
const listeners = new Set<() => void>();

function set(next: State): void {
  state = next;
  listeners.forEach((l) => l());
}

function load(): void {
  // One shared request per page load. A failed load is retried on the next mount.
  if (inflight || state.status === "success" || state.status === "empty") return;
  inflight = true;
  set({ ...IDLE, status: "loading" });
  api.concepts
    .list()
    .then((res) =>
      set({
        status: res.concepts.length === 0 ? "empty" : "success",
        byId: new Map(res.concepts.map((c) => [c.id, c])),
        lessons: res.lessons,
      }),
    )
    .catch(() => set({ ...IDLE, status: "error" }))
    .finally(() => {
      inflight = false;
    });
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const getSnapshot = (): State => state;
const getServerSnapshot = (): State => IDLE;

export function useConcepts(): State {
  const s = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useEffect(() => {
    load();
  }, []);
  return s;
}
