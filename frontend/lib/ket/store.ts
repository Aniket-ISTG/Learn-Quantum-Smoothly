export type KetMode =
  | "today"
  | "chat"
  | "explain"
  | "debug"
  | "optimize"
  | "recommend"
  | "generate"
  | "plan";

export type KetMood = "idle" | "listening" | "thinking" | "happy" | "concerned" | "celebrating";

export type KetAction =
  | { kind: "open"; mode: KetMode; prompt?: string }
  | { kind: "link"; href: string };

export interface KetActionButton {
  label: string;
  action: KetAction;
}

export interface KetLine {
  text: string;
  mood: KetMood;
  action: KetActionButton | null;
}

export interface KetRequest {
  mode: KetMode;
  prompt?: string;
  nonce: number;
  target: "panel" | "inline";
}

export interface KetState {
  open: boolean;
  request: KetRequest | null;
  mood: KetMood;
  moodUntil: number | null;
  inlineHost: string | null;
}

const INITIAL: KetState = {
  open: false,
  request: null,
  mood: "idle",
  moodUntil: null,
  inlineHost: null,
};

let state: KetState = INITIAL;
let nonce = 0;
let moodTimer: ReturnType<typeof setTimeout> | null = null;
let hosts: string[] = [];
const listeners = new Set<() => void>();

function emit(next: KetState): void {
  state = next;
  listeners.forEach((l) => l());
}

function clearMoodTimer(): void {
  if (moodTimer !== null) {
    clearTimeout(moodTimer);
    moodTimer = null;
  }
}

export function getKetState(): KetState {
  return state;
}

export function subscribeKet(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function openKet(req?: { mode?: KetMode; prompt?: string }): void {
  if (!req) {
    if (!state.open) emit({ ...state, open: true });
    return;
  }
  nonce += 1;
  const mode = req.mode ?? "chat";
  const inline = state.inlineHost !== null && (mode === "chat" || mode === "explain");
  emit({
    ...state,
    open: inline ? state.open : true,
    request: { mode, prompt: req.prompt, nonce, target: inline ? "inline" : "panel" },
  });
}

export function closeKet(): void {
  if (state.open) emit({ ...state, open: false });
}

export function toggleKet(): void {
  if (state.open) closeKet();
  else openKet();
}

export function setKetMood(mood: KetMood, ms?: number): void {
  clearMoodTimer();
  const timed = ms !== undefined && ms > 0 && mood !== "idle";
  if (timed) {
    moodTimer = setTimeout(() => {
      moodTimer = null;
      emit({ ...state, mood: "idle", moodUntil: null });
    }, ms);
  }
  emit({ ...state, mood, moodUntil: timed ? Date.now() + ms : null });
}

export function registerInlineHost(id: string): () => void {
  hosts = [...hosts, id];
  emit({ ...state, inlineHost: id });
  return () => {
    const i = hosts.lastIndexOf(id);
    if (i === -1) return;
    hosts = hosts.filter((_, j) => j !== i);
    emit({ ...state, inlineHost: hosts.length ? hosts[hosts.length - 1] : null });
  };
}

export function resetKet(): void {
  clearMoodTimer();
  hosts = [];
  emit(INITIAL);
}
