"use client";

import { useSyncExternalStore } from "react";
import {
  closeKet,
  getKetState,
  openKet,
  subscribeKet,
  toggleKet,
  type KetMode,
  type KetState,
} from "../ket/store";
import type { Framework, LessonId, ModuleId, CodeRunResult } from "../api/types";

export type TutorMode = Exclude<KetMode, "today">;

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

// ---- dock (delegates to the Ket store) ----

interface DockState {
  open: boolean;
  request: { mode: TutorMode; prompt?: string; nonce: number } | null;
}

const CLOSED: DockState = { open: false, request: null };
let lastKet: KetState | null = null;
let lastDock: DockState = CLOSED;

function dockSnapshot(): DockState {
  const ket = getKetState();
  if (ket === lastKet) return lastDock;
  lastKet = ket;
  const r = ket.request;
  const request =
    r && r.target === "panel" && r.mode !== "today"
      ? { mode: r.mode, prompt: r.prompt, nonce: r.nonce }
      : null;
  if (lastDock.open === ket.open && lastDock.request?.nonce === request?.nonce) {
    return lastDock;
  }
  lastDock = { open: ket.open, request };
  return lastDock;
}

export function openTutor(req?: { mode?: TutorMode; prompt?: string }): void {
  openKet(req);
}

export function closeTutor(): void {
  closeKet();
}

export function toggleTutor(): void {
  toggleKet();
}

export function useKetDock(): DockState {
  return useSyncExternalStore(subscribeKet, dockSnapshot, () => CLOSED);
}

