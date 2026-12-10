"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import type { Framework, TutorContext } from "@/lib/api/types";
import { closeTutor, useTutorContext, useTutorDock, type TutorMode } from "@/lib/ai/tutor-context";
import { useSession } from "@/lib/auth/use-session";
import { getLiveCircuitJson, useLiveCircuit } from "@/lib/circuit-tracker";
import { Button, IconButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { cn } from "@/lib/ui/cn";
import { EXPLAIN_PROMPT, TutorThread, useTutorChat } from "./tutor-thread";
import { TutorResults, type TutorResult } from "./tutor-results";

const MODES: { id: TutorMode; label: string }[] = [
  { id: "chat", label: "Chat" },
  { id: "explain", label: "Explain" },
  { id: "debug", label: "Debug" },
  { id: "optimize", label: "Optimize" },
  { id: "recommend", label: "Recommend" },
];

type ResultMode = "debug" | "optimize" | "recommend";

type ResultState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; result: TutorResult };

type PageKind = "lab" | "code" | "lesson" | "challenge" | "dashboard" | "instructor" | "landing" | "other";

function pageKind(pathname: string): PageKind {
  if (pathname === "/") return "landing";
  const first = pathname.split("/")[1];
  switch (first) {
    case "lab":
    case "code":
    case "lesson":
    case "challenge":
    case "dashboard":
    case "instructor":
      return first;
    case "learn":
      return "lesson";
    case "challenges":
      return "challenge";
    default:
      return "other";
  }
}

const NO_TOP_BAR = /^\/(login|signup|auth)(\/|$)/;

