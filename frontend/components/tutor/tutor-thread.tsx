"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import type { ChatMessage, TutorContext } from "@/lib/api/types";
import { Markdown } from "@/components/ui/markdown";
import { ErrorState } from "@/components/ui/states";
import { cn } from "@/lib/ui/cn";

const HISTORY_KEY = "lqs.tutor.history";
const HISTORY_MAX = 30;

export const SUGGESTED_PROMPTS = [
  "What is superposition, in plain words?",
  "Why does entanglement matter for algorithms?",
  "How do I read a probability histogram?",
];

export const EXPLAIN_PROMPT =
  "Explain the circuit I currently have on screen step by step: what each gate does and what final state it prepares.";

function loadHistory(key: string): ChatMessage[] {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is ChatMessage =>
          !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string",
      )
      .slice(-HISTORY_MAX);
  } catch {
    return [];
  }
}

function saveHistory(key: string, messages: ChatMessage[]) {
  try {
    sessionStorage.setItem(key, JSON.stringify(messages.slice(-HISTORY_MAX)));
  } catch {
    // storage unavailable; history is best effort
  }
}

/** Light port of the old chat normaliser: model LaTeX delimiters to remark-math. */
/** In GFM table rows a "|" inside $...$ splits the cell; use \vert there instead. */
function protectTableMath(content: string): string {
  return content
    .split("\n")
    .map((line) =>
      line.trimStart().startsWith("|")
        ? line.replace(/\$([^$\n]+)\$/g, (_m, tex: string) => `$${tex.replace(/\|/g, "\\vert ")}$`)
        : line,
    )
    .join("\n");
}

function normalizeAiContent(content: string): string {
  return protectTableMath(content)
    .replace(/```(?:math|latex)\s*([\s\S]*?)```/gi, (_m, c: string) => `\n$$\n${c.trim()}\n$$\n`)
    .replace(/\\\[\s*([\s\S]*?)\s*\\\]/g, (_m, c: string) => `\n$$\n${c.trim()}\n$$\n`)
    .replace(/\\\(\s*([\s\S]*?)\s*\\\)/g, (_m, c: string) => ` $${c.trim()}$ `);
}

export interface TutorChat {
  messages: ChatMessage[];
  loading: boolean;
  error: string | null;
  send(text: string): void;
  stop(): void;
  retry(): void;
  clear(): void;
}

export function useTutorChat(
  getContext: () => TutorContext,
  opts: { storageKey?: string } = {},
): TutorChat {
  const storageKey = opts.storageKey ?? HISTORY_KEY;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastText = useRef<string>("");
  const messagesRef = useRef<ChatMessage[]>([]);
  const ctxRef = useRef(getContext);
  const hydrated = useRef(false);

  useEffect(() => {
    ctxRef.current = getContext;
  });

  useEffect(() => {
    const saved = loadHistory(storageKey);
    messagesRef.current = saved;
    hydrated.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved.length) setMessages(saved);
  }, [storageKey]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const commit = useCallback((next: ChatMessage[], persist: boolean) => {
    messagesRef.current = next;
    setMessages(next);
    if (persist && hydrated.current) saveHistory(storageKey, next);
  }, [storageKey]);

  const run = useCallback(
    async (text: string, history: ChatMessage[]) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      lastText.current = text;
      setError(null);
      setLoading(true);
      commit([...history, { role: "user", content: text }, { role: "assistant", content: "" }], false);
      try {
        await api.ai.chat({
          message: text,
          messages: history,
          context: ctxRef.current(),
          signal: ctrl.signal,
          onToken: (t) => {
            const cur = messagesRef.current;
            const last = cur[cur.length - 1];
            if (!last || last.role !== "assistant") return;
            commit([...cur.slice(0, -1), { ...last, content: last.content + t }], false);
          },
        });
      } catch (e) {
        const aborted = e instanceof Error && e.name === "AbortError";
        if (!aborted) setError(errorMessage(e));
        const cur = messagesRef.current;
        const last = cur[cur.length - 1];
        if (!aborted && last?.role === "assistant" && !last.content) {
          // drop the empty placeholder and the user turn so Retry can resend it
          commit(cur.slice(0, -2), true);
          setLoading(false);
          return;
        }
      }
      if (abortRef.current === ctrl) {
        setLoading(false);
        const cur = messagesRef.current;
        const last = cur[cur.length - 1];
        commit(last?.role === "assistant" && !last.content ? cur.slice(0, -1) : cur, true);
      }
    },
    [commit],
  );

  const send = useCallback(
    (text: string) => {
      const t = text.trim();
      if (!t) return;
      void run(t, messagesRef.current);
    },
    [run],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const retry = useCallback(() => {
    if (lastText.current) void run(lastText.current, messagesRef.current);
  }, [run]);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setError(null);
    commit([], true);
  }, [commit]);

  return { messages, loading, error, send, stop, retry, clear };
}

export function TutorThread({
  chat,
  hasCircuit,
  prompts: customPrompts,
  intro = "Ask about gates, circuits or algorithms",
  assistantName,
}: {
  chat: TutorChat;
  hasCircuit: boolean;
  prompts?: string[];
  intro?: string;
  /** Names the assistant in the log label and the waiting line; unset keeps the old "Tutor" wording. */
  assistantName?: string;
}) {
  const { messages, loading, error } = chat;
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, error]);

  if (messages.length === 0 && !error) {
    const base = customPrompts ?? SUGGESTED_PROMPTS;
    const prompts = hasCircuit && !customPrompts ? ["What does my circuit do?", ...base] : base;
    return (
      <div className="flex flex-col gap-3 p-4">
        <p className="text-small text-ink-2">{intro}</p>
        <div className="flex flex-col gap-2">
          {prompts.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => chat.send(p)}
              className="min-h-8 rounded-lg border border-line px-3 py-1.5 text-left text-small text-ink transition-colors duration-150 hover:border-line-strong hover:bg-raised"
            >
              {p}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 p-4" role="log" aria-live="polite" aria-label={`${assistantName ?? "Tutor"} conversation`}>
      {messages.map((m, i) => {
        const streaming = loading && i === messages.length - 1 && m.role === "assistant";
        return (
          <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div
              className={cn(
                "max-w-[92%] break-words",
                m.role === "user" ? "rounded-lg bg-raised px-3 py-2 text-small text-ink" : "py-1",
              )}
            >
              {m.role === "assistant" ? (
                m.content ? (
                  <Markdown className="text-small">{normalizeAiContent(m.content)}</Markdown>
                ) : streaming ? (
                  <span className="text-small text-ink-2">{assistantName ? `${assistantName} is thinking` : "Thinking"}</span>
                ) : null
              ) : (
                <p className="whitespace-pre-wrap text-small">{m.content}</p>
              )}
            </div>
          </div>
        );
      })}
      {error && <ErrorState message={error} onRetry={chat.retry} />}
      <div ref={endRef} />
    </div>
  );
}
