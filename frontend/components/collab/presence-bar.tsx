"use client";

import type { RoomSummary } from "@/lib/api/types";
import { PEER_COLOURS } from "@/lib/collab/types";
import type { Peer, RoomStatus } from "@/lib/collab/types";
import { Button } from "@/components/ui/button";

const MAX_SHOWN = 5;

const STATUS_TEXT: Record<RoomStatus, string> = {
  loading: "Loading room",
  connecting: "Connecting",
  live: "Live",
  reconnecting: "Reconnecting",
  offline: "Offline, edits are kept here until you reconnect",
  error: "Cannot open this room",
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = Array.from(parts[0])[0] ?? "?";
  const last = parts.length > 1 ? (Array.from(parts[parts.length - 1])[0] ?? "") : "";
  return (first + last).toUpperCase();
}

export function PresenceBar({
  status,
  peers,
  me,
  room,
  onInvite,
}: {
  status: RoomStatus;
  peers: Peer[];
  me: string | null;
  room: RoomSummary;
  onInvite(): void;
}) {
  const others = peers.filter((p) => p.userId !== me);
  const shown = others.slice(0, MAX_SHOWN);
  const extra = others.length - shown.length;
  const live = status === "live";

  return (
    <div className="flex min-w-0 items-center gap-3">
      <p className="min-w-0 truncate text-body font-medium text-ink">{room.title}</p>
      <ul className="flex items-center gap-1" aria-label="People in this room">
        {shown.map((p) => (
          <li
            key={p.userId}
            title={p.name}
            className="flex size-7 items-center justify-center rounded-full bg-card font-mono text-meta text-ink"
            style={{ boxShadow: `0 0 0 2px ${PEER_COLOURS[p.colour % PEER_COLOURS.length]}` }}
          >
            <span aria-hidden="true">{initials(p.name)}</span>
            <span className="sr-only">{p.name}</span>
          </li>
        ))}
        {extra > 0 && (
          <li className="px-1 font-mono text-small tabular-nums text-ink-2">+{extra}</li>
        )}
      </ul>
      <p
        role="status"
        className={`shrink-0 text-small ${status === "error" ? "text-negative" : live ? "text-ink-2" : "text-warning"}`}
      >
        {STATUS_TEXT[status]}
      </p>
      <Button size="sm" icon="users" onClick={onInvite}>
        {room.role === "owner" ? "Invite" : "Members"}
      </Button>
    </div>
  );
}
