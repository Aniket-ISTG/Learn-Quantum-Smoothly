import {
  API_BASE,
  ApiError,
  NETWORK_ERROR,
  TIMEOUT_ERROR,
  authHeaders,
  httpError,
  request,
  withTimeout,
} from "./client";
import type {
  AnalyzeResponse,
  BackendsResponse,
  ChallengeDetail,
  ChallengeSubmission,
  ChallengeSummary,
  ChatMessage,
  ClassAnalytics,
  ClassSummary,
  CompareRequest,
  CompareResponse,
  DebugRequest,
  DebugResponse,
  ExportRequest,
  ExportResponse,
  ImportRequest,
  ImportResponse,
  LearnerAnalytics,
  LessonProgress,
  LessonProgressUpdate,
  Me,
  OptimizeResponse,
  Quiz,
  QuizAnswers,
  QuizAttemptResult,
  QuizSummary,
  Recommendations,
  RecommendationsRequest,
  RunRequest,
  RunResult,
  SubmissionResult,
  TutorContext,
} from "./types";

const AI_TIMEOUT_MS = 60000;
const RUN_TIMEOUT_MS = 190000;
const COMPARE_TIMEOUT_MS = 400000;

const enc = encodeURIComponent;

/**
 * Parse SSE text. Complete lines yield tokens (`data: {choices:[{delta:{content}}]}`);
 * the trailing partial line is returned as `rest`. `[DONE]` and comments are skipped.
 */
export function parseSseLines(buffer: string): { tokens: string[]; rest: string } {
  const lines = buffer.split(/\r?\n/);
  const rest = lines.pop() ?? "";
  const tokens: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith(":")) continue;
    if (!t.startsWith("data:")) {
      tokens.push(t);
      continue;
    }
    const payload = t.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      const parsed = JSON.parse(payload) as {
        choices?: Array<{ delta?: { content?: string } }>;
      };
      const content = parsed.choices?.[0]?.delta?.content;
      if (content) tokens.push(content);
    } catch {
      tokens.push(payload);
    }
  }
  return { tokens, rest };
}

async function chat(opts: {
  message: string;
  messages: ChatMessage[];
  context: TutorContext;
  signal?: AbortSignal;
  onToken(t: string): void;
}): Promise<string> {
  const headers = await authHeaders(false);
  headers["Content-Type"] = "application/json";
  const t = withTimeout(AI_TIMEOUT_MS, opts.signal);
  const isAbort = (e: unknown) =>
    e instanceof Error && e.name === "AbortError";
  try {
    let res: Response;
    try {
      res = await fetch(API_BASE + "/api/ai/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          message: opts.message,
          messages: opts.messages,
          context: opts.context,
        }),
        signal: t.signal,
      });
    } catch (e) {
      if (t.timedOut()) throw TIMEOUT_ERROR();
      if (isAbort(e)) throw e;
      throw NETWORK_ERROR();
    }
    if (!res.ok) {
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        body = undefined;
      }
      throw httpError(res.status, body);
    }
    if (!res.body) {
      throw new ApiError({
        kind: "invalid",
        message: "The server returned an unexpected response.",
        status: res.status,
        code: "INVALID_RESPONSE",
      });
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let full = "";
    const emit = (tokens: string[]) => {
      for (const tok of tokens) {
        full += tok;
        opts.onToken(tok);
      }
    };
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (value) {
          buffer += decoder.decode(value, { stream: true });
          const parsed = parseSseLines(buffer);
          buffer = parsed.rest;
          emit(parsed.tokens);
        }
        if (done) break;
      }
    } catch (e) {
      if (t.timedOut()) throw TIMEOUT_ERROR();
      if (isAbort(e)) throw e;
      throw NETWORK_ERROR();
    }
    buffer += decoder.decode();
    if (buffer.trim()) emit(parseSseLines(buffer + "\n").tokens);
    return full;
  } finally {
    t.done();
  }
}

