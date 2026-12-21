"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import type {
  BackendId,
  CircuitRunResult,
  CodeRunResult,
  CompareResponse,
  Framework,
  QuirkCircuit,
} from "@/lib/api/types";
import { clearTutorContext, openTutor, publishTutorContext } from "@/lib/ai/tutor-context";
import { takeCodeHandoff } from "@/lib/handoff";
import { emitKetEvent } from "@/lib/ket/events";
import { useLiveCircuit } from "@/lib/circuit-tracker";
import { joinCells, locateLine, splitCells, type ParseResult, type ParsedNotebook } from "@/lib/notebook/ipynb";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Select, Input } from "@/components/ui/field";
import { ResizableGroup, ResizablePanel, ResizeHandle } from "@/components/ui/resizable";
import { BackendPicker, useBackends } from "@/components/lab/backend-picker";
import { CodeEditor, type CodeMarker } from "./code-editor";
import { RunOutput } from "./run-output";
import { DebugCard } from "./debug-card";
import { GenerateCode } from "./generate-code";
import { NotebookBar, OpenNotebookButton } from "./notebook-bar";
import { ShareDialog } from "@/components/share/share-dialog";
import { TEMPLATES } from "./templates";

type Mode = Framework | "qasm";
type Result = CodeRunResult | CircuitRunResult | CompareResponse;

const MODES: { id: Mode; label: string }[] = [
  { id: "qiskit", label: "Qiskit" },
  { id: "pennylane", label: "PennyLane" },
  { id: "cirq", label: "Cirq" },
  { id: "qasm", label: "OpenQASM 2" },
];
const RUNS_ON: Record<Framework, string> = {
  qiskit: "Runs on Aer",
  pennylane: "Runs on default.qubit",
  cirq: "Runs on cirq.Simulator",
};
const MODE_KEY = "lqs.code.mode";
const RESTORE_MS = 10_000;

type Notebook = Pick<ParsedNotebook, "name" | "cells" | "skipped" | "framework">;
interface Snapshot {
  mode: Mode;
  text: string;
  notebook: Notebook | null;
}
interface Notice {
  message: string;
  snapshot: Snapshot;
}

function isMode(v: unknown): v is Mode {
  return v === "qiskit" || v === "pennylane" || v === "cirq" || v === "qasm";
}
function loadText(mode: Mode): string {
  try {
    return window.localStorage.getItem(`lqs.code.${mode}`) ?? TEMPLATES[mode];
  } catch {
    return TEMPLATES[mode];
  }
}
function saveText(mode: Mode, text: string): void {
  try {
    window.localStorage.setItem(`lqs.code.${mode}`, text);
  } catch {
    /* storage unavailable */
  }
}
function saveMode(mode: Mode): void {
  try {
    window.localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* storage unavailable */
  }
}
function lineText(src: string, line: number): string {
  return src.split("\n")[line - 1] ?? "";
}

interface TrackedMarker extends CodeMarker {
  text: string;
}

function useIsWide(): boolean {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return wide;
}

