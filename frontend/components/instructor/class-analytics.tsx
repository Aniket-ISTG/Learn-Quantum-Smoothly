"use client";

import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { HeatGrid } from "@/components/viz/heat-grid";
import { BarMeter } from "@/components/viz/meter";
import { MODULES } from "@/content/curriculum";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import type { ClassAnalytics as ClassAnalyticsData } from "@/lib/api/types";
import { useMe, useResource } from "@/lib/api/use-resource";

type Member = ClassAnalyticsData["members"][number];

const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : DATE.format(d);
}

function pct(v: number | null): string {
  return v === null ? "-" : `${Math.round(v * 100)}%`;
}

function memberName(m: Member): string {
  return m.displayName?.trim() || "Unnamed learner";
}

function csvCell(v: string | number): string {
  let s = String(v);
  // Neutralise spreadsheet formula injection from learner-controlled names.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildCsv(members: Member[]): string {
  const header = [
    "name",
    "joined",
    "last active",
    "lessons completed",
    "quiz average",
    "challenges passed",
    ...MODULES.map((m) => m.title),
  ];
  const rows = members.map((m) => [
    memberName(m),
    formatDate(m.joinedAt),
    formatDate(m.lastActiveAt),
    m.lessonsCompleted,
    m.quizAverage === null ? "" : Math.round(m.quizAverage * 100) / 100,
    m.challengesPassed,
    ...MODULES.map((mod) => m.modules.find((x) => x.moduleId === mod.id)?.status ?? "not-started"),
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
}

function NoAccess() {
  return (
    <EmptyState
      icon={<Icon name="users" size={24} />}
      title="Instructor access is granted by an administrator"
    />
  );
}

export function ClassAnalytics({ classId }: { classId: string }) {
  const me = useMe();
  const isInstructor = me.role === "instructor";
  if (me.status === "idle" || me.status === "loading") return <Skeleton className="h-40 w-full" />;
  if (me.status === "error") {
    return <ErrorState message={errorMessage(me.error)} code={me.error?.code} onRetry={me.reload} />;
  }
  if (!isInstructor) return <NoAccess />;
  return <AnalyticsBody classId={classId} />;
}

function AnalyticsBody({ classId }: { classId: string }) {
  const { toast } = useToast();
  const res = useResource(`class-analytics:${classId}`, () => api.classes.analytics(classId));
  const [removing, setRemoving] = useState<Member | null>(null);
  const [busy, setBusy] = useState(false);

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast({ title: "Join code copied", tone: "success" });
    } catch {
      toast({ title: "Could not copy", description: "Select the code and copy it manually.", tone: "error" });
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    setBusy(true);
    try {
      await api.classes.removeMember(classId, removing.userId);
      toast({ title: "Member removed", description: memberName(removing), tone: "success" });
      setRemoving(null);
      res.reload();
    } catch (e) {
      toast({ title: "Could not remove member", description: errorMessage(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function exportCsv(data: ClassAnalyticsData) {
    const blob = new Blob([buildCsv(data.members)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.class.name.replace(/[^\w-]+/g, "_") || "class"}-members.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  if (res.status === "idle" || res.status === "loading") return <Skeleton className="h-64 w-full" />;
  if (res.status === "error" || !res.data) {
    const status = res.error?.status;
    if (status === 403) return <NoAccess />;
    if (status === 404) {
      return (
        <EmptyState
          icon={<Icon name="users" size={24} />}
          title="Class not found"
          description="It may have been deleted, or you are not its owner."
          action={
            <Link href="/instructor" className="text-accent-ink hover:underline">
              Back to classes
            </Link>
          }
        />
      );
    }
    return <ErrorState message={errorMessage(res.error)} code={res.error?.code} onRetry={res.reload} />;
  }

  const data = res.data;
  const code = data.class.joinCode;
  const total = data.members.length;

  const joinCode = code ? (
    <span className="inline-flex items-center gap-1">
      <span className="text-small text-ink-2">Join code</span>
      <code className="font-mono tabular-nums text-body text-ink">{code}</code>
      <IconButton icon="copy" label="Copy join code" size="sm" onClick={() => copy(code)} />
    </span>
  ) : null;

  const header = (
    <>
      <Link href="/instructor" className="text-small text-accent-ink hover:underline">
        Back to classes
      </Link>
      <PageHeader
        title={data.class.name}
        description={`${total} ${total === 1 ? "member" : "members"}`}
        actions={
          <div className="flex items-center gap-3">
            {joinCode}
            {total > 0 && (
              <Button variant="secondary" icon="download" onClick={() => exportCsv(data)}>
                Export CSV
              </Button>
            )}
          </div>
        }
      />
    </>
  );

  if (total === 0) {
    return (
      <>
        {header}
        <EmptyState
          icon={<Icon name="users" size={24} />}
          title="No members yet"
          description={code ? "Share this join code with your learners." : undefined}
          action={joinCode ?? undefined}
        />
      </>
    );
  }

  return (
    <>
      {header}
      <section aria-labelledby="mod-summary" className="mb-8">
        <h2 id="mod-summary" className="mb-3 text-section font-medium">Modules</h2>
        <ul className="divide-y divide-line rounded-lg border border-line bg-card">
          {data.modules.map((m) => (
            <li
              key={m.moduleId}
              className="grid min-h-9 grid-cols-[minmax(0,1fr)_minmax(96px,200px)] items-center gap-x-6 gap-y-1 px-4 py-2 md:grid-cols-[minmax(0,1fr)_200px_240px_80px]"
            >
              <span className="text-body font-medium">{m.title}</span>
              <BarMeter
                value={m.masteredCount}
                max={total}
                label={`${m.title}: ${m.masteredCount} of ${total} mastered`}
              />
              <span className="font-mono tabular-nums text-meta text-ink-2 max-md:col-span-2">
                {m.masteredCount}/{total} mastered, {m.inProgressCount} in progress
              </span>
              <span className="font-mono tabular-nums text-meta text-ink-2 md:text-right max-md:col-span-2">
                quiz {pct(m.avgQuizBest)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="members" className="mb-8">
        <h2 id="members" className="mb-3 text-section font-medium">Members</h2>
        <div className="overflow-x-auto rounded-lg border border-line bg-card">
          <table className="w-full text-left text-body">
            <thead className="bg-raised text-small text-ink-2">
              <tr>
                <th scope="col" className="px-4 py-2 font-normal">Name</th>
                <th scope="col" className="px-4 py-2 font-normal">Last active</th>
                <th scope="col" className="px-4 py-2 text-right font-normal">Lessons</th>
                <th scope="col" className="px-4 py-2 text-right font-normal">Quiz avg</th>
                <th scope="col" className="px-4 py-2 text-right font-normal">Challenges</th>
                <th scope="col" className="px-4 py-2 font-normal"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {data.members.map((m) => (
                <tr key={m.userId} className="h-9 border-t border-line hover:bg-raised">
                  <td className="px-4 py-1 font-medium">{memberName(m)}</td>
                  <td className="px-4 py-1 text-small text-ink-2">{formatDate(m.lastActiveAt) || "Never"}</td>
                  <td className="px-4 py-1 text-right font-mono tabular-nums text-meta text-ink-2">{m.lessonsCompleted}</td>
                  <td className="px-4 py-1 text-right font-mono tabular-nums text-meta text-ink-2">{pct(m.quizAverage)}</td>
                  <td className="px-4 py-1 text-right font-mono tabular-nums text-meta text-ink-2">{m.challengesPassed}</td>
                  <td className="px-4 py-1 text-right">
                    <IconButton
                      icon="trash"
                      label={`Remove ${memberName(m)}`}
                      size="sm"
                      onClick={() => setRemoving(m)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="heat" className="mb-8">
        <h2 id="heat" className="mb-3 text-section font-medium">Progress by module</h2>
        <HeatGrid
          rows={data.members.map((m) => ({ id: m.userId, label: memberName(m) }))}
          cols={MODULES.map((m, i) => ({ id: m.id, label: String(i + 1) }))}
          cell={(rowId, colId) => {
            const member = data.members.find((m) => m.userId === rowId);
            const mod = MODULES.find((m) => m.id === colId);
            const status = member?.modules.find((x) => x.moduleId === colId)?.status ?? "not-started";
            return { status, title: `${member ? memberName(member) : ""}: ${mod?.title ?? colId}` };
          }}
        />
      </section>

      <Dialog
        open={removing !== null}
        onClose={() => (busy ? undefined : setRemoving(null))}
        title="Remove member"
        description={removing ? `Remove ${memberName(removing)} from ${data.class.name}? Their progress is kept, but they lose access to this class.` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemoving(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirmRemove} loading={busy}>
              Remove
            </Button>
          </>
        }
      >
        <p className="text-small text-ink-2">This cannot be undone, but the learner can rejoin with the join code.</p>
      </Dialog>
    </>
  );
}
