import { cn } from "@/lib/ui/cn";

const TONE = { accent: "bg-accent", success: "bg-success", warning: "bg-warning" } as const;

export function ProgressBar({
  value,
  label,
  tone = "accent",
}: {
  value: number;
  label: string;
  tone?: keyof typeof TONE;
}) {
  const v = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className="h-0.5 w-full overflow-hidden rounded-sm bg-line"
    >
      <div
        className={cn("h-full transition-[width] duration-240 ease-out", TONE[tone])}
        style={{ width: `${v * 100}%` }}
      />
    </div>
  );
}
