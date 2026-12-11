import { cn } from "@/lib/ui/cn";

export function Wordmark({ className, mark = true }: { className?: string; mark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      {mark ? (
        <span aria-hidden="true" className="font-mono text-small text-accent-ink">
          ⟨ψ|
        </span>
      ) : null}
      <span className="font-wordmark text-sub text-ink">qMentor</span>
    </span>
  );
}
