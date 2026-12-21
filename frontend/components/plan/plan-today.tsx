import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/ui/cn";
import { planItemHref } from "@/lib/plan/links";
import type { PlanItem } from "@/lib/api/types";

const KIND_LABEL: Record<PlanItem["kind"], string> = {
  lesson: "Lesson",
  quiz: "Quiz",
  practice: "Practice",
  review: "Review",
  challenge: "Challenge",
};

export function PlanToday({ items, compact = false }: { items: PlanItem[]; compact?: boolean }) {
  if (items.length === 0) {
    return <p className="text-small text-ink-2">Nothing planned for today</p>;
  }
  return (
    <ul className="flex flex-col">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex min-h-9 items-center gap-2 border-b border-line py-1 last:border-b-0"
        >
          <span className="flex w-4 shrink-0 justify-center text-positive">
            {item.done && <Icon name="check" />}
          </span>
          <span className="w-20 shrink-0 text-small text-ink-2">{KIND_LABEL[item.kind]}</span>
          <Link
            href={planItemHref(item)}
            className={cn(
              "min-w-0 flex-1 truncate text-body transition-colors duration-150 hover:text-accent-ink",
              item.done ? "text-ink-2" : "text-ink",
            )}
          >
            {item.title}
          </Link>
          {item.done && <span className="text-meta text-ink-2">Done</span>}
          {!compact && (
            <span className="w-14 shrink-0 text-right font-mono text-meta tabular-nums text-ink-3">
              {item.minutes} min
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
