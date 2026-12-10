import { cn } from "@/lib/ui/cn";

export type DotStatus = "not-started" | "in-progress" | "mastered" | "completed" | "started";

const DOT: Record<DotStatus, { cls: string; label: string }> = {
  "not-started": { cls: "bg-fg-faint", label: "Not started" },
  "in-progress": { cls: "bg-warning", label: "In progress" },
  started: { cls: "bg-warning", label: "Started" },
  mastered: { cls: "bg-success", label: "Mastered" },
  completed: { cls: "bg-success", label: "Completed" },
};

export function StatusDot({ status }: { status: DotStatus }) {
  const d = DOT[status];
  return (
    <span
      role="img"
      aria-label={d.label}
      title={d.label}
      className={cn("inline-block h-2 w-2 shrink-0 rounded-full", d.cls)}
    />
  );
}

const TONE: Record<"accent" | "success" | "warning" | "danger", string> = {
  accent: "bg-accent",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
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
      className="h-1.5 w-full overflow-hidden rounded-sm bg-bg-sunken"
    >
      <div className={cn("h-full rounded-sm", TONE[tone])} style={{ width: `${frac * 100}%` }} />
    </div>
  );
}
