"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "@/lib/api/client";
import type { RoomSummary } from "@/lib/api/types";
import { fromQuirkJson } from "@/lib/circuit-builder/quirk-json";
import type { CircuitState, QuirkCircuit } from "@/lib/circuit-builder/types";
import type { CollabBinding, Peer, RoomStatus } from "@/lib/collab/types";
import { useRoom } from "@/lib/collab/use-room";
import { readLabHash } from "@/lib/handoff";
import { emitKetEvent } from "@/lib/ket/events";
import { openTutor } from "@/lib/ai/tutor-context";
import { lessonHref, outlineById } from "@/content/curriculum";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { Icon } from "@/components/ui/icon";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import {
  ResizableGroup,
  ResizablePanel,
  ResizeHandle,
  usePanelRef,
} from "@/components/ui/resizable";
import { InviteDialog } from "@/components/collab/invite-dialog";
import { PresenceBar } from "@/components/collab/presence-bar";
import { RemoteSelections } from "@/components/collab/remote-selections";
import { ExportMenu } from "@/components/figure/export-menu";
import { ShareDialog } from "@/components/share/share-dialog";
import { BuilderToolbar } from "@/components/circuit-builder/builder-toolbar";
import { CanvasNote } from "@/components/circuit-builder/canvas-note";
import { CircuitGrid } from "@/components/circuit-builder/circuit-grid";
import { DragGhost } from "@/components/circuit-builder/drag-ghost";
import { GatePalette } from "@/components/circuit-builder/gate-palette";
import { ParameterEditor } from "@/components/circuit-builder/parameter-editor";
import { ResultsPanel } from "@/components/circuit-builder/results-panel";
import { useCircuitBuilder } from "@/components/circuit-builder/use-circuit-builder";
import { ExportPanel } from "./export-panel";
import { ImportQasmDialog } from "./import-qasm-dialog";
import { RunPanel } from "./run-panel";

const STORAGE_KEY = "lqs.lab.circuit";
const SAVE_DEBOUNCE_MS = 500;
const EMPTY: QuirkCircuit = { cols: [] };
const BOTTOM_TABS = [
  { id: "code", label: "Code" },
  { id: "run", label: "Run" },
];

interface RoomView {
  roomId: string;
  room: RoomSummary;
  status: RoomStatus;
  peers: Peer[];
  me: string | null;
  binding: CollabBinding;
}

/** The lab owner seeds a new room from their saved circuit when the page is opened with ?seed=lab. */
function readSeed(): CircuitState | null {
  if (typeof window === "undefined") return null;
  if (new URLSearchParams(window.location.search).get("seed") !== "lab") return null;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return null;
    const parsed = fromQuirkJson(saved);
    return parsed.ok ? parsed.circuit : null;
  } catch {
    return null;
  }
}

export function LabWorkspace({ roomId }: { roomId?: string }) {
  return roomId ? <RoomLab key={roomId} roomId={roomId} /> : <LabShell room={null} />;
}

function RoomProblem({ error }: { error: ApiError }) {
  const back = (
    <ButtonLink href="/lab/rooms" size="sm">
      All rooms
    </ButtonLink>
  );
  if (error.status === 401) {
    return (
      <ErrorState
        title="Sign in to join this room"
        message="Rooms are limited to their members."
        action={
          <ButtonLink href="/login" size="sm" variant="primary">
            Sign in
          </ButtonLink>
        }
      />
    );
  }
  if (error.status === 404 || error.status === 403) {
    return (
      <ErrorState
        title="Room not available"
        message="You are not a member of this room, or it no longer exists. Ask the owner for an invite code."
        code={error.code}
        action={back}
      />
    );
  }
  if (error.status === 409) {
    return (
      <ErrorState
        title="This room is full"
        message="A room holds up to 8 people. Ask the owner to remove someone, then join with the invite code."
        code={error.code}
        action={back}
      />
    );
  }
  return (
    <ErrorState
      title="Cannot open this room"
      message={errorMessage(error)}
      code={error.code}
      onRetry={() => window.location.reload()}
      action={back}
    />
  );
}

function RoomLab({ roomId }: { roomId: string }) {
  const [seed] = useState(readSeed);
  const r = useRoom(roomId, { seed });
  if (!r.binding || !r.room) {
    return (
      <div className="h-full min-h-0 overflow-auto p-6">
        <div className="mx-auto w-full max-w-[720px]">
          {r.error ? <RoomProblem error={r.error} /> : <LoadingBlock label="Loading room" lines={4} />}
        </div>
      </div>
    );
  }
  return (
    <LabShell
      room={{ roomId, room: r.room, status: r.status, peers: r.peers, me: r.me, binding: r.binding }}
    />
  );
}

