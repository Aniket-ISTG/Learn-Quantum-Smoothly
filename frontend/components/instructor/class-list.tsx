"use client";

import Link from "next/link";
import { Button, IconButton } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";

const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : DATE.format(d);
}

export function ClassList({ version, onNew }: { version: number; onNew(): void }) {
  const { toast } = useToast();
  const res = useResource(
    `instructor-classes:${version}`,
    () => api.classes.list().then((r) => r.classes.filter((c) => c.role === "owner")),
    { isEmpty: (d) => d.length === 0 },
  );

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast({ title: "Join code copied", tone: "success" });
    } catch {
      toast({ title: "Could not copy", description: "Select the code and copy it manually.", tone: "error" });
    }
  }

  if (res.status === "idle" || res.status === "loading") {
    return <Skeleton className="h-40 w-full" />;
  }
  if (res.status === "error") {
    if (res.error?.status === 403) {
      return (
        <EmptyState
          icon={<Icon name="users" size={24} />}
          title="Instructor access is granted by an administrator"
        />
      );
    }
    return <ErrorState message={errorMessage(res.error)} code={res.error?.code} onRetry={res.reload} />;
  }
  if (res.status === "empty" || !res.data) {
    return (
      <EmptyState
        icon={<Icon name="users" size={24} />}
        title="No classes yet"
        description="Create a class and share its join code with your learners."
        action={
          <Button icon="plus" onClick={onNew}>
            New class
          </Button>
        }
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-card">
      <table className="w-full text-left text-body">
        <thead className="bg-raised text-small text-ink-2">
          <tr>
            <th scope="col" className="px-4 py-2 font-normal">Name</th>
            <th scope="col" className="px-4 py-2 font-normal">Members</th>
            <th scope="col" className="px-4 py-2 font-normal">Join code</th>
            <th scope="col" className="px-4 py-2 font-normal">Created</th>
          </tr>
        </thead>
        <tbody>
          {res.data.map((c) => (
            <tr key={c.id} className="h-9 border-t border-line hover:bg-raised">
              <td className="px-4 py-2">
                <Link href={`/instructor/${encodeURIComponent(c.id)}`} className="font-medium text-accent-ink hover:underline">
                  {c.name}
                </Link>
              </td>
              <td className="px-4 py-2 font-mono tabular-nums text-meta text-ink-2">{c.memberCount}</td>
              <td className="px-4 py-2">
                {c.joinCode ? (
                  <span className="inline-flex items-center gap-1">
                    <code className="font-mono tabular-nums text-body text-ink">{c.joinCode}</code>
                    <IconButton
                      icon="copy"
                      label={`Copy join code for ${c.name}`}
                      size="sm"
                      onClick={() => copy(c.joinCode as string)}
                    />
                  </span>
                ) : (
                  <span className="text-ink-3">-</span>
                )}
              </td>
              <td className="px-4 py-2 text-small text-ink-2">{formatDate(c.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
