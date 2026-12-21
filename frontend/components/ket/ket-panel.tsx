"use client";

import { useRouter, usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Framework, TutorContext } from "@/lib/api/types";
import { useTutorContext } from "@/lib/ai/tutor-context";
import { useSession } from "@/lib/auth/use-session";
import { getLiveCircuitJson, useLiveCircuit } from "@/lib/circuit-tracker";
import { setCodeHandoff } from "@/lib/handoff";
import { useKet } from "@/lib/ket/hooks";
import { closeKet, type KetMode, type KetRequest } from "@/lib/ket/store";
import type { Nudge } from "@/lib/ket/nudges";
import { Button, IconButton } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Tabs } from "@/components/ui/tabs";
import { KetFigure } from "@/components/ket/ket-figure";
import { KetToday } from "@/components/ket/ket-today";
import { KetTools, useKetResults, type ResultMode, type ToolId } from "@/components/ket/ket-tools";
import { EXPLAIN_PROMPT, TutorThread, useTutorChat } from "@/components/tutor/tutor-thread";
import { cn } from "@/lib/ui/cn";

type Tab = "today" | "chat" | "tools";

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

function isResultMode(m: ToolId): m is ResultMode {
  return m === "debug" || m === "optimize" || m === "recommend";
}

/** Where `openKet({ mode })` lands. */
function viewFor(mode: KetMode): { tab: Tab; tool: ToolId | null } {
  switch (mode) {
    case "today":
      return { tab: "today", tool: null };
    case "chat":
    case "explain":
      return { tab: "chat", tool: null };
    default:
      return { tab: "tools", tool: mode };
  }
}

/**
 * Ket's panel. Mount it once in the app shell; it renders nothing while closed.
 * `noticed` is the shell's list of nudges that found no free corner ("Ket noticed").
 */
export function KetPanel({ noticed = [] }: { noticed?: Nudge[] }) {
  const session = useSession();
  // A different signed-in user starts from empty chat and results (finding f05-A4).
  return <KetPanelBody key={session.user?.id ?? "anon"} noticed={noticed} />;
}

