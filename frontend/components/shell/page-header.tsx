import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
      <div className="min-w-0">
        {eyebrow && <p className="text-small text-ink-2">{eyebrow}</p>}
        <h1 className="text-title font-medium text-ink">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-body text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

export function ReadingPage({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-[1200px] px-6 py-8", className)}>{children}</div>;
}
