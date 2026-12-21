import { getAccessToken } from "../supabase/client";
import type { ErrorBody } from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_AI_BACKEND_URL ?? "http://localhost:4000";

const DEFAULT_TIMEOUT_MS = 20000;

export class ApiError extends Error {
  kind: "network" | "timeout" | "http" | "invalid";
  status: number;
  code: string;
  line?: number;
  col?: number;
  wire?: number;
  retryAfterS?: number;

  constructor(init: {
    kind: ApiError["kind"];
    message: string;
    status?: number;
    code: string;
    line?: number;
    col?: number;
    wire?: number;
    retryAfterS?: number;
  }) {
    super(init.message);
    this.name = "ApiError";
    this.kind = init.kind;
    this.status = init.status ?? 0;
    this.code = init.code;
    this.line = init.line;
    this.col = init.col;
    this.wire = init.wire;
    this.retryAfterS = init.retryAfterS;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isAbort(e: unknown): boolean {
  return (
    (isRecord(e) || e instanceof Error) &&
    (e as { name?: unknown }).name === "AbortError"
  );
}

let tokenProvider: () => Promise<string | null> = getAccessToken;

export function setTokenProvider(fn: () => Promise<string | null>): void {
  tokenProvider = fn;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  /** `"optional"` sends the bearer when a token exists and never throws. */
  auth?: boolean | "optional";
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** Bearer header for auth routes; throws ApiError 401 without a token unless auth is "optional". */
export async function authHeaders(auth: boolean | "optional"): Promise<Record<string, string>> {
  if (!auth) return {};
  let token: string | null = null;
  try {
    token = await tokenProvider();
  } catch {
    token = null;
  }
  if (!token) {
    if (auth === "optional") return {};
    throw new ApiError({
      kind: "http",
      message: "Sign in to continue.",
      status: 401,
      code: "UNAUTHORIZED",
    });
  }
  return { Authorization: `Bearer ${token}` };
}

export function httpError(status: number, body: unknown): ApiError {
  const b: Partial<ErrorBody> = isRecord(body) ? (body as Partial<ErrorBody>) : {};
  return new ApiError({
    kind: "http",
    message: typeof b.error === "string" ? b.error : `Request failed (${status})`,
    status,
    code: typeof b.code === "string" ? b.code : `HTTP_${status}`,
    line: typeof b.line === "number" ? b.line : undefined,
    col: typeof b.col === "number" ? b.col : undefined,
    wire: typeof b.wire === "number" ? b.wire : undefined,
    retryAfterS: typeof b.retryAfterS === "number" ? b.retryAfterS : undefined,
  });
}

/** Combined timeout + caller signal. Returns the signal, a timeout probe and a cleanup. */
export function withTimeout(
  timeoutMs: number,
  signal?: AbortSignal,
): { signal: AbortSignal; timedOut: () => boolean; done: () => void } {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);
  const onAbort = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  return {
    signal: ctrl.signal,
    timedOut: () => timedOut,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    },
  };
}

export const NETWORK_ERROR = (): ApiError =>
  new ApiError({
    kind: "network",
    message: "Could not reach the server. Check your connection and retry.",
    code: "NETWORK",
  });

export const TIMEOUT_ERROR = (): ApiError =>
  new ApiError({
    kind: "timeout",
    message: "The request took too long.",
    code: "TIMEOUT",
  });

/** Routes that need the backend's saved-data store (Supabase service key + migration). */
const DATA_PATHS = [
  /^\/api\/me$/,
  /^\/api\/me\//,
  /^\/api\/progress(\/|$)/,
  /^\/api\/analytics(\/|$)/,
  /^\/api\/classes(\/|$)/,
  /^\/api\/companion(\/|$)/,
  /^\/api\/skill-map(\/|$)/,
  /^\/api\/reviews(\/|$)/,
  /^\/api\/practice(\/|$)/,
  /^\/api\/study-plan(\/|$)/,
  /^\/api\/ai\/study-plan(\/|$)/,
  /^\/api\/shares(\/|$)/,
  /^\/api\/comments(\/|$)/,
  /^\/api\/rooms(\/|$)/,
];

let dataCheck: Promise<boolean> | null = null;

/**
 * Asks /health once per page load whether saved data is set up. When the backend says
 * it is not, data routes fail locally instead of sending requests that can only 503.
 * Any doubt (network error, old backend without the flag) counts as available.
 */
function dataAvailable(): Promise<boolean> {
  dataCheck ??= fetch(API_BASE + "/health")
    .then((r) => (r.ok ? r.json() : null))
    .then((j: unknown) => !(isRecord(j) && j.dataConfigured === false))
    .catch(() => true);
  return dataCheck;
}

/** Forget the cached /health answer (tests, or after the backend is reconfigured). */
export function resetDataCheck(): void {
  dataCheck = null;
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = false, timeoutMs = DEFAULT_TIMEOUT_MS, signal } = opts;


