import Link from "next/link";
import { StatusDot } from "@/components/viz/meter";
import { BarMeter } from "@/components/viz/meter";
import type { ModuleProgress } from "@/lib/api/types";
import { lessonsOfModule } from "@/content/curriculum";

export function ModuleGrid({ modules, weak }: { modules: ModuleProgress[]; weak: string[] }) {
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-card">
      {modules.map((m) => {
        const total = lessonsOfModule(m.moduleId).length;
        const isWeak = weak.includes(m.moduleId);
        return (
          <li key={m.moduleId} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
            <StatusDot status={m.status} />
            <Link
              href={`/learn/${m.moduleId}`}
              className="min-w-0 flex-1 truncate text-body font-medium text-ink transition-colors duration-150 ease-out hover:text-accent-ink"
            >
              {m.title}
            </Link>
            <div className="w-32 shrink-0 sm:w-48">
              <BarMeter value={m.lessonsCompleted} max={total} label={`${m.title} lessons completed`} />
            </div>
            <span className="w-24 shrink-0 text-right font-mono tabular-nums text-meta text-ink-2">
              {m.lessonsCompleted}/{total} lessons
            </span>
            <span className="w-20 shrink-0 text-right font-mono tabular-nums text-meta text-ink-3">
              quiz {m.quizBest === null ? "—" : `${Math.round(m.quizBest * 100)}%`}
            </span>
            <span className="w-24 shrink-0 text-right font-mono tabular-nums text-meta text-ink-3">
              {m.challengesPassed}/{m.challengesAttempted} passed
            </span>
            {isWeak && (
              <p className="w-full pl-5 text-small text-warning">
                Weak module.{" "}
                <Link
                  href={`/learn/${m.moduleId}/quiz`}
                  className="underline transition-colors duration-150 ease-out hover:text-ink"
                >
                  Retake the quiz
                </Link>
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
