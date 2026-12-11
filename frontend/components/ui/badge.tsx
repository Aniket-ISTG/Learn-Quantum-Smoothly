import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

const TONE = {
  neutral: "text-ink-3",
  accent: "text-accent-ink",
  violet: "text-ink-3",
  success: "text-positive",
  warning: "text-warning",
  danger: "text-negative",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center font-mono tabular-nums text-meta", TONE[tone])}>
      {children}
    </span>
  );
}
