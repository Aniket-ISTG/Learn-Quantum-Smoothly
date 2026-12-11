import { cn } from "@/lib/ui/cn";

export type DotStatus = "not-started" | "in-progress" | "mastered" | "completed" | "started";

type DotLook = "empty" | "half" | "full";

const DOT: Record<DotStatus, { look: DotLook; label: string }> = {
  "not-started": { look: "empty", label: "Not started" },
  "in-progress": { look: "half", label: "In progress" },
  started: { look: "half", label: "Started" },
  mastered: { look: "full", label: "Mastered" },
  completed: { look: "full", label: "Completed" },
};

export function StatusDot({ status }: { status: DotStatus }) {
  const d = DOT[status];
  return (
    <span
      role="img"
      aria-label={d.label}
      title={d.label}
      className={cn(
        "relative inline-block h-2 w-2 shrink-0 overflow-hidden rounded-full border",
        d.look === "empty" ? "border-ink/30" : "border-ink",
        d.look === "full" && "bg-ink",
      )}
    >
      {d.look === "half" && <span className="absolute inset-y-0 left-0 w-1/2 bg-ink" />}
    </span>
  );
}

const TONE: Record<"accent" | "success" | "warning" | "danger", string> = {
  accent: "bg-accent",
  success: "bg-positive",
  warning: "bg-warning",
  danger: "bg-negative",
};

export interface BarMeterProps {
  value: number;
  max: number;
  label: string;
  tone?: keyof typeof TONE;
}

export function BarMeter({ value, max, label, tone = "accent" }: BarMeterProps) {
  const frac = max > 0 && Number.isFinite(value) ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(Math.max(value, 0), max)}
      className="h-1.5 w-full overflow-hidden rounded-sm bg-raised"
    >
      <div className={cn("h-full rounded-sm", TONE[tone])} style={{ width: `${frac * 100}%` }} />
    </div>
  );
}
