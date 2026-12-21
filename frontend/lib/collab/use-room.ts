"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Y from "yjs";
import { api } from "../api";
import { ApiError } from "../api/client";
import type { RoomMember, RoomSummary } from "../api/types";
import type { CellRef, CircuitState } from "../circuit-builder/types";
import { getSupabase } from "../supabase/client";
import { applyState, createCircuitDoc, encodeState, readCircuit, writeCircuit } from "./circuit-doc";
import { createSupabaseWire } from "./supabase-wire";
import type { WirePeer } from "./supabase-wire";
import { bindDoc } from "./sync";
import { PEER_COLOURS } from "./types";
import type { CollabBinding, Peer, RoomStatus } from "./types";

const SELECTION_THROTTLE_MS = 100;
const SNAPSHOT_EVERY_UPDATES = 20;
const SNAPSHOT_IDLE_MS = 5000;

interface Runtime {
  commit(next: CircuitState): void;
  undo(): void;
  redo(): void;
  setSelection(at: CellRef | null): void;
  leave(): Promise<void>;
}

interface View {
  revision: number;
  circuit: CircuitState;
  canUndo: boolean;
  canRedo: boolean;
}

interface State {
  roomId: string;
  status: RoomStatus;
  room: RoomSummary | null;
  members: RoomMember[];
  presence: WirePeer[];
  selections: Record<string, CellRef | null>;
  me: string | null;
  view: View | null;
  runtime: Runtime | null;
  error: ApiError | null;
}

function emptyState(roomId: string): State {
  return {
    roomId,
    status: "loading",
    room: null,
    members: [],
    presence: [],
    selections: {},
    me: null,
    view: null,
    runtime: null,
    error: null,
  };
}

function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  return new ApiError({
    kind: "network",
    message: e instanceof Error ? e.message : "Something went wrong.",
    code: "NETWORK",
  });
}

function parseSelection(v: unknown): CellRef | null {
  if (typeof v !== "object" || v === null) return null;
  const { col, wire } = v as Record<string, unknown>;
  if (typeof col !== "number" || typeof wire !== "number") return null;
  if (!Number.isInteger(col) || !Number.isInteger(wire)) return null;
  return { col, wire };
}

