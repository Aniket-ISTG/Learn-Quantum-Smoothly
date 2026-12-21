import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Icon, type IconName } from "@/components/ui/icon";
import { Panel } from "@/components/ui/panel";
import type { Activity } from "@/lib/api/types";
import { lessonHref, moduleById, outlineById } from "@/content/curriculum";

const ICON: Record<Activity["type"], IconName> = { lesson: "book", quiz: "check", challenge: "trophy" };

export function relativeTime(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} d ago`;
  return new Date(t).toLocaleDateString();
}

function describe(a: Activity, challengeTitles?: Readonly<Record<string, string>>): { title: string; href: string } {
  const mod = moduleById(a.moduleId);
  if (a.type === "lesson") {
    const o = outlineById(a.id);
    return { title: o?.title ?? a.id, href: o ? lessonHref(o.id) : `/learn/${a.moduleId}` };
  }
  if (a.type === "quiz") {
    return { title: `${mod?.title ?? a.moduleId} quiz`, href: `/learn/${a.moduleId}/quiz` };
  }
  return { title: challengeTitles?.[a.id] ?? a.id, href: `/challenges/${a.id}` };
}

function Outcome({ a, completed }: { a: Activity; completed?: ReadonlySet<string> }) {
  if (a.type === "quiz" && a.score !== null) {
    return <span className="font-mono tabular-nums text-small text-ink">{Math.round(a.score * 100)}%</span>;
  }
  if (a.passed === true) return <span className="font-mono text-meta text-positive">Passed</span>;
  if (a.passed === false) return <span className="font-mono text-meta text-negative">Failed</span>;
  if (a.type === "lesson" && completed) {
    return completed.has(a.id) ? <Badge tone="success">Completed</Badge> : <Badge tone="neutral">Started</Badge>;
  }
  return null;
}

export function RecentActivity({
  items,
  completedLessonIds,
  challengeTitles,
}: {
  items: Activity[];
  /** Lesson ids with a completed progress row (api.progress.list). Without it, no lesson status badge is shown. */
  completedLessonIds?: readonly string[];
  /** Challenge id to title, from api.challenges.list. Without a match the id is shown. */
  challengeTitles?: Readonly<Record<string, string>>;
}) {
  const completed = completedLessonIds ? new Set(completedLessonIds) : undefined;
  return (
    <Panel title="Recent activity">
      {items.length === 0 ? (
        <p className="px-4 py-6 text-small text-ink-2">No activity yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((a, i) => {
            const d = describe(a, challengeTitles);
            return (
              <li key={`${a.type}-${a.id}-${a.at}-${i}`} className="flex items-center gap-3 px-4 py-2">
                <span className="text-ink-3">
                  <Icon name={ICON[a.type]} />
                </span>
                <Link href={d.href} className="min-w-0 flex-1 truncate text-small text-ink transition-colors duration-150 ease-out hover:text-accent-ink">
                  {d.title}
                </Link>
                <Outcome a={a} completed={completed} />
                <span className="w-20 shrink-0 text-right text-meta text-ink-3">{relativeTime(a.at)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
