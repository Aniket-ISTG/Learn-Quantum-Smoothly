import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

export function Panel({
  title,
  actions,
  className,
  bodyClassName,
  children,
}: {
  title: string;
  actions?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cn("flex flex-col min-h-0 rounded-xl border border-line bg-card overflow-hidden", className)}
    >
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
        <h2 className="text-small text-ink-2 truncate">{title}</h2>
        {actions ? <div className="flex items-center gap-1">{actions}</div> : null}
      </header>
      <div className={cn("flex-1 min-h-0 overflow-auto", bodyClassName)}>{children}</div>
    </section>
  );
}