export function TutorDock() {
  const { open, request } = useTutorDock();
  const pathname = usePathname() ?? "/";
  const page = useTutorContext();
  const live = useLiveCircuit();
  const session = useSession();
  const [mode, setMode] = useState<TutorMode>("chat");
  const [input, setInput] = useState("");
  const [results, setResults] = useState<Record<ResultMode, ResultState>>({
    debug: { status: "idle" },
    optimize: { status: "idle" },
    recommend: { status: "idle" },
  });
  const panelRef = useRef<HTMLElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const handledNonce = useRef<number | null>(null);
  const wasOpen = useRef(false);
  const abortRef = useRef<Partial<Record<ResultMode, AbortController>>>({});

  const kind = pageKind(pathname);
  const noTopBar = kind === "landing" || NO_TOP_BAR.test(pathname);
  const signedOut = session.status === "signed-out" || session.status === "unconfigured";

  const buildContext = useCallback((): TutorContext => {
    const raw = live.circuitJson ?? getLiveCircuitJson();
    const ctx: TutorContext = { page: { pathname, kind } };
    if (raw) {
      ctx.circuit = live.circuit ?? raw;
      ctx.circuitJson = raw;
      if (live.summary) ctx.circuitSummary = live.summary;
    }
    if (page.lesson) ctx.lesson = page.lesson;
    if (page.code) ctx.code = page.code;
    if (page.challengeId) ctx.challengeId = page.challengeId;
    return ctx;
  }, [live.circuitJson, live.circuit, live.summary, pathname, kind, page.lesson, page.code, page.challengeId]);

  const chat = useTutorChat(buildContext);
  const latest = useRef({ buildContext, chat, signedOut, live, page });
  useEffect(() => {
    latest.current = { buildContext, chat, signedOut, live, page };
  });

  const runResult = useCallback(async (m: ResultMode, note?: string) => {
    const { buildContext: build, signedOut: out, live: lv, page: pg } = latest.current;
    abortRef.current[m]?.abort();
    if ((m === "debug" || m === "recommend") && out) return;
    const ctrl = new AbortController();
    abortRef.current[m] = ctrl;
    const ctx = build();
    const circuitBody = { circuit: ctx.circuit ?? ctx.circuitJson ?? null, context: ctx, ...(note ? { note } : {}) };
    const set = (s: ResultState) => {
      if (abortRef.current[m] === ctrl) setResults((r) => ({ ...r, [m]: s }));
    };
    const needsCircuit = m === "optimize" || (m === "debug" && !(pg.code?.lastRun && !pg.code.lastRun.ok));
    if (needsCircuit && !lv.hasCircuit) {
      set({ status: "error", message: "Add at least one gate to a circuit on this page first." });
      return;
    }
    set({ status: "loading" });
    try {
      let result: TutorResult;
      if (m === "optimize") {
        result = { kind: "optimize", data: await api.ai.optimizeCircuit(circuitBody) };
      } else if (m === "recommend") {
        result = {
          kind: "recommend",
          data: await api.ai.recommendations({ currentPath: ctx.page.pathname, ...(note ? { note } : {}) }),
        };
      } else {
        const code = pg.code;
        const run = code?.lastRun;
        if (code && run && !run.ok && code.framework !== "qasm") {
          result = {
            kind: "debug",
            data: await api.ai.debug({
              code: code.source,
              framework: code.framework as Framework,
              run: {
                stderr: run.stderr,
                stdout: run.stdout,
                exitCode: run.exitCode,
                timedOut: run.timedOut,
                error: run.error,
              },
              ...(note ? { note } : {}),
            }),
          };
        } else {
          result = { kind: "analyze", data: await api.ai.analyzeCircuit(circuitBody) };
        }
      }
      set({ status: "success", result });
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      set({ status: "error", message: errorMessage(e) });
    }
  }, []);

  const runMode = useCallback(
    (m: TutorMode, prompt?: string) => {
      const { chat: c } = latest.current;
      if (m === "chat") {
        if (prompt) c.send(prompt);
      } else if (m === "explain") {
        c.send(prompt ?? EXPLAIN_PROMPT);
      } else {
        void runResult(m, prompt);
      }
    },
    [runResult],
  );

  // Each new request (new nonce) switches mode and runs it once.
  useEffect(() => {
    if (!open || !request || handledNonce.current === request.nonce) return;
    handledNonce.current = request.nonce;
    setMode(request.mode);
    runMode(request.mode, request.prompt);
  }, [open, request, runMode]);

  // Focus management: remember the opener, restore on close.
  useEffect(() => {
    if (open && !wasOpen.current) {
      const active = document.activeElement;
      openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
      inputRef.current?.focus();
    } else if (!open && wasOpen.current) {
      openerRef.current?.focus();
      openerRef.current = null;
    }
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    const ctrls = abortRef.current;
    return () => Object.values(ctrls).forEach((c) => c.abort());
  }, []);

  if (!open) return null;

  const isResultMode = mode === "debug" || mode === "optimize" || mode === "recommend";
  const resultState: ResultState = isResultMode ? results[mode] : { status: "idle" };
  const needsSignIn = (mode === "debug" || mode === "recommend") && signedOut;
  const summaryInfo = live.summaryInfo;
  const lastRun = page.code?.lastRun;
  const debugFramework = page.code && page.code.framework !== "qasm" ? page.code.framework : undefined;

  function onSubmit() {
    const text = input.trim();
    if (!text) return;
    setInput("");
    if (mode === "chat" || mode === "explain") {
      setMode("chat");
      chat.send(text);
    } else {
      void runResult(mode as ResultMode, text);
    }
  }

  return (
    <aside
      ref={panelRef}
      aria-label="AI tutor"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.nativeEvent.isComposing) {
          e.stopPropagation();
          closeTutor();
        }
      }}
      className={cn(
        "enter fixed bottom-0 right-0 z-40 flex w-full flex-col border-l border-line bg-bg-raised sm:w-[420px]",
        noTopBar ? "top-0" : "top-12",
      )}
    >
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
        <h2 className="text-label">AI tutor</h2>
        <div className="flex items-center gap-1">
          {chat.messages.length > 0 && (
            <Button variant="ghost" size="sm" onClick={chat.clear}>
              Clear
            </Button>
          )}
          <IconButton icon="x" label="Close tutor" size="sm" onClick={closeTutor} />
        </div>
      </header>

      <div role="group" aria-label="Tutor mode" className="flex shrink-0 flex-wrap gap-1.5 border-b border-line px-3 py-2">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={mode === m.id}
            onClick={() => {
              setMode(m.id);
              if (m.id === "explain" && !chat.loading) chat.send(EXPLAIN_PROMPT);
              else if (m.id === "debug" || m.id === "optimize" || m.id === "recommend") {
                if (results[m.id].status === "idle") void runResult(m.id);
              }
            }}
            className={cn(
              "h-8 rounded-sm border px-3 text-small",
              mode === m.id
                ? "border-accent text-fg"
                : "border-line text-fg-muted hover:border-line-strong hover:text-fg",
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      {(live.hasCircuit || page.lesson || page.code) && (
        <div className="flex shrink-0 flex-wrap gap-1.5 border-b border-line px-3 py-2">
          {live.hasCircuit && summaryInfo && (
            <Badge tone="success">{`Circuit attached · ${summaryInfo.numWires} qubits · ${summaryInfo.totalGates} gates`}</Badge>
          )}
          {page.lesson && <Badge tone="accent">{`Lesson · ${page.lesson.title}`}</Badge>}
          {page.code && (
            <Badge tone="violet">
              {`Code · ${page.code.framework}${lastRun ? (lastRun.ok ? " · last run ok" : " · last run failed") : ""}`}
            </Badge>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {isResultMode ? (
          <div className="p-4">
            {needsSignIn ? (
              <div className="flex flex-col items-start gap-2 rounded-md border border-line p-4">
                <p className="text-small text-fg">Sign in to use this</p>
                <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="text-small text-accent underline underline-offset-2">
                  Go to sign in
                </Link>
              </div>
            ) : resultState.status === "loading" ? (
              <LoadingBlock label="Working on it" lines={4} />
            ) : resultState.status === "error" ? (
              <ErrorState message={resultState.message} onRetry={() => void runResult(mode as ResultMode)} />
            ) : resultState.status === "success" ? (
              <div className="flex flex-col gap-3">
                <TutorResults result={resultState.result} framework={debugFramework} />
                <div>
                  <Button variant="ghost" size="sm" icon="refresh" onClick={() => void runResult(mode as ResultMode)}>
                    Run again
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="secondary" size="md" onClick={() => void runResult(mode as ResultMode)}>
                {`Run ${mode}`}
              </Button>
            )}
          </div>
        ) : (
          <TutorThread chat={chat} hasCircuit={live.hasCircuit} />
        )}
      </div>

      <form
        className="flex shrink-0 flex-col gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <label htmlFor="tutor-input" className="sr-only">
          Message the tutor
        </label>
        <textarea
          id="tutor-input"
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSubmit();
            }
          }}
          rows={2}
          placeholder={isResultMode ? "Add a note (optional), Enter to run" : "Ask a question"}
          className="w-full resize-none rounded-md border border-line bg-bg p-2 text-small text-fg placeholder:text-fg-faint focus:border-accent focus:outline-none"
        />
        <div className="flex items-center justify-end gap-2">
          {chat.loading && !isResultMode ? (
            <Button variant="secondary" size="sm" icon="stop" onClick={chat.stop}>
              Stop
            </Button>
          ) : (
            <Button type="submit" variant="primary" size="sm" icon="send" disabled={!input.trim() || chat.loading}>
              Send
            </Button>
          )}
        </div>
      </form>
    </aside>
  );
}
