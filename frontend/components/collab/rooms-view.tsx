"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { ApiError, errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import type { RoomSummary } from "@/lib/api/types";
import { useSession } from "@/lib/auth/use-session";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/states";

const TITLE_MAX = 120;

function joinMessage(err: unknown): string {
  if (err instanceof ApiError && err.status === 404) return "No room with that code";
  if (err instanceof ApiError && err.status === 409) return "That room is full";
  return errorMessage(err);
}

export function RoomsView() {
  const session = useSession();
  const signedIn = session.status === "signed-in";

  if (session.status === "loading") return <LoadingBlock label="Checking sign-in" lines={3} />;
  if (!signedIn) {
    return (
      <EmptyState
        icon={<Icon name="users" size={24} />}
        title="Sign in to co-edit"
        description="Rooms belong to your account, so you need to be signed in to make or join one."
        action={
          <ButtonLink href="/login?next=%2Flab%2Frooms" variant="primary" size="sm">
            Sign in
          </ButtonLink>
        }
      />
    );
  }
  return <RoomsBody />;
}

function RoomsBody() {
  const router = useRouter();
  const rooms = useResource<RoomSummary[]>(
    "rooms",
    async () =>
      [...(await api.rooms.list()).rooms].sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      ),
    { isEmpty: (d) => d.length === 0 },
  );

  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setCreateError("Give the room a title");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const { room } = await api.rooms.create({ title: trimmed });
      router.push(`/lab/rooms/${encodeURIComponent(room.id)}?seed=lab`);
    } catch (err) {
      setCreateError(
        err instanceof ApiError && err.status === 409
          ? "You own 20 rooms. Leave or remove one to make another"
          : errorMessage(err),
      );
      setCreating(false);
    }
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setJoinError("Enter an invite code");
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const { room } = await api.rooms.join(trimmed);
      router.push(`/lab/rooms/${encodeURIComponent(room.id)}`);
    } catch (err) {
      setJoinError(joinMessage(err));
      setJoining(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section aria-labelledby="my-rooms-heading" className="flex flex-col gap-3">
        <h2 id="my-rooms-heading" className="text-sub font-medium text-ink">
          Your rooms
        </h2>
        {(rooms.status === "idle" || rooms.status === "loading") && (
          <LoadingBlock label="Loading your rooms" lines={3} />
        )}
        {rooms.status === "error" && (
          <ErrorState
            title="Could not load your rooms"
            message={errorMessage(rooms.error)}
            onRetry={rooms.reload}
          />
        )}
        {rooms.status === "empty" && (
          <EmptyState
            icon={<Icon name="users" size={24} />}
            title="No rooms yet"
            description="Make a room, or join one with an invite code."
          />
        )}
        {rooms.status === "success" && rooms.data && (
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line bg-card">
            {rooms.data.map((r) => (
              <li key={r.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <Icon name="users" className="shrink-0 text-ink-3" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body text-ink">{r.title}</p>
                  <p className="text-meta text-ink-3">
                    {r.role === "owner" ? "Owner" : "Editor"} ·{" "}
                    <span className="font-mono tabular-nums">{r.memberCount}</span>{" "}
                    {r.memberCount === 1 ? "member" : "members"}
                  </p>
                </div>
                <Link
                  href={`/lab/rooms/${encodeURIComponent(r.id)}`}
                  className="inline-flex h-8 items-center gap-1 rounded-md px-3 text-small text-accent-ink transition-colors duration-150 hover:bg-accent-soft"
                >
                  Open
                  <Icon name="chevron-right" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-col gap-6">
        <form
          onSubmit={create}
          noValidate
          className="flex flex-col gap-3 rounded-xl border border-line bg-card p-5"
        >
          <h2 className="text-sub font-medium text-ink">New room</h2>
          <Field
            label="Title"
            htmlFor="room-title"
            hint={`${title.length}/${TITLE_MAX}. Starts from your current lab circuit.`}
            error={createError ?? undefined}
          >
            <Input
              id="room-title"
              value={title}
              maxLength={TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Bell pair practice"
            />
          </Field>
          <div>
            <Button type="submit" variant="primary" size="sm" icon="plus" loading={creating}>
              Create room
            </Button>
          </div>
        </form>

        <form
          onSubmit={join}
          noValidate
          className="flex flex-col gap-3 rounded-xl border border-line bg-card p-5"
        >
          <h2 className="text-sub font-medium text-ink">Join with a code</h2>
          <Field label="Invite code" htmlFor="room-code" error={joinError ?? undefined}>
            <Input
              id="room-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          </Field>
          <div>
            <Button type="submit" size="sm" icon="link" loading={joining}>
              Join room
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
