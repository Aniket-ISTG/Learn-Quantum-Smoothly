"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import {
  dueLine,
  lessonTitle,
  masteryLine,
  SkillList,
  STATUS_RULE,
  STATUS_TEXT,
  STATUS_WORD,
} from "@/components/skills/skill-list";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { lessonHref } from "@/content/curriculum";
import { layoutSkillMap, prerequisitesOf } from "@/lib/skills/layout";
import { cn } from "@/lib/ui/cn";
import type { SkillMapResponse, SkillNode } from "@/lib/api/types";

type View = "map" | "list";

const NARROW = "(max-width: 767px)";

function subscribeNarrow(cb: () => void): () => void {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const getNarrow = (): boolean => window.matchMedia(NARROW).matches;
const getNarrowServer = (): boolean => false;

function SkillsSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only">Loading your skill map</span>
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-96" />
    </div>
  );
}

function ViewToggle({ view, onChange }: { view: View; onChange(v: View): void }) {
  return (
    <div role="group" aria-label="View" className="flex items-center gap-4 border-b border-line">
      {(["map", "list"] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          onClick={() => onChange(v)}
          className={cn(
            "-mb-px h-9 border-b-2 text-body transition-colors duration-150",
            view === v ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink",
          )}
        >
          {v === "map" ? "Map" : "List"}
        </button>
      ))}
    </div>
  );
}

