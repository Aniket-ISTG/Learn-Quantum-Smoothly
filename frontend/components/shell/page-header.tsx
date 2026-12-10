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
        {eyebrow && <p className="text-label text-fg-faint">{eyebrow}</p>}
        <h1 className="text-h1 font-semibold text-fg">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-lead text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

export function ReadingPage({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-[1200px] px-6 py-8", className)}>{children}</div>;
}
