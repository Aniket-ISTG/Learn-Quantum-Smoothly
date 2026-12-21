"use client";

import { useSyncExternalStore } from "react";
import { useSession } from "@/lib/auth/use-session";
import { useKet } from "@/lib/ket/hooks";
import { toggleKet } from "@/lib/ket/store";
import { useCompanion } from "@/lib/ket/use-companion";
import { streakLabel } from "@/lib/ket/greeting";
import { KetFigure } from "@/components/ket/ket-figure";
import { cn } from "@/lib/ui/cn";

let waiting = false;
const listeners = new Set<() => void>();

/** The shell sets this when a nudge found no free corner. The launcher shows a dot. */
export function setKetWaiting(next: boolean): void {
  if (waiting === next) return;
  waiting = next;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useKetWaiting(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => waiting,
    () => false,
  );
}

/** Top bar button that opens Ket's panel. Signed out: not rendered. */
export function KetLauncher() {
  const session = useSession();
  const ket = useKet();
  const { data } = useCompanion();
  const dot = useKetWaiting();
  if (session.status !== "signed-in") return null;

  const current = data?.streak.current ?? 0;
  const label = data && current > 0 ? `Open Ket, ${streakLabel(data.streak)}` : "Open Ket";

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={ket.open}
      onClick={toggleKet}
      className={cn(
        "relative inline-flex h-8 items-center gap-1.5 rounded-md border border-transparent px-1.5 text-ink-2 transition-colors duration-150 hover:bg-raised hover:text-ink",
        ket.open && "border-line bg-raised text-ink",
      )}
    >
      <KetFigure mood={ket.mood} size={24} />
      {data && current > 0 ? (
        <span className="font-mono text-meta tabular-nums">{current}</span>
      ) : null}
      {dot && !ket.open ? (
        <span aria-hidden className="absolute right-0.5 top-0.5 size-2 rounded-full bg-accent" />
      ) : null}
    </button>
  );
}
