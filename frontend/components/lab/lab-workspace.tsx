"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { QuirkCircuit } from "@/lib/circuit-builder/types";
import { readLabHash } from "@/lib/handoff";
import { openTutor } from "@/lib/ai/tutor-context";
import { lessonHref, outlineById } from "@/content/curriculum";
import { Button, IconButton } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import {
  ResizableGroup,
  ResizablePanel,
  ResizeHandle,
  usePanelRef,
} from "@/components/ui/resizable";
import { BuilderToolbar } from "@/components/circuit-builder/builder-toolbar";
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

export function LabWorkspace() {
  const { toast } = useToast();
  const b = useCircuitBuilder();
  const { load } = b;
  const [from, setFrom] = useState<string | null>(null);
  const [bottomTab, setBottomTab] = useState("code");
  const [qasmOpen, setQasmOpen] = useState(false);
  const [open, setOpen] = useState({ left: true, right: true, bottom: true });

  const leftRef = usePanelRef();
  const rightRef = usePanelRef();
  const bottomRef = usePanelRef();

  // Autosave: only after the initial load has run, so the empty first state never overwrites storage.
  const loadedRef = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quirk = b.quirk;
  useEffect(() => {
    if (!loadedRef.current) return;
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
  }, [quirk]);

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
  }, []);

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
          {from && (
            <Link
              href={lesson ? lessonHref(from) : "/learn"}
              className="inline-flex h-8 items-center gap-2 rounded-md border border-line bg-raised px-3 text-small font-medium text-ink transition-colors duration-150 hover:border-line-strong"
            >
              <Icon name="chevron-left" />
              Back to lesson
            </Link>
          )}
          <Button size="sm" icon="upload" onClick={() => setQasmOpen(true)}>
            Import QASM
          </Button>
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
                <div className="bg-graph h-full min-h-0 overflow-auto p-6">
                  <CircuitGrid {...b.gridProps} />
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
                    <ExportPanel circuit={b.quirk} qubits={b.circuit.qubits} isEmpty={b.isEmpty} onImport={b.load} />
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
      <DragGhost drag={b.drag} />
      <p className="sr-only" aria-live="polite">
        {b.announcement}
      </p>
    </div>
  );
}
