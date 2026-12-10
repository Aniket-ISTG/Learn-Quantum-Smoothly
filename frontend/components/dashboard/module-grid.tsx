import Link from "next/link";
import { Card } from "@/components/ui/card";
import { StatusDot } from "@/components/viz/meter";
import { BarMeter } from "@/components/viz/meter";
import type { ModuleProgress } from "@/lib/api/types";
import { lessonsOfModule } from "@/content/curriculum";

export function ModuleGrid({ modules, weak }: { modules: ModuleProgress[]; weak: string[] }) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {modules.map((m) => {
        const total = lessonsOfModule(m.moduleId).length;
        const isWeak = weak.includes(m.moduleId);
        return (
          <li key={m.moduleId}>
            <Card className="flex h-full flex-col gap-3 p-4">
              <div className="flex items-center gap-2">
                <StatusDot status={m.status} />
                <Link href={`/learn/${m.moduleId}`} className="min-w-0 flex-1 truncate text-body font-medium text-fg hover:text-accent">
                  {m.title}
                </Link>
              </div>
              <BarMeter value={m.lessonsCompleted} max={total} label={`${m.title} lessons completed`} />
              <dl className="grid grid-cols-3 gap-2 text-caption">
                <div>
                  <dt className="text-fg-faint">Lessons</dt>
                  <dd className="font-mono tabular-nums text-fg">
                    {m.lessonsCompleted} / {total}
                  </dd>
                </div>
                <div>
                  <dt className="text-fg-faint">Quiz best</dt>
                  <dd className="font-mono tabular-nums text-fg">
                    {m.quizBest === null ? "—" : `${Math.round(m.quizBest * 100)}%`}
                  </dd>
                </div>
                <div>
                  <dt className="text-fg-faint">Challenges</dt>
                  <dd className="font-mono tabular-nums text-fg">
                    {m.challengesPassed} / {m.challengesAttempted}
                  </dd>
                </div>
              </dl>
              {isWeak && (
                <p className="text-caption text-warning">
                  Weak module.{" "}
                  <Link href={`/learn/${m.moduleId}/quiz`} className="underline hover:text-fg">
                    Retake the quiz
                  </Link>
                </p>
              )}
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