function KetPanelBody({ noticed }: { noticed: Nudge[] }) {
  const ket = useKet();
  const { open } = ket;
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const page = useTutorContext();
  const live = useLiveCircuit();
  const session = useSession();

  const signedOut = session.status === "signed-out" || session.status === "unconfigured";
  const signedIn = session.status === "signed-in";
  const kind = pageKind(pathname);
  const noTopBar = kind === "landing" || NO_TOP_BAR.test(pathname);

  const [tabChoice, setTabChoice] = useState<Tab | null>(null);
  const [tool, setTool] = useState<ToolId | null>(null);
  const [seenNonce, setSeenNonce] = useState<number | null>(ket.request?.nonce ?? null);
  const [input, setInput] = useState("");

  const request: KetRequest | null = ket.request?.target === "panel" ? ket.request : null;
  if (request && request.nonce !== seenNonce) {
    // Adjusting state while rendering is the supported way to follow a changed external value.
    setSeenNonce(request.nonce);
    const v = viewFor(request.mode);
    setTabChoice(v.tab);
    setTool(v.tool);
  }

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
  const results = useKetResults(buildContext, signedOut);

  const latest = useRef({ chat, results });
  useEffect(() => {
    latest.current = { chat, results };
  });

  // Each request runs once. The nonce, not the tab, decides (finding f05-A3).
  const handledNonce = useRef<number | null>(ket.request?.nonce ?? null);
  useEffect(() => {
    if (!open || !request || handledNonce.current === request.nonce) return;
    handledNonce.current = request.nonce;
    const { chat: c, results: r } = latest.current;
    const { mode, prompt } = request;
    if (mode === "chat") {
      if (prompt) c.send(prompt);
    } else if (mode === "explain") {
      c.send(prompt ?? EXPLAIN_PROMPT);
    } else if (mode === "debug" || mode === "optimize" || mode === "recommend") {
      r.run(mode, prompt);
    }
  }, [open, request]);

  // Focus: remember the opener, move into the panel, restore on close.
  const panelRef = useRef<HTMLElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      const active = document.activeElement;
      openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
      (inputRef.current ?? panelRef.current)?.focus();
    } else if (!open && wasOpen.current) {
      openerRef.current?.focus();
      openerRef.current = null;
    }
    wasOpen.current = open;
  }, [open]);

  if (!open) return null;

  const canToday = !signedOut;
  const picked: Tab = tabChoice ?? (signedIn ? "today" : "chat");
  const tab: Tab = picked === "today" && !canToday ? "chat" : picked;
  const tabs: { id: Tab; label: string }[] = [
    ...(canToday ? [{ id: "today" as const, label: "Today" }] : []),
    { id: "chat", label: "Chat" },
    { id: "tools", label: "Tools" },
  ];

  const busy = chat.loading || Object.values(results.results).some((r) => r.status === "loading");
  const mood = busy ? "thinking" : ket.mood;
  const summaryInfo = live.summaryInfo;
  const lastRun = page.code?.lastRun;

  function explain() {
    setTabChoice("chat");
    setTool(null);
    chat.send(EXPLAIN_PROMPT);
  }

  function selectTool(id: ToolId | null) {
    setTool(id);
    if (id && isResultMode(id) && results.results[id].status === "idle") results.run(id);
  }

  function handOffCode(code: string, framework: Framework) {
    setCodeHandoff({ mode: framework, source: code });
    closeKet();
    router.push("/code");
  }

  function send() {
    const text = input.trim();
    if (!text) return;
    setInput("");
    chat.send(text);
  }

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label="Ket"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.nativeEvent.isComposing) {
          e.stopPropagation();
          closeKet();
        }
      }}
      className={cn(
        "enter fixed bottom-0 right-0 z-40 flex w-full flex-col border-l border-line bg-card focus:outline-none sm:w-[420px]",
        noTopBar ? "top-0" : "top-12",
      )}
    >
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
        <div className="flex items-center gap-2">
          <KetFigure mood={mood} size={28} />
          <h2 className="text-body font-medium text-ink">Ket</h2>
        </div>
        <div className="flex items-center gap-1">
          {tab === "chat" && chat.messages.length > 0 && (
            <Button variant="ghost" size="sm" onClick={chat.clear}>
              Clear
            </Button>
          )}
          <IconButton icon="x" label="Close Ket" size="sm" onClick={closeKet} />
        </div>
      </header>

      <div className="shrink-0 px-4">
        <Tabs
          ariaLabel="Ket sections"
          idPrefix="ket"
          value={tab}
          tabs={tabs}
          onChange={(id) => setTabChoice(id as Tab)}
        />
      </div>

      {(live.hasCircuit || page.lesson || page.code) && (
        <div className="flex shrink-0 flex-col gap-1 border-b border-line px-4 py-2 font-mono text-meta tabular-nums text-ink-3">
          {live.hasCircuit && summaryInfo && (
            <p className="flex items-center gap-2">
              <Icon name="circuit" />
              {`Circuit attached · ${summaryInfo.numWires} qubits · ${summaryInfo.totalGates} gates`}
            </p>
          )}
          {page.lesson && <p>{`Lesson · ${page.lesson.title}`}</p>}
          {page.code && (
            <p>{`Code · ${page.code.framework}${lastRun ? (lastRun.ok ? " · last run ok" : " · last run failed") : ""}`}</p>
          )}
        </div>
      )}

      <div
        role="tabpanel"
        id={`ket-panel-${tab}`}
        aria-labelledby={`ket-tab-${tab}`}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {tab === "today" && <KetToday noticed={noticed} />}
        {tab === "chat" && (
          <TutorThread
            chat={chat}
            hasCircuit={live.hasCircuit}
            assistantName="Ket"
            intro="Ask me about gates, circuits or algorithms"
          />
        )}
        {tab === "tools" && (
          <KetTools
            tool={tool}
            onTool={selectTool}
            results={results}
            signedOut={signedOut}
            pathname={pathname}
            onExplain={explain}
            onUseCode={handOffCode}
          />
        )}
      </div>

      {tab === "chat" && (
        <form
          className="flex shrink-0 flex-col gap-2 border-t border-line p-4"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label htmlFor="ket-input" className="sr-only">
            Message Ket
          </label>
          <textarea
            id="ket-input"
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            rows={2}
            placeholder="Ask Ket a question"
            className="w-full resize-none rounded-md border border-line bg-raised p-2 text-small text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
          />
          <div className="flex items-center justify-end gap-2">
            {chat.loading ? (
              <Button variant="secondary" size="sm" icon="stop" onClick={chat.stop}>
                Stop
              </Button>
            ) : (
              <Button type="submit" variant="primary" size="sm" icon="send" disabled={!input.trim()}>
                Send
              </Button>
            )}
          </div>
        </form>
      )}
    </aside>
  );
}
