"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { CodeBlock } from "@/components/ui/code-block";
import { lessonHref, moduleById } from "@/content/curriculum";
import type {
  AiIssue,
  AnalyzeResponse,
  DebugResponse,
  OptimizeResponse,
  Recommendations,
} from "@/lib/api/types";

export type TutorResult =
  | { kind: "analyze"; data: AnalyzeResponse }
  | { kind: "optimize"; data: OptimizeResponse }
  | { kind: "debug"; data: DebugResponse }
  | { kind: "recommend"; data: Recommendations };

type Tone = "neutral" | "accent" | "success" | "warning" | "danger";

const SEVERITY_TONE: Record<AiIssue["severity"], Tone> = {
  low: "neutral",
  medium: "warning",
  high: "danger",
};

const PRIORITY_TONE: Record<"low" | "medium" | "high", Tone> = {
  low: "neutral",
  medium: "warning",
  high: "accent",
};

function Item({ children }: { children: React.ReactNode }) {
  return <li className="rounded-md border border-line bg-bg p-3 text-small text-fg">{children}</li>;
}

function IssueList({ title, issues }: { title: string; issues: AiIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-label">{title}</h3>
      <ul className="flex flex-col gap-2">
        {issues.map((issue, i) => (
          <Item key={`${issue.type}-${i}`}>
            <div className="mb-1 flex items-center gap-2">
              <Badge tone={SEVERITY_TONE[issue.severity]}>{issue.severity}</Badge>
              <span className="text-caption text-fg-faint">{issue.type}</span>
            </div>
            <p>{issue.message}</p>
            {issue.explanation && <p className="mt-1 text-fg-muted">{issue.explanation}</p>}
            {issue.suggestion && <p className="mt-1 text-fg-muted">Try: {issue.suggestion}</p>}
          </Item>
        ))}
      </ul>
    </section>
  );
}

function AnalyzeCard({ data }: { data: AnalyzeResponse }) {
  const tone: Tone = data.status === "ok" ? "success" : data.status === "warning" ? "warning" : "danger";
  const none = data.issues.length === 0 && data.deterministicIssues.length === 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Badge tone={tone}>{data.status}</Badge>
        <p className="text-small text-fg">{data.summary}</p>
      </div>
      {none && <p className="text-small text-fg-muted">No issues found.</p>}
      <IssueList title="Checks" issues={data.deterministicIssues} />
      <IssueList title="Review" issues={data.issues} />
    </div>
  );
}

function OptimizeCard({ data }: { data: OptimizeResponse }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-small text-fg">{data.summary}</p>
      {data.suggestions.length === 0 ? (
        <p className="text-small text-fg-muted">No optimizations suggested.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.suggestions.map((s, i) => (
            <Item key={i}>
              <p>{s.description}</p>
              <p className="mt-1 text-fg-muted">{s.reason}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {s.affectedGates.map((g) => (
                  <span key={g} className="rounded-sm border border-line px-1.5 font-mono text-caption">
                    {g}
                  </span>
                ))}
                <Badge>{`confidence ${s.confidence}`}</Badge>
              </div>
            </Item>
          ))}
        </ul>
      )}
    </div>
  );
}

function DebugCard({ data, framework }: { data: DebugResponse; framework?: string }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-small text-fg">{data.summary}</p>
      <section aria-label="Likely cause" className="flex flex-col gap-1">
        <h3 className="text-label">Likely cause{data.line != null ? ` · line ${data.line}` : ""}</h3>
        <p className="text-small text-fg-muted">{data.likelyCause}</p>
      </section>
      {data.fixes.length > 0 && (
        <section aria-label="Fixes" className="flex flex-col gap-2">
          <h3 className="text-label">Fixes</h3>
          <ul className="flex flex-col gap-2">
            {data.fixes.map((f, i) => (
              <Item key={i}>
                <p>{f.description}</p>
                {f.code && (
                  <div className="mt-2">
                    <CodeBlock code={f.code} language={framework ?? "python"} />
                  </div>
                )}
              </Item>
            ))}
          </ul>
        </section>
      )}
      {data.concepts.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {data.concepts.map((c) => (
            <Badge key={c} tone="violet">
              {c}
            </Badge>
          ))}
        </div>
      )}
      {data.source === "rules" && <p className="text-caption text-fg-faint">Rule-based answer (AI unavailable).</p>}
    </div>
  );
}

function RecommendCard({ data }: { data: Recommendations }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-small text-fg">{data.summary}</p>
      <p className="font-mono text-caption tabular-nums text-fg-faint">
        {data.basedOn.lessonsCompleted} lessons done
        {data.basedOn.quizAverage != null ? ` · quiz avg ${Math.round(data.basedOn.quizAverage * 100)}%` : ""}
        {` · ${data.basedOn.challengesPassed} challenges passed`}
      </p>
      <ul className="flex flex-col gap-2">
        {data.recommendations.map((r, i) => {
          const href = r.lessonId ? lessonHref(r.lessonId) : `/learn/${r.moduleId}`;
          return (
            <Item key={i}>
              <div className="mb-1 flex items-center gap-2">
                <Badge tone={PRIORITY_TONE[r.priority]}>{r.priority}</Badge>
                <span className="text-caption text-fg-faint">{moduleById(r.moduleId)?.title ?? r.moduleId}</span>
              </div>
              <p className="font-medium">{r.title}</p>
              <p className="mt-1 text-fg-muted">{r.reason}</p>
              <Link href={href} className="mt-2 inline-block text-accent underline underline-offset-2">
                {r.action}
              </Link>
            </Item>
          );
        })}
      </ul>
      {data.source === "rules" && <p className="text-caption text-fg-faint">Rule-based answer (AI unavailable).</p>}
    </div>
  );
}

export function TutorResults({ result, framework }: { result: TutorResult; framework?: string }) {
  switch (result.kind) {
    case "analyze":
      return <AnalyzeCard data={result.data} />;
    case "optimize":
      return <OptimizeCard data={result.data} />;
    case "debug":
      return <DebugCard data={result.data} framework={framework} />;
    case "recommend":
      return <RecommendCard data={result.data} />;
  }
}