/** Same colour for the same member on every screen, distinct for the first four. */
function colourFor(userId: string, members: RoomMember[]): number {
  const ids = members.map((m) => m.userId).sort();
  const at = ids.indexOf(userId);
  if (at >= 0) return at % PEER_COLOURS.length;
  let h = 0;
  for (const c of userId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % PEER_COLOURS.length;
}

function displayName(
  meta: Record<string, unknown> | undefined,
  email: string | undefined,
  members: RoomMember[],
  userId: string,
): string {
  const fromMember = members.find((m) => m.userId === userId)?.displayName;
  const raw = meta?.full_name ?? meta?.name ?? fromMember;
  if (typeof raw === "string" && raw) return raw;
  if (email) return email.split("@")[0];
  return "Editor";
}

export function useRoom(
  roomId: string,
  o?: { seed?: CircuitState | null },
): {
  status: RoomStatus;
  room: RoomSummary | null;
  members: RoomMember[];
  peers: Peer[];
  me: string | null;
  binding: CollabBinding | null;
  error: ApiError | null;
  leave(): Promise<void>;
} {
  const [state, setState] = useState<State>(() => emptyState(roomId));
  const seedRef = useRef<CircuitState | null>(o?.seed ?? null);
  useEffect(() => {
    seedRef.current = o?.seed ?? null;
  });

  useEffect(() => {
    let cancelled = false;
    const cleanups: (() => void)[] = [];
    const patch = (p: Partial<State>): void => {
      if (cancelled) return;
      setState((prev) => (prev.roomId === roomId ? { ...prev, ...p } : prev));
    };
    const fail = (e: unknown): void => {
      if (cancelled) return;
      setState((prev) =>
        prev.roomId === roomId && prev.status !== "error"
          ? { ...prev, status: "error", error: toApiError(e) }
          : prev,
      );
    };

    const run = async (): Promise<void> => {
      const supabase = getSupabase();
      const session = supabase ? (await supabase.auth.getSession()).data.session : null;
      if (cancelled) return;
      if (!session) {
        fail(new ApiError({ kind: "http", status: 401, code: "UNAUTHORIZED", message: "Sign in to join this room." }));
        return;
      }
      const userId = session.user.id;

      const detail = await api.rooms.get(roomId);
      if (cancelled) return;
      const { room, members } = detail;
      let seq = detail.snapshot.seq;

      const name = displayName(
        session.user.user_metadata as Record<string, unknown> | undefined,
        session.user.email,
        members,
        userId,
      );
      const colour = colourFor(userId, members);

      const doc = createCircuitDoc();
      if (detail.snapshot.state) {
        try {
          applyState(doc, detail.snapshot.state);
        } catch {
          // an unreadable snapshot is treated as empty; peers send the real state on sync
        }
      }
      const seeded = !detail.snapshot.state && room.role === "owner" && seedRef.current;
      if (seeded) writeCircuit(doc, seedRef.current as CircuitState, "seed");

      const um = new Y.UndoManager(
        [doc.getMap("meta"), doc.getMap("init"), doc.getArray("order"), doc.getMap("cols")],
        { trackedOrigins: new Set([userId]) },
      );

      let revision = 0;
      const view = (): View => ({
        revision,
        circuit: readCircuit(doc),
        canUndo: um.undoStack.length > 0,
        canRedo: um.redoStack.length > 0,
      });
      const publish = (bump: boolean): void => {
        if (bump) revision += 1;
        patch({ view: view() });
      };

      const link = createSupabaseWire(room.channel, { userId, name, colour });
      // wire identity is per session: two tabs of one user must not drop each other's messages
      const sessionId = `${userId}:${doc.clientID}`;
      const sync = bindDoc(doc, link.wire, sessionId);
      cleanups.push(sync.dispose);

      // ---- snapshot leader
      let peerIds: string[] = [];
      let updatesSincePut = 0;
      let dirty = false;
      let putting = false;
      let changes = 0;
      let idleTimer: ReturnType<typeof setTimeout> | null = null;

      const isLeader = (): boolean => peerIds.every((id) => id >= userId);

      const put = async (final = false): Promise<void> => {
        if (putting || !dirty || (cancelled && !final)) return;
        putting = true;
        try {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const mark = changes;
              const res = await api.rooms.putSnapshot(roomId, { baseSeq: seq, state: encodeState(doc) });
              seq = res.seq;
              if (changes === mark) {
                dirty = false;
                updatesSincePut = 0;
              } else if (!cancelled) {
                // edits landed while the PUT was in flight; they are not in this snapshot
                if (idleTimer) clearTimeout(idleTimer);
                idleTimer = setTimeout(maybePut, SNAPSHOT_IDLE_MS);
              }
              return;
            } catch (e) {
              if (!(e instanceof ApiError) || e.status !== 409 || attempt === 1) return;
              const fresh = await api.rooms.get(roomId);
              seq = fresh.snapshot.seq;
              if (fresh.snapshot.state) applyState(doc, fresh.snapshot.state);
            }
          }
        } catch {
          // stays dirty; the next change or hide tries again
        } finally {
          putting = false;
        }
      };
      const maybePut = (): void => {
        if (isLeader()) void put();
      };

      const onDocUpdate = (): void => {
        dirty = true;
        changes += 1;
        updatesSincePut += 1;
        publish(true);
        if (updatesSincePut >= SNAPSHOT_EVERY_UPDATES) maybePut();
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(maybePut, SNAPSHOT_IDLE_MS);
      };
      doc.on("update", onDocUpdate);
      const onStack = (): void => publish(false);
      um.on("stack-item-added", onStack);
      um.on("stack-item-popped", onStack);
      um.on("stack-cleared", onStack);
      const onHidden = (): void => {
        if (document.visibilityState === "hidden") maybePut();
      };
      document.addEventListener("visibilitychange", onHidden);
      cleanups.push(() => {
        doc.off("update", onDocUpdate);
        um.off("stack-item-added", onStack);
        um.off("stack-item-popped", onStack);
        um.off("stack-cleared", onStack);
        document.removeEventListener("visibilitychange", onHidden);
        if (idleTimer) clearTimeout(idleTimer);
        // final flush: runs although the effect teardown has set cancelled
        if (isLeader()) void put(true);
        um.destroy();
      });

      // ---- selection
      let lastSel: CellRef | null = null;
      let pendingSel: { at: CellRef | null } | null = null;
      let selTimer: ReturnType<typeof setTimeout> | null = null;
      let lastSent = Number.NEGATIVE_INFINITY;
      const sendSel = (at: CellRef | null): void => {
        lastSent = Date.now();
        link.wire.send({ t: "cursor", from: sessionId, sel: at }).catch(() => {});
      };
      const flushSel = (): void => {
        selTimer = null;
        if (pendingSel) {
          const { at } = pendingSel;
          pendingSel = null;
          sendSel(at);
        }
      };
      cleanups.push(() => {
        if (selTimer) clearTimeout(selTimer);
      });

      cleanups.push(
        link.wire.subscribe((m) => {
          if (m.t !== "cursor" || typeof m.from !== "string" || m.from === sessionId) return;
          const from = m.from;
          const peerUser = from.slice(0, from.lastIndexOf(":") >= 0 ? from.lastIndexOf(":") : undefined);
          if (peerUser === userId) return;
          const sel = parseSelection(m.sel);
          setState((prev) =>
            prev.roomId === roomId ? { ...prev, selections: { ...prev.selections, [peerUser]: sel } } : prev,
          );
        }),
      );

      let knownPeers = new Set<string>();
      cleanups.push(
        link.onPeers((list) => {
          peerIds = list.map((p) => p.userId).filter((id) => id !== userId);
          const fresh = peerIds.some((id) => !knownPeers.has(id));
          knownPeers = new Set(peerIds);
          patch({ presence: list.filter((p) => p.userId !== userId) });
          // a newcomer has not seen where we are
          if (fresh && lastSel) sendSel(lastSel);
        }),
      );
      cleanups.push(
        link.onStatus((s) => {
          if (s === "error") {
            fail(
              new ApiError({
                kind: "network",
                status: 0,
                code: "CHANNEL_ERROR",
                message: "Could not join the live channel for this room.",
              }),
            );
            return;
          }
          patch({ status: s });
          if (s === "live") sync.requestSync();
        }),
      );
      cleanups.push(() => {
        void link.close();
      });

      const runtime: Runtime = {
        commit(next) {
          writeCircuit(doc, next, userId);
        },
        undo() {
          um.undo();
        },
        redo() {
          um.redo();
        },
        setSelection(at) {
          lastSel = at;
          pendingSel = { at };
          const wait = SELECTION_THROTTLE_MS - (Date.now() - lastSent);
          if (wait <= 0) {
            if (selTimer) clearTimeout(selTimer);
            flushSel();
          } else if (!selTimer) {
            selTimer = setTimeout(flushSel, wait);
          }
        },
        async leave() {
          await api.rooms.removeMember(roomId, userId);
          await link.close();
        },
      };

      patch({
        status: "connecting",
        room,
        members,
        me: userId,
        view: view(),
        runtime,
      });
      if (seeded) {
        dirty = true;
        void put();
      }
    };

    run().catch(fail);

    return () => {
      cancelled = true;
      for (const fn of cleanups.reverse()) {
        try {
          fn();
        } catch {
          // keep tearing down
        }
      }
    };
  }, [roomId]);

  const current = state.roomId === roomId ? state : emptyState(roomId);
  const { view, runtime } = current;

  const binding = useMemo<CollabBinding | null>(() => {
    if (!view || !runtime) return null;
    return {
      revision: view.revision,
      circuit: view.circuit,
      canUndo: view.canUndo,
      canRedo: view.canRedo,
      commit: runtime.commit,
      undo: runtime.undo,
      redo: runtime.redo,
      setSelection: runtime.setSelection,
    };
  }, [view, runtime]);

  const peers = useMemo<Peer[]>(
    () =>
      current.presence.map((p) => ({
        userId: p.userId,
        name: p.name,
        colour: p.colour,
        selection: current.selections[p.userId] ?? null,
      })),
    [current.presence, current.selections],
  );

  const leave = useCallback(async (): Promise<void> => {
    if (runtime) await runtime.leave();
  }, [runtime]);

  return {
    status: current.status,
    room: current.room,
    members: current.members,
    peers,
    me: current.me,
    binding,
    error: current.error,
    leave,
  };
}