export function CodeWorkspace() {
  const wide = useIsWide();
  const backends = useBackends();
  const [mode, setMode] = useState<Mode>("qiskit");
  const [text, setText] = useState<string>(TEMPLATES.qiskit);
  const [ready, setReady] = useState(false);
  const [backend, setBackend] = useState<BackendId>("aer");
  const [deviceId, setDeviceId] = useState("");
  const [shots, setShots] = useState("1024");
  const [compare, setCompare] = useState(false);
  const [status, setStatus] = useState<"idle" | "running" | "error" | "success">("idle");
  const [result, setResult] = useState<Result | null>(null);
  const [ranSource, setRanSource] = useState("");
  const [error, setError] = useState<ApiError | null>(null);
  const [elapsedS, setElapsedS] = useState(0);
  const [markers, setMarkers] = useState<TrackedMarker[]>([]);
  const [notebook, setNotebook] = useState<Notebook | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [errorWhere, setErrorWhere] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const live = useLiveCircuit();
  const circuit = live.hasCircuit && live.circuit ? (live.circuit as QuirkCircuit) : null;
  const abortRef = useRef<AbortController | null>(null);
  const textRef = useRef(text);
  const modeRef = useRef(mode);
  const notebookRef = useRef(notebook);
  useEffect(() => {
    textRef.current = text;
    modeRef.current = mode;
    notebookRef.current = notebook;
  }, [text, mode, notebook]);

  // Restore per-mode text; a handoff from lab or lesson wins once.
  useEffect(() => {
    const handoff = takeCodeHandoff();
    let m: Mode = "qiskit";
    try {
      const saved = window.localStorage.getItem(MODE_KEY);
      if (isMode(saved)) m = saved;
    } catch {
      /* ignore */
    }
    let t: string;
    if (handoff && isMode(handoff.mode)) {
      m = handoff.mode;
      t = handoff.source;
      // Save the mode too: StrictMode runs this effect twice and the second pass finds no handoff left.
      saveText(m, t);
      saveMode(m);
    } else {
      t = loadText(m);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMode(m);
    setText(t);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!status || status !== "running") return;
    const start = Date.now();
    const timer = setInterval(() => setElapsedS(Math.floor((Date.now() - start) / 1000)), 500);
    return () => clearInterval(timer);
  }, [status]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      clearTutorContext(["code"]);
    },
    [],
  );

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), RESTORE_MS);
    return () => clearTimeout(t);
  }, [notice]);

  const clearRun = useCallback(() => {
    abortRef.current?.abort();
    setMarkers([]);
    setResult(null);
    setError(null);
    setErrorWhere(null);
    setStatus("idle");
    clearTutorContext(["code"]);
  }, []);

  const changeMode = useCallback(
    (next: Mode) => {
      // A notebook's text is not stored per mode, so leaving it keeps the text that was saved before it.
      if (!notebookRef.current) saveText(modeRef.current, textRef.current);
      saveMode(next);
      setMode(next);
      setText(loadText(next));
      setNotebook(null);
      setOpenError(null);
      setNotice(null);
      clearRun();
    },
    [clearRun],
  );

  const snapshot = useCallback(
    (): Snapshot => ({ mode: modeRef.current, text: textRef.current, notebook: notebookRef.current }),
    [],
  );

  /** Replaces the editor text. The old text stays available through Restore for 10 s. */
  const replaceEditor = useCallback(
    (next: { mode: Mode; text: string; notebook: Notebook | null }, message: string) => {
      const prev = snapshot();
      if (!prev.notebook) saveText(prev.mode, prev.text);
      if (!next.notebook) saveText(next.mode, next.text);
      saveMode(next.mode);
      setMode(next.mode);
      setText(next.text);
      setNotebook(next.notebook);
      setOpenError(null);
      clearRun();
      setNotice({ message, snapshot: prev });
    },
    [snapshot, clearRun],
  );

  const restore = useCallback(() => {
    if (!notice) return;
    const { mode: m, text: t, notebook: nb } = notice.snapshot;
    if (!nb) saveText(m, t);
    saveMode(m);
    setMode(m);
    setText(t);
    setNotebook(nb);
    setNotice(null);
    clearRun();
  }, [notice, clearRun]);

  const openNotebook = useCallback(
    (res: ParseResult) => {
      if (!res.ok) {
        setOpenError(res.error);
        return;
      }
      const nb = res.notebook;
      const m: Mode = nb.framework ?? (modeRef.current === "qasm" ? "qiskit" : modeRef.current);
      replaceEditor({ mode: m, text: joinCells(nb.cells), notebook: nb }, `Opened ${nb.name}. The editor text it replaced is kept for 10 seconds.`);
    },
    [replaceEditor],
  );

  const exitNotebook = useCallback(() => {
    setNotebook(null);
    setErrorWhere(null);
    saveText(modeRef.current, textRef.current);
  }, []);

  const insertGenerated = useCallback(
    (code: string, fw: Framework) => {
      setGenerateOpen(false);
      replaceEditor({ mode: fw, text: code, notebook: null }, "Generated code is in the editor. The text it replaced is kept for 10 seconds.");
    },
    [replaceEditor],
  );

  const onChange = useCallback((v: string) => {
    setText(v);
    if (!notebookRef.current) saveText(modeRef.current, v);
    setMarkers((ms) => {
      const kept = ms.filter((m) => lineText(v, m.line) === m.text);
      return kept.length === ms.length ? ms : kept;
    });
  }, []);

  const reset = useCallback(() => {
    setText(TEMPLATES[modeRef.current]);
    saveText(modeRef.current, TEMPLATES[modeRef.current]);
    setNotebook(null);
    setErrorWhere(null);
    setMarkers([]);
  }, []);

  const shotsN = Number(shots);
  const shotsOk = Number.isInteger(shotsN) && shotsN >= 1 && shotsN <= 8192;
  const needsDevice = mode === "qasm" && backend === "qbraid" && !compare;
  const canRun = status !== "running" && ready && (mode !== "qasm" || (shotsOk && (!needsDevice || deviceId !== "")));

  const run = useCallback(async () => {
    if (!canRun) return;
    const src = textRef.current;
    const m = modeRef.current;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStatus("running");
    setElapsedS(0);
    setError(null);
    setErrorWhere(null);
    setMarkers([]);
    let lastRun: CodeRunResult | null = null;
    const track = (line: number, message: string) =>
      setMarkers([{ line, message, severity: "error", text: lineText(src, line) }]);
    try {
      let res: Result;
      if (m === "qasm") {
        const source = { kind: "qasm" as const, qasm: src };
        const dev = backend === "qbraid" ? { deviceId } : {};
        if (compare) {
          // Only backends that are available, and qBraid only when a device is chosen (it costs credits).
          const usable = (id: BackendId) => id !== "qbraid" || deviceId !== "";
          const ids = (backends.data?.backends ?? []).filter((b) => b.available && usable(b.id)).map((b) => b.id);
          if (usable(backend) && !ids.includes(backend)) ids.unshift(backend);
          const sent = ids.slice(0, 4);
          const cmpDev = sent.includes("qbraid") ? { deviceId } : {};
          res = await api.run.compare(
            { source, backends: sent.length > 0 ? sent : ["aer"], shots: shotsN, ...cmpDev },
            ctrl.signal,
          );
        } else {
          res = await api.run.execute({ source, backend, shots: shotsN, ...dev }, ctrl.signal);
        }
      } else {
        const nb = notebookRef.current;
        const source = nb
          ? { kind: "notebook" as const, framework: m, cells: splitCells(src) }
          : { kind: "python" as const, framework: m, code: src };
        res = await api.run.execute({ source }, ctrl.signal);
        if ("stdout" in res) {
          lastRun = res;
          const err = res.error;
          let where: string | null = null;
          let line: number | null = null;
          if (err?.line) {
            if (res.kind === "notebook") {
              const loc = locateLine(src, res.cellOffsets, err.line);
              if (loc) {
                where = `cell ${loc.cell}, line ${loc.cellLine}`;
                line = loc.editorLine;
                track(loc.editorLine, `${err.type}: ${err.message} (${where})`);
              }
            } else {
              line = err.line;
              track(err.line, `${err.type}: ${err.message}`);
            }
          }
          if (ctrl.signal.aborted) return;
          setErrorWhere(where);
          if (!res.ok) emitKetEvent({ type: "code-run-failed", framework: m, errorType: err?.type ?? null, line });
        }
      }
      if (ctrl.signal.aborted) return;
      setResult(res);
      setRanSource(src);
      setStatus("success");
    } catch (e) {
      if (ctrl.signal.aborted) return;
      const err =
        e instanceof ApiError ? e : new ApiError({ kind: "network", code: "ERROR", message: e instanceof Error ? e.message : "Run failed" });
      setError(err);
      setResult(null);
      setStatus("error");
      if (err.line && !notebookRef.current) track(err.line, err.message);
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
    }
    publishTutorContext({ code: { framework: m, source: src, lastRun } });
  }, [canRun, backend, deviceId, compare, shotsN, backends.data]);

  const codeResult = result && "stdout" in result ? result : null;
  const debug = useMemo(
    () =>
      codeResult && !codeResult.ok && mode !== "qasm" ? (
        <DebugCard code={ranSource} framework={mode} run={codeResult} />
      ) : undefined,
    [codeResult, mode, ranSource],
  );

  const orientation = wide ? "horizontal" : "vertical";

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b border-line bg-card px-3 py-2">
        <Select aria-label="Mode" className="h-8! min-h-8! w-40 text-small!" value={mode} onChange={(e) => changeMode(e.target.value as Mode)}>
          {MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </Select>
        {mode === "qasm" ? (
          <>
            <BackendPicker
              mode="single"
              value={backend}
              onChange={setBackend}
              backends={backends.data}
              deviceId={deviceId}
              onDeviceChange={setDeviceId}
              className="w-48 flex-row [&_select]:h-8 [&_select]:min-h-8 [&_select]:text-small"
            />
            <Input
              aria-label="Shots"
              className="h-8! min-h-8! w-24 font-mono text-small! tabular-nums"
              inputMode="numeric"
              value={shots}
              onChange={(e) => setShots(e.target.value)}
              aria-invalid={!shotsOk}
            />
            <label className="flex min-h-8 items-center gap-2 text-small text-ink-2">
              <input type="checkbox" className="accent-accent" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
              Compare
            </label>
          </>
        ) : (
          <Badge>{RUNS_ON[mode]}</Badge>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" icon="code" onClick={() => setGenerateOpen(true)}>
            Generate
          </Button>
          <OpenNotebookButton onOpen={openNotebook} disabled={status === "running"} />
          <Button
            variant="secondary"
            size="sm"
            icon="share"
            disabled={mode === "qasm" || text.trim() === ""}
            title={mode === "qasm" ? "Sharing works for Qiskit, PennyLane and Cirq code" : undefined}
            onClick={() => setShareOpen(true)}
          >
            Share
          </Button>
          <Button variant="secondary" size="sm" icon="undo" onClick={reset}>
            Reset template
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="message"
            onClick={() => {
              publishTutorContext({ code: { framework: mode, source: text, lastRun: codeResult } });
              openTutor({ mode: "explain" });
            }}
          >
            Explain
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon="play"
            loading={status === "running"}
            disabled={!canRun}
            onClick={run}
            title="Run (Ctrl/Cmd+Enter)"
          >
            {compare && mode === "qasm" ? "Compare" : "Run"}
          </Button>
        </div>
      </div>
      <NotebookBar
        notebook={notebook}
        cellCount={notebook ? splitCells(text).length : undefined}
        openError={openError}
        onExit={exitNotebook}
        onDismissError={() => setOpenError(null)}
      />
      {notice && (
        <div role="status" className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-accent-soft px-3 py-1">
          <p className="text-small text-ink">{notice.message}</p>
          <Button variant="ghost" size="sm" icon="undo" onClick={restore}>
            Restore
          </Button>
          <Button variant="ghost" size="sm" icon="x" aria-label="Dismiss" onClick={() => setNotice(null)} />
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-hidden">
        <ResizableGroup key={orientation} id="code-main" orientation={orientation} className="h-full min-h-0 overflow-hidden">
          <ResizablePanel id="code-editor" defaultSize={60} minSize={25} className="min-h-0">
            <div className="h-full min-h-0" data-ket-avoid>
              <CodeEditor
                value={text}
                onChange={onChange}
                language={mode === "qasm" ? "plaintext" : "python"}
                onRun={run}
                markers={markers}
                ariaLabel={`${notebook ? "Notebook" : (MODES.find((m) => m.id === mode)?.label ?? "Code")} editor`}
              />
            </div>
          </ResizablePanel>
          <ResizeHandle label="Resize editor and output" />
          <ResizablePanel id="code-output" defaultSize={40} minSize={20} className="min-h-0">
            <RunOutput status={status} result={result} error={error} elapsedS={elapsedS} debug={debug} errorWhere={errorWhere} />
          </ResizablePanel>
        </ResizableGroup>
      </div>
      <Dialog
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        size="lg"
        title="Generate code"
        description="Describe a task or start from your circuit. Nothing changes in the editor until you insert the code."
      >
        <GenerateCode
          framework={mode === "qasm" ? "qiskit" : mode}
          circuit={circuit}
          useLabel="Insert into editor"
          onUse={insertGenerated}
        />
      </Dialog>
      {mode !== "qasm" && (
        <ShareDialog
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          payload={{ kind: "code", framework: mode, code: text }}
          defaultTitle={notebook?.name.replace(/\.ipynb$/i, "")}
        />
      )}
    </div>
  );
}
