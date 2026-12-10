import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line px-6 py-10 text-center">
      {icon && <div className="text-fg-faint">{icon}</div>}
      <p className="text-body font-medium text-fg">{title}</p>
      {description && <p className="max-w-sm text-small text-fg-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  code,
  onRetry,
  action,
}: {
  title?: string;
  message: string;
  code?: string;
  onRetry?(): void;
  action?: ReactNode;
}) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-md border border-danger/45 bg-danger/10 px-4 py-4">
      <p className="text-body font-medium text-danger">{title}</p>
      <p className="text-small text-fg-muted">{message}</p>
      {code && <p className="font-mono text-caption tabular-nums text-fg-faint">{code}</p>}
      {(onRetry || action) && (
        <div className="mt-1 flex items-center gap-2">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex h-8 items-center rounded-sm border border-line-strong px-3 text-small text-fg hover:bg-bg-sunken"
            >
              Retry
            </button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("shimmer rounded-sm bg-bg-raised", className)} />;
}

export function LoadingBlock({ label, lines = 3 }: { label: string; lines?: number }) {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("h-4", i === lines - 1 ? "w-2/3" : "w-full")} />
      ))}
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-small text-fg-muted">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        aria-hidden="true"
        className="animate-spin text-accent motion-reduce:animate-none"
      >
        <path d="M12 3a9 9 0 1 0 9 9" />
      </svg>
      <span>{label}</span>
    </span>
  );
}
