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
  ChallengeDetailV4,
  ChallengeSubmission,
  ChallengeSubmissionV4,
  ChallengeSummary,
  ChallengeSummaryV4,
  ChatMessage,
  ClassAnalytics,
  ClassPost,
  ClassPostCreate,
  ClassSummary,
  Comment,
  CompanionState,
  CompareRequest,
  CompareResponse,
  ConceptsResponse,
  DebugRequest,
  DebugResponse,
  ExportRequest,
  ExportResponse,
  GenerateCodeRequest,
  GenerateCodeResponse,
  ImportRequest,
  ImportResponse,
  LearnerAnalytics,
  LessonProgress,
  LessonProgressUpdate,
  Me,
  OptimizeResponse,
  PracticeAnswerResult,
  PracticeCreate,
  PracticeSet,
  PracticeSetSummary,
  PracticeResult,
  QuestionKey,
  Quiz,
  QuizAnswers,
  QuizAttemptResult,
  QuizSummary,
  Recommendations,
  RecommendationsRequest,
  ReviewsResponse,
  RoomDetail,
  RoomSummary,
  RunRequest,
  RunResult,
  Settings,
  SettingsPatch,
  ShareCreate,
  ShareSummary,
  SharedSnapshot,
  SkillMapResponse,
  StudyPlan,
  SubmissionResult,
  SubmissionResultV4,
  TutorContext,
} from "./types";

const AI_TIMEOUT_MS = 60000;
const RUN_TIMEOUT_MS = 190000;
const COMPARE_TIMEOUT_MS = 400000;
const CODEGEN_TIMEOUT_MS = 300000;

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
  challengesV4: {
    list: () => request<{ challenges: ChallengeSummaryV4[] }>("/api/challenges"),
    get: (id: string) =>
      request<{ challenge: ChallengeDetailV4 }>(`/api/challenges/${enc(id)}`),
    submit: (id: string, body: ChallengeSubmissionV4) =>
      request<SubmissionResultV4>(`/api/challenges/${enc(id)}/submissions`, {
        method: "POST",
        body,
        auth: true,
        timeoutMs: RUN_TIMEOUT_MS,
      }),
  },
  concepts: {
    list: () => request<ConceptsResponse>("/api/concepts"),
  },
  skillMap: () => request<SkillMapResponse>("/api/skill-map", { auth: true }),
  reviews: {
    list: () => request<ReviewsResponse>("/api/reviews", { auth: true }),
  },
  practice: {
    create: (body: PracticeCreate) =>
      request<{ set: PracticeSet | null }>("/api/practice", {
        method: "POST",
        body,
        auth: true,
      }),
    list: () =>
      request<{ sets: PracticeSetSummary[] }>("/api/practice", { auth: true }),
    get: (id: string) =>
      request<{ set: PracticeSet; results: PracticeResult[] | null }>(
        `/api/practice/${enc(id)}`,
        { auth: true },
      ),
    answer: (id: string, answers: Record<QuestionKey, string | string[] | number>) =>
      request<PracticeAnswerResult>(`/api/practice/${enc(id)}/answers`, {
        method: "POST",
        body: { answers },
        auth: true,
      }),
  },
  settings: {
    get: () => request<{ settings: Settings }>("/api/me/settings", { auth: true }),
    update: (patch: SettingsPatch) =>
      request<{ settings: Settings }>("/api/me/settings", {
        method: "PUT",
        body: patch,
        auth: true,
      }),
  },
  companion: {
    state: () => request<CompanionState>("/api/companion/state", { auth: true }),
  },
  studyPlan: {
    generate: (body: { goal?: string; minutesPerDay?: number }) =>
      request<{ plan: StudyPlan }>("/api/ai/study-plan", {
        method: "POST",
        body,
        auth: true,
        timeoutMs: AI_TIMEOUT_MS,
      }),
    latest: () => request<{ plan: StudyPlan | null }>("/api/study-plan", { auth: true }),
  },
  shares: {
    create: (body: ShareCreate) =>
      request<{ share: ShareSummary }>("/api/shares", {
        method: "POST",
        body,
        auth: true,
      }),
    list: () => request<{ shares: ShareSummary[] }>("/api/shares", { auth: true }),
    get: (token: string) =>
      request<{ share: SharedSnapshot }>(`/api/shares/${enc(token)}`, {
        auth: "optional",
      }),
    revoke: (token: string) =>
      request<{ revoked: boolean }>(`/api/shares/${enc(token)}`, {
        method: "DELETE",
        auth: true,
      }),
    comments: (token: string) =>
      request<{ comments: Comment[] }>(`/api/shares/${enc(token)}/comments`, {
        auth: true,
      }),
    addComment: (
      token: string,
      body: { body: string; anchor?: { col: number; wire: number } | null },
    ) =>
      request<{ comment: Comment }>(`/api/shares/${enc(token)}/comments`, {
        method: "POST",
        body,
        auth: true,
      }),
  },
  comments: {
    remove: (id: string) =>
      request<{ deleted: boolean }>(`/api/comments/${enc(id)}`, {
        method: "DELETE",
        auth: true,
      }),
  },
  rooms: {
    create: (body: { title: string }) =>
      request<{ room: RoomSummary }>("/api/rooms", {
        method: "POST",
        body,
        auth: true,
      }),
    list: () => request<{ rooms: RoomSummary[] }>("/api/rooms", { auth: true }),
    get: (id: string) => request<RoomDetail>(`/api/rooms/${enc(id)}`, { auth: true }),
    join: (inviteCode: string) =>
      request<{ room: RoomSummary }>("/api/rooms/join", {
        method: "POST",
        body: { inviteCode },
        auth: true,
      }),
    putSnapshot: (id: string, body: { baseSeq: number; state: string }) =>
      request<{ seq: number }>(`/api/rooms/${enc(id)}/snapshot`, {
        method: "PUT",
        body,
        auth: true,
      }),
    removeMember: (id: string, userId: string) =>
      request<{ removed: boolean }>(
        `/api/rooms/${enc(id)}/members/${enc(userId)}`,
        { method: "DELETE", auth: true },
      ),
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
    posts: (classId: string) =>
      request<{ posts: ClassPost[] }>(`/api/classes/${enc(classId)}/posts`, {
        auth: true,
      }),
    addPost: (classId: string, body: ClassPostCreate) =>
      request<{ post: ClassPost }>(`/api/classes/${enc(classId)}/posts`, {
        method: "POST",
        body,
        auth: true,
      }),
    removePost: (classId: string, postId: string) =>
      request<{ deleted: boolean }>(
        `/api/classes/${enc(classId)}/posts/${enc(postId)}`,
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
    generateCode: (body: GenerateCodeRequest, signal?: AbortSignal) =>
      request<GenerateCodeResponse>("/api/ai/generate-code", {
        method: "POST",
        body,
        auth: true,
        timeoutMs: CODEGEN_TIMEOUT_MS,
        signal,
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
