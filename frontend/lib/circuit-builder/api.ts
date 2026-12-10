import type {
  SimulateErrorBody,
  SimulateFailure,
  SimulateRequest,
  SimulateResponse,
} from "./types";

const AI_BACKEND_URL =
  process.env.NEXT_PUBLIC_AI_BACKEND_URL ?? "http://localhost:4000";

export const SIMULATE_URL = `${AI_BACKEND_URL}/api/circuit/simulate`;

export class SimulateError extends Error {
  kind: SimulateFailure["kind"];
  status?: number;
  code?: string;
  col?: number;
  wire?: number;

  constructor(failure: SimulateFailure) {
    super(failure.message);
    this.name = "SimulateError";
    this.kind = failure.kind;
    this.status = failure.status;
    this.code = failure.code;
    this.col = failure.col;
    this.wire = failure.wire;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isSimulateResponse(v: unknown): v is SimulateResponse {
  return (
    isRecord(v) &&
    typeof v.qubits === "number" &&
    Array.isArray(v.probabilities) &&
    Array.isArray(v.amplitudes) &&
    Array.isArray(v.bloch) &&
    Array.isArray(v.displays) &&
    Array.isArray(v.measurements) &&
    Array.isArray(v.measuredWires) &&
    isRecord(v.measurementDistribution)
  );
}

function isAbort(e: unknown): boolean {
  return isRecord(e) || e instanceof Error
    ? (e as { name?: unknown }).name === "AbortError"
    : false;
}

export async function postSimulate(
  req: SimulateRequest,
  signal?: AbortSignal,
): Promise<SimulateResponse> {
  let res: Response;
  try {
    res = await fetch(SIMULATE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      signal,
    });
  } catch (e) {
    if (isAbort(e)) throw e;
    throw new SimulateError({
      kind: "network",
      message: "Could not reach the simulator. Check your connection and retry.",
    });
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch (e) {
    if (isAbort(e)) throw e;
    body = undefined;
  }

  if (!res.ok) {
    const err: Partial<SimulateErrorBody> = isRecord(body)
      ? (body as Partial<SimulateErrorBody>)
      : {};
    throw new SimulateError({
      kind: "http",
      message:
        typeof err.error === "string" ? err.error : `Simulator error (${res.status})`,
      status: res.status,
      code: typeof err.code === "string" ? err.code : undefined,
      col: typeof err.col === "number" ? err.col : undefined,
      wire: typeof err.wire === "number" ? err.wire : undefined,
    });
  }

  if (!isSimulateResponse(body)) {
    throw new SimulateError({
      kind: "invalid-response",
      message: "The simulator returned an unexpected response.",
      status: res.status,
    });
  }
  return body;
}

export function toFailure(e: unknown): SimulateFailure {
  if (e instanceof SimulateError) {
    return {
      kind: e.kind,
      message: e.message,
      status: e.status,
      code: e.code,
      col: e.col,
      wire: e.wire,
    };
  }
  return {
    kind: "network",
    message: e instanceof Error ? e.message : "Simulation failed.",
  };
}
