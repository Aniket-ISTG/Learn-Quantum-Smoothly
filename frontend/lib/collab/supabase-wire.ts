import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "../supabase/client";
import type { Wire, WireMsg } from "./types";

export type WireStatus = "connecting" | "live" | "reconnecting" | "offline" | "error";

export interface WirePeer {
  userId: string;
  name: string;
  colour: number;
}

export interface SupabaseWire {
  wire: Wire;
  onPeers(fn: (p: WirePeer[]) => void): () => void;
  onStatus(fn: (s: WireStatus) => void): () => void;
  close(): Promise<void>;
}

const EVENT = "y";

/** Removals still in flight, so a remount on the same topic waits for the old channel to go. */
const closing = new Map<string, Promise<unknown>>();

function readPeers(state: Record<string, unknown[]>): WirePeer[] {
  const out: WirePeer[] = [];
  for (const [userId, metas] of Object.entries(state)) {
    const meta = Array.isArray(metas) ? (metas[metas.length - 1] as Record<string, unknown> | undefined) : undefined;
    if (!meta || typeof meta !== "object") continue;
    const colour = meta.colour;
    out.push({
      userId,
      name: typeof meta.name === "string" ? meta.name : "Editor",
      colour: typeof colour === "number" && Number.isInteger(colour) && colour >= 0 ? colour : 0,
    });
  }
  return out.sort((a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
}

/**
 * Joins the private channel `channel` and exposes it as a `Wire`, a peer list
 * and a status. Delivery is best effort: a send while the channel is not live
 * is dropped, because the sync that follows every (re)subscribe repairs it.
 * Join errors before the first SUBSCRIBED end in "error"; after it they mean
 * "reconnecting".
 */
export function createSupabaseWire(
  channel: string,
  me: { userId: string; name: string; colour: number },
): SupabaseWire {
  const msgListeners = new Set<(m: WireMsg) => void>();
  const peerListeners = new Set<(p: WirePeer[]) => void>();
  const statusListeners = new Set<(s: WireStatus) => void>();

  let status: WireStatus = "connecting";
  let peers: WirePeer[] = [];
  let ch: RealtimeChannel | null = null;
  let closed = false;
  let everLive = false;
  let failed = false;

  const setStatus = (s: WireStatus): void => {
    if (closed || failed || s === status) return;
    if (s === "error") failed = true;
    status = s;
    for (const fn of [...statusListeners]) fn(s);
  };

  const emitPeers = (): void => {
    if (!ch || closed) return;
    peers = readPeers(ch.presenceState() as Record<string, unknown[]>);
    for (const fn of [...peerListeners]) fn(peers);
  };

  const onOnline = (): void => {
    if (status !== "offline") return;
    // The socket may have survived the blip, in which case no SUBSCRIBED follows.
    // Going live again is what makes the room hook send sync1.
    if (ch && ch.state === "joined") setStatus("live");
    else setStatus(everLive ? "reconnecting" : "connecting");
  };
  const onOffline = (): void => setStatus("offline");

  const start = async (): Promise<void> => {
    const supabase = getSupabase();
    if (!supabase) {
      setStatus("error");
      return;
    }
    try {
      await closing.get(channel);
      await supabase.realtime.setAuth();
    } catch {
      setStatus("error");
      return;
    }
    if (closed) return;

    const chan = supabase.channel(channel, {
      config: {
        private: true,
        broadcast: { self: false },
        presence: { key: me.userId },
      },
    });
    ch = chan;
    chan.on("broadcast", { event: EVENT }, (msg: { payload?: unknown }) => {
      const p = msg.payload;
      if (typeof p !== "object" || p === null) return;
      for (const fn of [...msgListeners]) fn(p as WireMsg);
    });
    chan.on("presence", { event: "sync" }, emitPeers);
    chan.subscribe((s: string) => {
      if (closed) return;
      if (s === "SUBSCRIBED") {
        everLive = true;
        setStatus("live");
        chan.track({ name: me.name, colour: me.colour }).catch(() => {});
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") {
        setStatus(everLive ? "reconnecting" : "error");
      } else if (s === "CLOSED") {
        setStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "reconnecting");
      }
    });
  };

  if (typeof window !== "undefined") {
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    if (!navigator.onLine) status = "offline";
  }
  void start();

  const wire: Wire = {
    async send(m: WireMsg): Promise<void> {
      if (closed || !ch || ch.state !== "joined") return;
      await ch.send({ type: "broadcast", event: EVENT, payload: m });
    },
    subscribe(fn: (m: WireMsg) => void): () => void {
      msgListeners.add(fn);
      return () => {
        msgListeners.delete(fn);
      };
    },
  };

  return {
    wire,
    onPeers(fn) {
      peerListeners.add(fn);
      return () => {
        peerListeners.delete(fn);
      };
    },
    onStatus(fn) {
      statusListeners.add(fn);
      return () => {
        statusListeners.delete(fn);
      };
    },
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      if (typeof window !== "undefined") {
        window.removeEventListener("online", onOnline);
        window.removeEventListener("offline", onOffline);
      }
      msgListeners.clear();
      peerListeners.clear();
      statusListeners.clear();
      const chan = ch;
      const supabase = getSupabase();
      if (!chan || !supabase) return;
      const done = supabase.removeChannel(chan).catch(() => null);
      closing.set(channel, done);
      await done;
      if (closing.get(channel) === done) closing.delete(channel);
    },
  };
}
