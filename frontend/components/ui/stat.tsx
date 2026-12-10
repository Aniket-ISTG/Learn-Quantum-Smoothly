"use client";

import { cn } from "@/lib/ui/cn";
import { useCountUp, useInView } from "@/lib/ui/motion";

const DELTA = { success: "text-success", danger: "text-danger", neutral: "text-fg-muted" } as const;

export function Stat({
  label,
  value,
  format,
  delta,
}: {
  label: string;
  value: number;
  format?: (n: number) => string;
  delta?: { text: string; tone: "success" | "danger" | "neutral" };
}) {
  const [ref, inView] = useInView<HTMLDivElement>();
  const n = useCountUp(value, { start: inView, decimals: Number.isInteger(value) ? 0 : 2 });
  return (
    <div ref={ref} className="flex flex-col gap-1">
      <span className="text-label text-fg-faint">{label}</span>
      <span className="font-mono tabular-nums text-h3 text-fg">{format ? format(n) : n}</span>
      {delta ? (
        <span className={cn("font-mono tabular-nums text-caption", DELTA[delta.tone])}>{delta.text}</span>
      ) : null}
    </div>
  );
}
