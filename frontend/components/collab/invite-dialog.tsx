"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import type { RoomDetail } from "@/lib/api/types";
import { useSession } from "@/lib/auth/use-session";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";

export function InviteDialog({
  open,
  onClose,
  roomId,
  onLeft,
}: {
  open: boolean;
  onClose(): void;
  roomId: string;
  onLeft?(): void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Room members"
      description="Anyone with the invite code can join, up to 8 people."
    >
      <InviteBody roomId={roomId} onLeft={onLeft} />
    </Dialog>
  );
}

function InviteBody({ roomId, onLeft }: { roomId: string; onLeft?(): void }) {
  const { toast } = useToast();
  const session = useSession();
  const me = session.user?.id ?? null;
  const detail = useResource<RoomDetail>(`room-${roomId}`, () => api.rooms.get(roomId));
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      toast({ title: "Could not copy", description: "Select the code and copy it by hand.", tone: "error" });
      return;
    }
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  async function remove(userId: string, leaving: boolean) {
    setBusy(userId);
    try {
      const { removed } = await api.rooms.removeMember(roomId, userId);
      if (!removed) {
        toast({ title: "Nothing was removed", description: "They may already be gone.", tone: "error" });
        detail.reload();
      } else if (leaving) {
        onLeft?.();
      } else {
        toast({ title: "Member removed", tone: "success" });
        detail.reload();
      }
    } catch (err) {
      toast({
        title: leaving ? "Could not leave the room" : "Could not remove the member",
        description: errorMessage(err),
        tone: "error",
      });
    } finally {
      setBusy(null);
    }
  }

  if (detail.status === "idle" || detail.status === "loading") {
    return <LoadingBlock label="Loading members" lines={3} />;
  }
  if (detail.status === "error" || !detail.data) {
    return (
      <ErrorState
        title="Could not load the room"
        message={errorMessage(detail.error)}
        onRetry={detail.reload}
      />
    );
  }

  const { room, members } = detail.data;
  const isOwner = room.role === "owner";

  return (
    <div className="flex flex-col gap-6">
      {isOwner && room.inviteCode && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="invite-code" className="text-small font-medium text-ink">
            Invite code
          </label>
          <div className="flex items-center gap-2">
            <Input
              id="invite-code"
              readOnly
              value={room.inviteCode}
              onFocus={(e) => e.currentTarget.select()}
              className="font-mono"
            />
            <Button size="sm" icon="copy" onClick={() => void copy(room.inviteCode ?? "")} aria-live="polite">
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}

      <section aria-labelledby="members-heading" className="flex flex-col gap-2">
        <h3 id="members-heading" className="text-body font-medium text-ink">
          Members <span className="font-mono tabular-nums text-ink-3">{members.length}</span>
        </h3>
        <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
          {members.map((m) => {
            const self = m.userId === me;
            return (
              <li key={m.userId} className="flex min-h-12 items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body text-ink">
                    {m.displayName ?? "Unnamed"}
                    {self && <span className="text-ink-3"> (you)</span>}
                  </p>
                  <p className="text-meta text-ink-3">{m.role === "owner" ? "Owner" : "Editor"}</p>
                </div>
                {isOwner && m.role !== "owner" && (
                  <Button
                    variant="danger"
                    size="sm"
                    loading={busy === m.userId}
                    onClick={() => void remove(m.userId, false)}
                  >
                    Remove
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {!isOwner && me && (
        <div>
          <Button variant="danger" size="sm" icon="log-out" loading={busy === me} onClick={() => void remove(me, true)}>
            Leave room
          </Button>
        </div>
      )}
    </div>
  );
}
