"use client";

import { useEffect } from "react";
import type { Nudge } from "@/lib/ket/nudges";
import type { KetActionButton } from "@/lib/ket/store";
import type { Rect } from "@/lib/ket/placement";
import { IconButton } from "@/components/ui/button";
import { KetFigure } from "@/components/ket/ket-figure";

export const BUBBLE_MS = 15_000;

interface KetBubbleProps {
  nudge: Nudge;
  rect: Rect;
  onDismiss(): void;
  onAction(a: KetActionButton): void;
  onQuiet(): void;
}

/** A nudge placed by the shell. Hides itself after 15 s; Escape dismisses it. */
export function KetBubble({ nudge, rect, onDismiss, onAction, onQuiet }: KetBubbleProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, BUBBLE_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
    };
  }, [nudge.id, onDismiss]);

  return (
    <div
      role="status"
      style={{ left: rect.x, top: rect.y, width: rect.w }}
      className="enter fixed z-30 flex gap-3 rounded-xl border border-line bg-card p-3 shadow-float"
    >
      <KetFigure mood={nudge.mood} size={32} className="mt-0.5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-small text-ink">{nudge.text}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {nudge.actions.slice(0, 2).map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => onAction(a)}
              className="text-small text-accent-ink underline underline-offset-2"
            >
              {a.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onQuiet}
            className="text-small text-ink-2 underline underline-offset-2 hover:text-ink"
          >
            Quiet mode
          </button>
        </div>
      </div>
      <IconButton icon="x" label="Dismiss" size="sm" onClick={onDismiss} />
    </div>
  );
}