export const api = {
  run: {
    execute: (req: RunRequest, signal?: AbortSignal) =>
      request<RunResult>("/api/run", {
        method: "POST",
        body: req,
        auth: true,
        timeoutMs: RUN_TIMEOUT_MS,
        signal,
      }),
    compare: (req: CompareRequest, signal?: AbortSignal) =>
      request<CompareResponse>("/api/run/compare", {
        method: "POST",
        body: req,
        auth: true,
        timeoutMs: COMPARE_TIMEOUT_MS,
        signal,
      }),
    backends: () => request<BackendsResponse>("/api/run/backends"),
  },
  circuit: {
    export: (body: ExportRequest) =>
      request<ExportResponse>("/api/circuit/export", { method: "POST", body }),
    import: (body: ImportRequest) =>
      request<ImportResponse>("/api/circuit/import", { method: "POST", body }),
  },
  quizzes: {
    list: () => request<{ quizzes: QuizSummary[] }>("/api/quizzes"),
    get: (id: string) => request<{ quiz: Quiz }>(`/api/quizzes/${enc(id)}`),
    attempt: (id: string, answers: QuizAnswers) =>
      request<QuizAttemptResult>(`/api/quizzes/${enc(id)}/attempts`, {
        method: "POST",
        body: { answers },
        auth: true,
      }),
  },
  challenges: {
    list: () => request<{ challenges: ChallengeSummary[] }>("/api/challenges"),
    get: (id: string) =>
      request<{ challenge: ChallengeDetail }>(`/api/challenges/${enc(id)}`),
    submit: (id: string, body: ChallengeSubmission) =>
      request<SubmissionResult>(`/api/challenges/${enc(id)}/submissions`, {
        method: "POST",
        body,
        auth: true,
        timeoutMs: RUN_TIMEOUT_MS,
      }),
  },
  me: () => request<Me>("/api/me", { auth: true }),
  progress: {
    list: () =>
      request<{ lessons: LessonProgress[] }>("/api/progress", { auth: true }),
    lesson: (body: LessonProgressUpdate) =>
      request<{ lesson: LessonProgress }>("/api/progress/lesson", {
        method: "POST",
        body,
        auth: true,
      }),
  },
  analytics: {
    me: () => request<LearnerAnalytics>("/api/analytics/me", { auth: true }),
  },
  classes: {
    list: () =>
      request<{ classes: ClassSummary[] }>("/api/classes", { auth: true }),
    create: (name: string) =>
      request<{ class: ClassSummary }>("/api/classes", {
        method: "POST",
        body: { name },
        auth: true,
      }),
    join: (joinCode: string) =>
      request<{ class: ClassSummary }>("/api/classes/join", {
        method: "POST",
        body: { joinCode },
        auth: true,
      }),
    analytics: (id: string) =>
      request<ClassAnalytics>(`/api/classes/${enc(id)}/analytics`, { auth: true }),
    removeMember: (classId: string, userId: string) =>
      request<{ removed: boolean }>(
        `/api/classes/${enc(classId)}/members/${enc(userId)}`,
        { method: "DELETE", auth: true },
      ),
  },
  ai: {
    chat,
    analyzeCircuit: (body: unknown) =>
      request<AnalyzeResponse>("/api/ai/analyze-circuit", {
        method: "POST",
        body,
        timeoutMs: AI_TIMEOUT_MS,
      }),
    optimizeCircuit: (body: unknown) =>
      request<OptimizeResponse>("/api/ai/optimize-circuit", {
        method: "POST",
        body,
        timeoutMs: AI_TIMEOUT_MS,
      }),
    recommendations: (body: RecommendationsRequest) =>
      request<Recommendations>("/api/ai/recommendations", {
        method: "POST",
        body,
        auth: true,
        timeoutMs: AI_TIMEOUT_MS,
      }),
    debug: (body: DebugRequest) =>
      request<DebugResponse>("/api/ai/debug", {
        method: "POST",
        body,
        auth: true,
        timeoutMs: AI_TIMEOUT_MS,
      }),
  },
};
