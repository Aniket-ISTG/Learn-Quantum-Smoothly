"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { ApiError, errorMessage } from "@/lib/api/client";
import { useMe, useResource } from "@/lib/api/use-resource";
import type { ClassSummary } from "@/lib/api/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Panel } from "@/components/ui/panel";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}

export function MyClassesCard() {
  const { toast } = useToast();
  const me = useMe();
  const classes = useResource<ClassSummary[]>("classes", async () => (await api.classes.list()).classes, {
    isEmpty: (d) => d.length === 0,
  });
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<ClassSummary | null>(null);
  const [leaveBusy, setLeaveBusy] = useState(false);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    const joinCode = code.trim();
    if (!joinCode) {
      setJoinError("Enter a join code.");
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const { class: cls } = await api.classes.join(joinCode);
      toast({ title: `Joined ${cls.name}`, tone: "success" });
      setCode("");
      classes.reload();
    } catch (err) {
      setJoinError(
        err instanceof ApiError && err.status === 404 ? "No class with that code" : errorMessage(err),
      );
    } finally {
      setJoining(false);
    }
  }

  async function confirmLeave() {
    if (!leaving || !me.data) return;
    setLeaveBusy(true);
    try {
      await api.classes.removeMember(leaving.id, me.data.user.id);
      toast({ title: `Left ${leaving.name}`, tone: "success" });
      setLeaving(null);
      classes.reload();
    } catch (err) {
      toast({ title: "Could not leave class", description: errorMessage(err), tone: "error" });
    } finally {
      setLeaveBusy(false);
    }
  }

  return (
    <Panel title="My classes" bodyClassName="p-4">
      <div className="flex flex-col gap-4">
        {classes.status === "loading" || classes.status === "idle" ? (
          <LoadingBlock label="Loading your classes" lines={2} />
        ) : classes.status === "error" ? (
          <ErrorState
            message={classes.error ? errorMessage(classes.error) : "Could not load classes."}
            code={classes.error?.code}
            onRetry={classes.reload}
          />
        ) : classes.status === "empty" || !classes.data ? (
          <EmptyState
            icon={<Icon name="users" size={20} />}
            title="You are not in a class yet"
            description="Enter a join code from your instructor below."
          />
        ) : (
          <ul className="divide-y divide-line">
            {classes.data.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2 first:pt-0">
                <div className="min-w-0">
                  <Link
                    href={`/classes/${c.id}`}
                    className="block truncate text-body font-medium text-ink transition-colors duration-150 ease-out hover:text-accent-ink"
                  >
                    {c.name}
                  </Link>
                  <p className="text-meta text-ink-2">
                    {c.memberCount} {c.memberCount === 1 ? "member" : "members"} · created {formatDate(c.createdAt)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {c.role === "owner" ? (
                    <Badge tone="neutral">owner</Badge>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={me.status !== "success"}
                      onClick={() => setLeaving(c)}
                    >
                      Leave
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {me.status === "error" && (
          <p role="alert" className="flex flex-wrap items-center gap-2 text-small text-ink-2">
            Leaving a class needs your account details, which did not load. {errorMessage(me.error)}
            <Button variant="secondary" size="sm" onClick={me.reload}>
              Retry
            </Button>
          </p>
        )}

        <form onSubmit={join} className="flex flex-col gap-2" noValidate>
          <Field label="Join a class" htmlFor="join-code" error={joinError ?? undefined}>
            <div className="flex gap-2">
              <Input
                id="join-code"
                placeholder="Join code"
                value={code}
                autoComplete="off"
                disabled={joining}
                onChange={(e) => setCode(e.target.value)}
              />
              <Button type="submit" variant="secondary" loading={joining}>
                Join
              </Button>
            </div>
          </Field>
        </form>
      </div>

      <Dialog
        open={leaving !== null}
        onClose={() => !leaveBusy && setLeaving(null)}
        title="Leave this class?"
        description={leaving ? `You will be removed from ${leaving.name}. You can rejoin with its code.` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLeaving(null)} disabled={leaveBusy}>
              Cancel
            </Button>
            <Button variant="danger" loading={leaveBusy} onClick={confirmLeave}>
              Leave class
            </Button>
          </>
        }
      >
        <p className="text-small text-ink-2">Your progress is kept; only your membership is removed.</p>
      </Dialog>
    </Panel>
  );
}