  const headers: Record<string, string> = await authHeaders(auth);
  if (DATA_PATHS.some((re) => re.test(path)) && !(await dataAvailable())) {
    throw new ApiError({
      kind: "http",
      status: 503,
      code: "DATA_NOT_CONFIGURED",
      message: "Saved data is not set up on this server.",
    });
  }
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const t = withTimeout(timeoutMs, signal);
  try {
    let res: Response;
    try {
      res = await fetch(API_BASE + path, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: t.signal,
      });
    } catch (e) {
      if (t.timedOut()) throw TIMEOUT_ERROR();
      if (isAbort(e)) throw e;
      throw NETWORK_ERROR();
    }

    let parsed: unknown;
    let parseFailed = false;
    try {
      parsed = await res.json();
    } catch (e) {
      if (t.timedOut()) throw TIMEOUT_ERROR();
      if (isAbort(e)) throw e;
      parseFailed = true;
    }

    if (!res.ok) throw httpError(res.status, parseFailed ? undefined : parsed);
    if (parseFailed) {
      throw new ApiError({
        kind: "invalid",
        message: "The server returned an unexpected response.",
        status: res.status,
        code: "INVALID_RESPONSE",
      });
    }
    return parsed as T;
  } finally {
    t.done();
  }
}

export function errorMessage(e: unknown): string {
  if (!(e instanceof ApiError)) {
    return e instanceof Error && e.message ? e.message : "Something went wrong.";
  }
  const where =
    e.col !== undefined && e.wire !== undefined
      ? ` (column ${e.col + 1}, wire ${e.wire + 1})`
      : "";
  const line = e.line !== undefined ? ` (line ${e.line})` : "";
  switch (e.code) {
    case "NETWORK":
      return "Could not reach the server. Check your connection and retry.";
    case "TIMEOUT":
      return "The request took too long. Try again.";
    case "INVALID_RESPONSE":
      return "The server returned an unexpected response.";
    case "INVALID_JSON":
      return "The request was not valid JSON.";
    case "INVALID_REQUEST":
      return `The request was not valid: ${e.message}`;
    case "UNAUTHORIZED":
      return "Sign in to continue.";
    case "FORBIDDEN":
      return "You do not have access to this.";
    case "NOT_FOUND":
      return "Not found.";
    case "CONFLICT":
      return `That conflicts with the current state: ${e.message}`;
    case "BACKEND_UNAVAILABLE":
      return "That backend is not available right now. Pick another one.";
    case "UNSUPPORTED_GATE":
      return `This gate cannot run on that backend${where}.`;
    case "UNSUPPORTED_QASM":
      return `That OpenQASM feature is not supported${line}.`;
    case "INVALID_QASM":
      return `The OpenQASM is not valid${line}.`;
    case "DEVICE_NOT_ALLOWED":
      return "That device is not allowed.";
    case "TOO_MANY_QUBITS":
      return "The circuit has too many qubits for this backend.";
    case "UNKNOWN_GATE":
      return `Unknown gate${where}.`;
    case "INVALID_ARG":
      return `A gate argument is not valid${where}.`;
    case "MEASURED_REMIX":
      return `A gate follows a measurement on the same wire${where}.`;
    case "RATE_LIMITED":
      return e.retryAfterS !== undefined
        ? `Too many requests. Retry in ${e.retryAfterS} s.`
        : "Too many requests. Retry shortly.";
    case "EXECUTOR_BUSY":
      return "The quantum executor is busy. Retry in a moment.";
    case "QUOTA_EXCEEDED":
      return "Quota exceeded for this backend. Try again later.";
    case "INTERNAL":
      return "Something went wrong on our side. Try again.";
    case "EXECUTOR_ERROR":
      return "The quantum executor failed. Try again.";
    case "BACKEND_ERROR":
      return "The selected backend returned an error. Try again or pick another.";
    case "DATA_ERROR":
      return "Could not load data. Try again.";
    case "EXECUTOR_NOT_CONFIGURED":
      return "The quantum executor is not set up on this server.";
    case "EXECUTOR_UNAVAILABLE":
      return "The quantum executor is waking up or offline. Retry in a minute.";
    case "DATA_NOT_CONFIGURED":
      return "Saved data is not set up on this server.";
    case "AUTH_UNAVAILABLE":
      return "Sign-in check is unavailable. You are still signed in; retry in a moment.";
    default:
      if (e.kind === "http" && e.status >= 500) return "Something went wrong on our side. Try again.";
      return e.message || "Something went wrong.";
  }
}
