import * as Y from "yjs";
import { REMOTE_ORIGIN, fromBase64, toBase64 } from "./circuit-doc";
import type { Wire, WireMsg } from "./types";

/** Least time between gap-repair requests, so a burst of updates asks once. */
const REPAIR_GAP_MS = 200;

/**
 * Joins a doc to a wire. Local transactions go out as `update`. Anything
 * received is applied with origin "remote" and never sent back out. Nothing
 * here depends on order or on exactly-once delivery: applying is idempotent,
 * a gap in a peer's updates asks for a diff, and `requestSync` is the caller's
 * hook for join and reconnect.
 */
export function bindDoc(
  doc: Y.Doc,
  wire: Wire,
  me: string,
): { requestSync(): void; dispose(): void } {
  let disposed = false;
  let lastRepair = Number.NEGATIVE_INFINITY;

  const send = (m: WireMsg): void => {
    if (disposed) return;
    try {
      wire.send(m).catch(() => {});
    } catch {
      // a failed send is repaired by the next sync
    }
  };

  const requestSync = (): void => {
    send({ t: "sync1", from: me, sv: toBase64(Y.encodeStateVector(doc)) });
  };

  const onLocal = (update: Uint8Array, origin: unknown): void => {
    if (origin === REMOTE_ORIGIN) return;
    send({ t: "update", from: me, u: toBase64(update) });
  };
  doc.on("update", onLocal);

  const hasGap = (): boolean => doc.store.pendingStructs !== null || doc.store.pendingDs !== null;

  const apply = (b64: string): void => {
    try {
      Y.applyUpdate(doc, fromBase64(b64), REMOTE_ORIGIN);
    } catch {
      return;
    }
    if (hasGap()) {
      const now = Date.now();
      if (now - lastRepair >= REPAIR_GAP_MS) {
        lastRepair = now;
        requestSync();
      }
    }
  };

  /** True when the sender's state vector has clocks this doc has not seen. */
  const senderHasMore = (sv: Uint8Array): boolean => {
    const theirs = Y.decodeStateVector(sv);
    const mine = Y.decodeStateVector(Y.encodeStateVector(doc));
    for (const [client, clock] of theirs) {
      if (clock > (mine.get(client) ?? 0)) return true;
    }
    return false;
  };

  const onSync1 = (msg: { from: string; sv: string }): void => {
    let sv: Uint8Array;
    let diff: Uint8Array;
    try {
      sv = fromBase64(msg.sv);
      diff = Y.encodeStateAsUpdate(doc, sv);
    } catch {
      return;
    }
    send({ t: "sync2", from: me, to: msg.from, u: toBase64(diff) });
    // The asker may hold edits made while it was cut off; ask back once, and
    // only while it has something we lack, so two peers cannot ping-pong.
    try {
      if (senderHasMore(sv)) requestSync();
    } catch {
      // unreadable state vector: the diff above is all we can do
    }
  };

  const unsubscribe = wire.subscribe((msg) => {
    if (disposed || typeof msg !== "object" || msg === null || msg.from === me) return;
    switch (msg.t) {
      case "update":
        if (typeof msg.u === "string") apply(msg.u);
        break;
      case "sync1":
        if (typeof msg.sv === "string" && typeof msg.from === "string") onSync1(msg);
        break;
      case "sync2":
        if (msg.to === me && typeof msg.u === "string") apply(msg.u);
        break;
      default:
        break;
    }
  });

  return {
    requestSync,
    dispose() {
      if (disposed) return;
      disposed = true;
      doc.off("update", onLocal);
      unsubscribe();
    },
  };
}
