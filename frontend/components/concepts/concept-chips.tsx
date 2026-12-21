"use client";

import Link from "next/link";
import type { ConceptId } from "@/lib/api/types";
import { useConcepts } from "@/lib/concepts/use-concepts";
import { cn } from "@/lib/ui/cn";

export function ConceptChips({ ids, max, className }: { ids: ConceptId[]; max?: number; className?: string }) {
  const { byId } = useConcepts();
  if (ids.length === 0) return null;
  const shown = max !== undefined ? ids.slice(0, max) : ids;
  const hidden = ids.length - shown.length;
  return (
    <ul className={cn("flex flex-wrap items-center gap-2", className)} aria-label="Concepts">
      {shown.map((id) => (
        <li key={id}>
          <Link
            href={`/skills?focus=${encodeURIComponent(id)}`}
            className="inline-flex h-6 items-center rounded-sm border border-line px-2 text-small text-ink-2 transition-colors duration-150 ease-out hover:border-line-strong hover:text-ink"
          >
            {byId.get(id)?.title ?? id}
          </Link>
        </li>
      ))}
      {hidden > 0 && <li className="font-mono text-meta tabular-nums text-ink-3">+{hidden}</li>}
    </ul>
  );
}
