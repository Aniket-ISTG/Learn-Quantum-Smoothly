import type { CellRef, CircuitState } from "../circuit-builder/types";

/** Peer colours, indexed by `Peer.colour`. Each is readable on the white canvas. */
export const PEER_COLOURS: readonly string[] = ["#1e40af", "#7c6f5b", "#b45309", "#57534e"];

export interface Peer {
  userId: string;
  name: string;
  colour: number;
  selection: CellRef | null;
}

export type RoomStatus = "loading" | "connecting" | "live" | "reconnecting" | "offline" | "error";

/** Every binary value is base64 text. */
export type WireMsg =
  | { t: "update"; from: string; u: string }
  | { t: "sync1"; from: string; sv: string }
  | { t: "sync2"; from: string; to: string; u: string }
  | { t: "cursor"; from: string; sel: CellRef | null };

/** Broadcast-style transport: `send` reaches every other peer, never the sender. */
export interface Wire {
  send(m: WireMsg): Promise<void>;
  subscribe(fn: (m: WireMsg) => void): () => void;
}

export interface CollabBinding {
  revision: number;
  circuit: CircuitState;
  commit(next: CircuitState): void;
  undo(): void;
  redo(): void;
  canUndo: boolean;
  canRedo: boolean;
  setSelection(at: CellRef | null): void;
}
