"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

type Tone = "info" | "success" | "error";
interface ToastInput {
  title: string;
  description?: string;
  tone?: Tone;
}
interface ToastItem extends ToastInput {
  id: number;
}

const DURATION_MS = 5000;
const TONES: Record<Tone, string> = {
  info: "border-line-strong",
  success: "border-success/45",
  error: "border-danger/45",
};
const NOOP: { toast(t: ToastInput): void } = { toast() {} };

const ToastContext = createContext<{ toast(t: ToastInput): void }>(NOOP);

export function useToast(): { toast(t: ToastInput): void } {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const t = timers.current.get(id);
    if (t) clearTimeout(t);
    timers.current.delete(id);
    setItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const toast = useCallback(
    (t: ToastInput) => {
      const id = nextId.current++;
      setItems((prev) => [...prev.slice(-3), { ...t, id }]);
      timers.current.set(id, setTimeout(() => dismiss(id), DURATION_MS));
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const t of map.values()) clearTimeout(t);
      map.clear();
    };
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 max-w-[calc(100vw-32px)] flex-col gap-2"
      >
        {items.map((i) => (
          <div
            key={i.id}
            className={cn(
              "enter pointer-events-auto flex items-start gap-3 rounded-md border bg-bg-raised px-3 py-2.5 shadow-[0_24px_64px_-12px_rgb(0_0_0/0.6)]",
              TONES[i.tone ?? "info"],
            )}
          >
            <div className="min-w-0 flex-1">
              <p className="text-small font-medium text-fg">{i.title}</p>
              {i.description && (
                <p className="mt-0.5 text-caption text-fg-muted">{i.description}</p>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(i.id)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-fg-muted hover:text-fg"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
