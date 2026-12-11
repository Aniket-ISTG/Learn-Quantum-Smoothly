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
} from "@/lib/api/types";
import { clearTutorContext, openTutor, publishTutorContext } from "@/lib/ai/tutor-context";
import { takeCodeHandoff } from "@/lib/handoff";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, Input } from "@/components/ui/field";
import { ResizableGroup, ResizablePanel, ResizeHandle } from "@/components/ui/resizable";
import { BackendPicker, useBackends } from "@/components/lab/backend-picker";
import { CodeEditor, type CodeMarker } from "./code-editor";
import { RunOutput } from "./run-output";
import { DebugCard } from "./debug-card";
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
  const abortRef = useRef<AbortController | null>(null);
  const textRef = useRef(text);
  const modeRef = useRef(mode);
  useEffect(() => {
    textRef.current = text;
    modeRef.current = mode;
  }, [text, mode]);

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
      saveText(m, t);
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

  const changeMode = useCallback((next: Mode) => {
    abortRef.current?.abort();
    saveText(modeRef.current, textRef.current);
    try {
      window.localStorage.setItem(MODE_KEY, next);
    } catch {
      /* ignore */
    }
    setMode(next);
    setText(loadText(next));
    setMarkers([]);
    setResult(null);
    setError(null);
    setStatus("idle");
    clearTutorContext(["code"]);
  }, []);

  const onChange = useCallback((v: string) => {
    setText(v);
    saveText(modeRef.current, v);
    setMarkers((ms) => {
      const kept = ms.filter((m) => lineText(v, m.line) === m.text);
      return kept.length === ms.length ? ms : kept;
    });
  }, []);

  const reset = useCallback(() => {
    setText(TEMPLATES[modeRef.current]);
    saveText(modeRef.current, TEMPLATES[modeRef.current]);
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
          const ids = backends.data?.backends.filter((b) => b.available).map((b) => b.id).slice(0, 4) ?? [backend];
          res = await api.run.compare({ source, backends: ids.length > 0 ? ids : [backend], shots: shotsN, ...dev }, ctrl.signal);
        } else {
          res = await api.run.execute({ source, backend, shots: shotsN, ...dev }, ctrl.signal);
        }
      } else {
        res = await api.run.execute({ source: { kind: "python", framework: m, code: src } }, ctrl.signal);
        if (res.kind === "python" || res.kind === "notebook") {
          lastRun = res;
          if (res.error?.line) track(res.error.line, `${res.error.type}: ${res.error.message}`);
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
      if (err.line) track(err.line, err.message);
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
        <div className="ml-auto flex items-center gap-2">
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
      <div className="min-h-0 flex-1 overflow-hidden">
        <ResizableGroup key={orientation} id="code-main" orientation={orientation} className="h-full min-h-0 overflow-hidden">
          <ResizablePanel id="code-editor" defaultSize={60} minSize={25} className="min-h-0">
            <CodeEditor
              value={text}
              onChange={onChange}
              language={mode === "qasm" ? "plaintext" : "python"}
              onRun={run}
              markers={markers}
              ariaLabel={`${MODES.find((m) => m.id === mode)?.label ?? "Code"} editor`}
            />
          </ResizablePanel>
          <ResizeHandle label="Resize editor and output" />
          <ResizablePanel id="code-output" defaultSize={40} minSize={20} className="min-h-0">
            <RunOutput status={status} result={result} error={error} elapsedS={elapsedS} debug={debug} />
          </ResizablePanel>
        </ResizableGroup>
      </div>
    </div>
  );
}