function Detail({
  node,
  byId,
  onSelect,
}: {
  node: SkillNode;
  byId: Map<string, SkillNode>;
  onSelect(id: string): void;
}) {
  const due = dueLine(node.dueAt);
  return (
    <aside
      aria-label={`${node.title} details`}
      className={cn("flex flex-col gap-4 rounded-lg border border-line bg-card p-4", STATUS_RULE[node.status])}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-sub font-medium text-ink">{node.title}</h2>
        <p className={cn("text-small", STATUS_TEXT[node.status])}>{STATUS_WORD[node.status]}</p>
      </div>
      <dl className="flex flex-col gap-2 text-small">
        <div>
          <dt className="text-ink-3">Evidence</dt>
          <dd className="text-ink">{masteryLine(node)}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Review</dt>
          <dd className="text-ink">{due ?? "Not scheduled"}</dd>
        </div>
      </dl>
      <div className="flex flex-col gap-1">
        <h3 className="text-small text-ink-3">Lessons</h3>
        {node.lessonIds.length === 0 ? (
          <p className="text-small text-ink-2">No lesson linked</p>
        ) : (
          <ul className="flex flex-col">
            {node.lessonIds.map((id) => (
              <li key={id}>
                <Link
                  href={lessonHref(id)}
                  className="inline-flex min-h-8 items-center text-body text-accent-ink transition-colors duration-150 hover:underline"
                >
                  {lessonTitle(id)}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-small text-ink-3">Prerequisites</h3>
        {node.prereqs.length === 0 ? (
          <p className="text-small text-ink-2">None</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {node.prereqs.map((p) => (
              <li key={p}>
                <button
                  type="button"
                  onClick={() => onSelect(p)}
                  className="h-8 rounded-md border border-line bg-raised px-3 text-small text-ink transition-colors duration-150 hover:border-line-strong"
                >
                  {byId.get(p)?.title ?? p}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}

function MapCanvas({
  data,
  selected,
  onSelect,
}: {
  data: SkillMapResponse;
  selected: string | null;
  onSelect(id: string | null): void;
}) {
  const layout = useMemo(() => layoutSkillMap(data.concepts, data.edges), [data]);
  const byNode = useMemo(() => new Map(data.concepts.map((c) => [c.id, c])), [data]);
  const lit = useMemo(() => {
    if (selected === null) return null;
    const s = prerequisitesOf(selected, data.edges);
    s.add(selected);
    return s;
  }, [selected, data.edges]);

  return (
    <div className="bg-graph h-[560px] overflow-auto rounded-lg border border-line">
      <div className="relative" style={{ width: layout.width, height: layout.height }}>
        <svg
          aria-hidden="true"
          width={layout.width}
          height={layout.height}
          className="pointer-events-none absolute inset-0"
        >
          {layout.edges.map((e) => {
            const on = lit === null || (lit.has(e.from) && lit.has(e.to));
            const d = e.points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
            return (
              <path
                key={`${e.from}-${e.to}`}
                d={d}
                fill="none"
                strokeWidth={lit !== null && on ? 1.5 : 1}
                className={cn(
                  "transition-opacity duration-150",
                  lit !== null && on ? "stroke-accent" : "stroke-ink-3",
                  lit !== null && !on && "opacity-20",
                )}
              />
            );
          })}
        </svg>
        {layout.nodes.map((box) => {
          const n = byNode.get(box.id);
          if (!n) return null;
          const dim = lit !== null && !lit.has(n.id);
          return (
            <button
              key={n.id}
              type="button"
              aria-pressed={selected === n.id}
              onClick={() => onSelect(selected === n.id ? null : n.id)}
              style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
              className={cn(
                "absolute flex flex-col justify-center overflow-hidden rounded-md border border-line px-3 py-0.5 text-left transition-[background-color,border-color,opacity] duration-150",
                STATUS_RULE[n.status],
                selected === n.id ? "border-accent bg-accent-soft" : "bg-card hover:border-line-strong",
                dim && "opacity-40",
              )}
            >
              <span
                className={cn(
                  "truncate text-small leading-4 font-medium",
                  n.status === "not-started" ? "text-ink-3" : "text-ink",
                )}
              >
                {n.title}
              </span>
              <span className={cn("truncate text-meta", STATUS_TEXT[n.status])}>{STATUS_WORD[n.status]}</span>
              <span className="truncate text-meta text-ink-3">{masteryLine(n)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SkillsBody({ data }: { data: SkillMapResponse }) {
  const narrow = useSyncExternalStore(subscribeNarrow, getNarrow, getNarrowServer);
  const [picked, setPicked] = useState<View | null>(null);
  const focus = useSearchParams().get("focus");
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);

  const view: View = picked ?? (narrow ? "list" : "map");
  const byId = useMemo(() => new Map(data.concepts.map((c) => [c.id, c])), [data]);
  const raw = chosen === undefined ? focus : chosen;
  const selected = raw !== null && byId.has(raw) ? raw : null;
  const node = selected === null ? null : (byId.get(selected) ?? null);

  return (
    <div className="flex flex-col gap-4">
      <ViewToggle view={view} onChange={setPicked} />
      {view === "list" ? (
        <SkillList data={data} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <MapCanvas data={data} selected={selected} onSelect={setChosen} />
          {node ? (
            <Detail node={node} byId={byId} onSelect={setChosen} />
          ) : (
            <p className="text-small text-ink-2">
              Select a concept to see its evidence and the prerequisites it builds on.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function SkillMapView() {
  const res = useResource("skill-map", () => api.skillMap(), {
    isEmpty: (d) => d.concepts.length === 0,
  });

  if (res.status === "idle" || res.status === "loading") return <SkillsSkeleton />;

  if (res.status === "error" || !res.data) {
    const unauthorized = res.error?.status === 401;
    return (
      <ErrorState
        message={errorMessage(res.error)}
        code={res.error?.code}
        onRetry={unauthorized ? undefined : res.reload}
        action={
          unauthorized ? (
            <ButtonLink href={`/login?next=${encodeURIComponent("/skills")}`} variant="primary" size="sm">
              Sign in
            </ButtonLink>
          ) : undefined
        }
      />
    );
  }

  if (res.status === "empty") {
    return (
      <EmptyState
        title="No concepts yet"
        description="Concepts appear here once the course content is loaded."
      />
    );
  }

  return <SkillsBody data={res.data} />;
}