function LabShell({ room }: { room: RoomView | null }) {
  const { toast } = useToast();
  const router = useRouter();
  const b = useCircuitBuilder({ collab: room?.binding ?? null });
  const { load } = b;
  const inRoom = room !== null;
  const [from, setFrom] = useState<string | null>(null);
  const [bottomTab, setBottomTab] = useState("code");
  const [qasmOpen, setQasmOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState({ left: true, right: true, bottom: true });

  const leftRef = usePanelRef();
  const rightRef = usePanelRef();
  const bottomRef = usePanelRef();

  // Autosave: only after the initial load has run, so the empty first state never overwrites storage.
  const loadedRef = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quirk = b.quirk;
  useEffect(() => {
    // Room mode never touches the saved lab circuit.
    if (inRoom || !loadedRef.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(quirk));
      } catch {
        /* storage unavailable: autosave is best effort */
      }
    }, SAVE_DEBOUNCE_MS);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [quirk, inRoom]);

  const applyHash = useCallback(() => {
    const hash = window.location.hash;
    let problem: string | null = null;
    if (hash === "#new") {
      problem = load(EMPTY);
      setFrom(null);
      history.replaceState(null, "", window.location.pathname + window.location.search);
    } else if (hash.startsWith("#circuit=")) {
      const parsed = readLabHash(hash);
      if (parsed) {
        // On first load, restore saved work first so the hash circuit lands on top of it and undo returns to it.
        if (!loadedRef.current) {
          try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved && saved !== JSON.stringify(parsed.circuit)) load(saved);
          } catch {
            /* storage unavailable: nothing to preserve */
          }
        }
        problem = load(parsed.circuit);
        setFrom(parsed.from);
      } else {
        problem = "The circuit in the link could not be read.";
      }
      history.replaceState(null, "", window.location.pathname + window.location.search);
    } else {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) problem = load(saved);
      } catch {
        /* storage unavailable: start empty */
      }
    }
    if (problem) toast({ title: "Could not load circuit", description: problem, tone: "error" });
    loadedRef.current = true;
  }, [load, toast]);

  useEffect(() => {
    // Room mode ignores #circuit= and #new hashes; the room is the source of truth.
    if (inRoom) return;
    let live = true;
    queueMicrotask(() => {
      if (live) applyHash();
    });
    window.addEventListener("hashchange", applyHash);
    return () => {
      live = false;
      window.removeEventListener("hashchange", applyHash);
    };
    // Run on mount and on hashchange only; applyHash identity changes must not reload the circuit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inRoom]);

  // Tell Ket about a simulator error once per distinct (code, col, wire); a cleared error resets the memory.
  const simError = b.view.error;
  const emittedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!simError) {
      emittedRef.current = null;
      return;
    }
    // Network and timeout failures are outages, not something wrong with the circuit.
    if (!simError.code) return;
    const key = `${simError.code}:${simError.col ?? ""}:${simError.wire ?? ""}`;
    if (emittedRef.current === key) return;
    emittedRef.current = key;
    emitKetEvent({
      type: "simulate-error",
      code: simError.code,
      message: simError.message,
      col: simError.col === undefined ? null : simError.col + 1,
      wire: simError.wire ?? null,
    });
  }, [simError]);

  // Side panels start collapsed below lg.
  useEffect(() => {
    if (!window.matchMedia("(min-width: 1024px)").matches) {
      leftRef.current?.collapse();
      rightRef.current?.collapse();
      queueMicrotask(() => setOpen((o) => ({ ...o, left: false, right: false })));
    }
  }, [leftRef, rightRef]);

  const toggle = (side: "left" | "right" | "bottom") => {
    const ref = side === "left" ? leftRef : side === "right" ? rightRef : bottomRef;
    const handle = ref.current;
    if (!handle) return;
    if (handle.isCollapsed()) handle.expand();
    else handle.collapse();
    setOpen((o) => ({ ...o, [side]: handle.isCollapsed() ? false : true }));
  };

  const lesson = from ? outlineById(from) : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-page" onKeyDown={b.onKeyDown}>
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b border-line bg-card px-3 py-2">
        <div className="min-w-0 flex-1">
          <BuilderToolbar {...b.toolbarProps} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {room ? (
            <PresenceBar
              status={room.status}
              peers={room.peers}
              me={room.me}
              room={room.room}
              onInvite={() => setInviteOpen(true)}
            />
          ) : from ? (
            <Link
              href={lesson ? lessonHref(from) : "/learn"}
              className="inline-flex h-8 items-center gap-2 rounded-md border border-line bg-raised px-3 text-small font-medium text-ink transition-colors duration-150 hover:border-line-strong"
            >
              <Icon name="chevron-left" />
              Back to lesson
            </Link>
          ) : null}
          <Button size="sm" icon="upload" onClick={() => setQasmOpen(true)}>
            Import QASM
          </Button>
          <Button size="sm" icon="share" disabled={b.isEmpty} onClick={() => setShareOpen(true)}>
            Share
          </Button>
          <ExportMenu circuit={b.quirk} qubits={b.circuit.qubits} disabled={b.isEmpty} />
          {!room && (
            <ButtonLink href="/lab/rooms" size="sm" icon="users">
              Co-edit
            </ButtonLink>
          )}
          <Button size="sm" icon="message" disabled={b.isEmpty} onClick={() => openTutor({ mode: "explain" })}>
            Explain
          </Button>
          <Button size="sm" icon="bolt" disabled={b.isEmpty} onClick={() => openTutor({ mode: "optimize" })}>
            Optimize
          </Button>
          <span aria-hidden className="mx-1 h-5 w-px bg-line-strong" />
          <IconButton icon="panel-left" label="Toggle gate palette" size="sm" active={open.left} onClick={() => toggle("left")} />
          <IconButton icon="panel-bottom" label="Toggle code and run panel" size="sm" active={open.bottom} onClick={() => toggle("bottom")} />
          <IconButton icon="panel-right" label="Toggle results panel" size="sm" active={open.right} onClick={() => toggle("right")} />
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <ResizableGroup id="lab-v3" orientation="horizontal">
          <ResizablePanel
            id="lab-left"
            unit="px"
            defaultSize={232}
            minSize={200}
            maxSize={320}
            collapsible
            panelRef={leftRef}
            className="min-h-0 bg-card"
          >
            <div className="flex h-full min-h-0 flex-col gap-6 overflow-auto p-4">
              <GatePalette {...b.paletteProps} />
              <ParameterEditor {...b.paramProps} />
            </div>
          </ResizablePanel>
          <ResizeHandle label="Resize gate palette" />
          <ResizablePanel id="lab-centre" defaultSize={50} minSize={30} className="min-h-0 min-w-0">
            <ResizableGroup id="lab-v3-center" orientation="vertical">
              <ResizablePanel id="lab-canvas" defaultSize={65} minSize={25} className="min-h-0">
                <div data-ket-avoid className="relative h-full min-h-0">
                  <div ref={gridRef} className="bg-graph h-full min-h-0 overflow-auto p-6">
                    <CircuitGrid {...b.gridProps} />
                    <CanvasNote circuit={b.circuit} error={b.view.error} />
                  </div>
                  {room && (
                    <RemoteSelections
                      containerRef={gridRef}
                      peers={room.peers}
                      revision={room.binding.revision}
                    />
                  )}
                </div>
              </ResizablePanel>
              <ResizeHandle label="Resize code and run panel" />
              <ResizablePanel
                id="lab-bottom"
                defaultSize={35}
                minSize={15}
                collapsible
                panelRef={bottomRef}
                className="min-h-0 bg-card"
              >
                <div className="flex h-full min-h-0 flex-col">
                  <div className="shrink-0 px-3">
                    <Tabs
                      tabs={BOTTOM_TABS}
                      value={bottomTab}
                      onChange={setBottomTab}
                      ariaLabel="Code and run"
                      idPrefix="lab-bottom"
                    />
                  </div>
                  <div
                    role="tabpanel"
                    id="lab-bottom-panel-code"
                    aria-labelledby="lab-bottom-tab-code"
                    hidden={bottomTab !== "code"}
                    className="min-h-0 flex-1 overflow-auto p-4"
                  >
                    <ExportPanel circuit={b.quirk} qubits={b.circuit.qubits} isEmpty={b.isEmpty} />
                  </div>
                  <div
                    role="tabpanel"
                    id="lab-bottom-panel-run"
                    aria-labelledby="lab-bottom-tab-run"
                    hidden={bottomTab !== "run"}
                    className="min-h-0 flex-1 overflow-auto"
                  >
                    <RunPanel circuit={b.quirk} qubits={b.circuit.qubits} isEmpty={b.isEmpty} />
                  </div>
                </div>
              </ResizablePanel>
            </ResizableGroup>
          </ResizablePanel>
          <ResizeHandle label="Resize results panel" />
          <ResizablePanel
            id="lab-right"
            unit="px"
            defaultSize={400}
            minSize={360}
            collapsible
            panelRef={rightRef}
            className="min-h-0 bg-page"
          >
            <div className="h-full min-h-0 overflow-auto p-3">
              <ResultsPanel {...b.resultsProps} />
            </div>
          </ResizablePanel>
        </ResizableGroup>
      </div>

      <ImportQasmDialog open={qasmOpen} onClose={() => setQasmOpen(false)} onImport={b.load} />
      <ShareDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        payload={{ kind: "circuit", circuit: b.quirk }}
        defaultTitle={room ? room.room.title : "Lab circuit"}
      />
      {room && (
        <InviteDialog
          open={inviteOpen}
          onClose={() => setInviteOpen(false)}
          roomId={room.roomId}
          onLeft={() => router.push("/lab/rooms")}
        />
      )}
      <DragGhost drag={b.drag} />
      <p className="sr-only" aria-live="polite">
        {b.announcement}
      </p>
    </div>
  );
}
