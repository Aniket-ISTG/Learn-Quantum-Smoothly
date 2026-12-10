import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

const TONE = {
  neutral: "text-fg-muted border-line bg-bg-sunken",
  accent: "text-accent border-accent/45 bg-accent/10",
  violet: "text-accent-2 border-accent-2/45 bg-accent-2/10",
  success: "text-success border-success/45 bg-success/10",
  warning: "text-warning border-warning/45 bg-warning/10",
  danger: "text-danger border-danger/45 bg-danger/10",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm border px-1.5 py-0.5 font-mono tabular-nums text-[11px] leading-4",
        TONE[tone],
      )}
    >
      {children}
    </span>
  );
}
