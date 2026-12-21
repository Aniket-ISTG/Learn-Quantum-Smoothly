import Link from "next/link";
import { lessonHref, outlineById } from "@/content/curriculum";
import { groupByModule } from "@/lib/skills/layout";
import { cn } from "@/lib/ui/cn";
import type { SkillMapResponse, SkillNode } from "@/lib/api/types";

export const STATUS_WORD: Record<SkillNode["status"], string> = {
  mastered: "Mastered",
  learning: "Learning",
  weak: "Weak",
  "not-started": "Not started",
};

/** Status rule on the left edge; the word always sits next to it. */
export const STATUS_RULE: Record<SkillNode["status"], string> = {
  mastered: "border-l-2 border-l-positive",
  learning: "border-l-2 border-l-accent",
  weak: "border-l-2 border-l-warning",
  "not-started": "border-l-2 border-l-line",
};

export const STATUS_TEXT: Record<SkillNode["status"], string> = {
  mastered: "text-ink-2",
  learning: "text-accent-ink",
  weak: "text-warning",
  "not-started": "text-ink-3",
};

export function masteryLine(n: SkillNode): string {
  if (n.mastery === null || n.evidence.total === 0) return "No answers yet";
  return `${n.evidence.correct} of ${n.evidence.total} recent answers`;
}

export function dueLine(dueAt: string | null): string | null {
  if (dueAt === null) return null;
  const t = new Date(dueAt).getTime();
  if (Number.isNaN(t)) return null;
  if (t <= Date.now()) return "Review due now";
  return `Review due ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

export function lessonTitle(id: string): string {
  return outlineById(id)?.title ?? id;
}

export function SkillList({ data }: { data: SkillMapResponse }) {
  const titles = new Map(data.concepts.map((c) => [c.id, c.title]));
  const groups = groupByModule(
    data.concepts,
    data.modules.map((m) => m.moduleId),
  );
  const moduleTitle = new Map<string, string>(data.modules.map((m) => [m.moduleId, m.title]));
  return (
    <div className="flex flex-col gap-8">
      {groups.map((g) => (
        <section key={g.moduleId} aria-labelledby={`skills-${g.moduleId}`} className="flex flex-col gap-2">
          <h2 id={`skills-${g.moduleId}`} className="text-sub font-medium text-ink">
            {moduleTitle.get(g.moduleId) ?? g.moduleId}
          </h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-card">
            {g.items.map((n) => {
              const due = dueLine(n.dueAt);
              return (
                <li
                  key={n.id}
                  className={cn("flex flex-col gap-1 px-4 py-2", STATUS_RULE[n.status])}
                >
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <span
                      className={cn(
                        "min-w-0 flex-1 text-body font-medium",
                        n.status === "not-started" ? "text-ink-3" : "text-ink",
                      )}
                    >
                      {n.title}
                    </span>
                    <span className={cn("w-24 shrink-0 text-small", STATUS_TEXT[n.status])}>
                      {STATUS_WORD[n.status]}
                    </span>
                    <span className="w-44 shrink-0 text-small text-ink-2">{masteryLine(n)}</span>
                  </div>
                  <p className="text-small text-ink-2">
                    {n.lessonIds.map((id, i) => (
                      <span key={id}>
                        {i > 0 && ", "}
                        <Link
                          href={lessonHref(id)}
                          className="text-accent-ink transition-colors duration-150 hover:underline"
                        >
                          {lessonTitle(id)}
                        </Link>
                      </span>
                    ))}
                    {due && (
                      <span className="text-ink-2">
                        {n.lessonIds.length > 0 ? " · " : ""}
                        {due}
                      </span>
                    )}
                  </p>
                  {n.prereqs.length > 0 && (
                    <p className="text-small text-ink-3">
                      Builds on {n.prereqs.map((p) => titles.get(p) ?? p).join(", ")}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
