"use client";

import { useSyncExternalStore } from "react";
import type { Framework, LessonId, ModuleId, CodeRunResult } from "../api/types";

export type TutorMode = "chat" | "explain" | "debug" | "optimize" | "recommend";

export interface TutorPageContext {
  lesson?: { id: LessonId; title: string; moduleId: ModuleId };
  code?: {
    framework: Framework | "qasm";
    source: string;
    lastRun?: CodeRunResult | null;
  };
  challengeId?: string;
}

// ---- page context ----

const EMPTY_CONTEXT: TutorPageContext = {};
let context: TutorPageContext = EMPTY_CONTEXT;
const contextListeners = new Set<() => void>();

function emitContext(next: TutorPageContext): void {
  context = next;
  contextListeners.forEach((l) => l());
}

export function publishTutorContext(ctx: Partial<TutorPageContext>): void {
  emitContext({ ...context, ...ctx });
}

export function clearTutorContext(keys: (keyof TutorPageContext)[]): void {
  const next = { ...context };
  let changed = false;
  for (const k of keys) {
    if (k in next) {
      delete next[k];
      changed = true;
    }
  }
  if (changed) emitContext(next);
}

function subscribeContext(l: () => void): () => void {
  contextListeners.add(l);
  return () => {
    contextListeners.delete(l);
  };
}

export function useTutorContext(): TutorPageContext {
  return useSyncExternalStore(
    subscribeContext,
    () => context,
    () => EMPTY_CONTEXT,
  );
}

// ---- dock ----

interface DockState {
  open: boolean;
  request: { mode: TutorMode; prompt?: string; nonce: number } | null;
}

const CLOSED: DockState = { open: false, request: null };
let dock: DockState = CLOSED;
let nonce = 0;
const dockListeners = new Set<() => void>();

function emitDock(next: DockState): void {
  dock = next;
  dockListeners.forEach((l) => l());
}

export function openTutor(req?: { mode?: TutorMode; prompt?: string }): void {
  if (req) {
    nonce += 1;
    emitDock({
      open: true,
      request: { mode: req.mode ?? "chat", prompt: req.prompt, nonce },
    });
  } else {
    emitDock({ open: true, request: dock.request });
  }
}

export function closeTutor(): void {
  if (dock.open) emitDock({ ...dock, open: false });
}

export function toggleTutor(): void {
  if (dock.open) closeTutor();
  else openTutor();
}

function subscribeDock(l: () => void): () => void {
  dockListeners.add(l);
  return () => {
    dockListeners.delete(l);
  };
}

export function useTutorDock(): DockState {
  return useSyncExternalStore(
    subscribeDock,
    () => dock,
    () => CLOSED,
  );
}
