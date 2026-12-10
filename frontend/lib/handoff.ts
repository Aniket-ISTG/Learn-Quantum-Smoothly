import type { QuirkCircuit } from "./circuit-builder/types";
import type { LessonId } from "../content/types";

// lib/api/types.ts does not exist when this file is built (f02.2 depends on f03.1), so the union is inlined.
export type CodeHandoff = { mode: "qiskit" | "pennylane" | "cirq" | "qasm"; source: string };

const CODE_KEY = "lqs.code.handoff";

/** `/lab#circuit=<encodeURIComponent(JSON)>&from=<lessonId>` */
export function labHref(circuit: QuirkCircuit, from?: LessonId): string {
  let h = "/lab#circuit=" + encodeURIComponent(JSON.stringify(circuit));
  if (from) h += "&from=" + encodeURIComponent(from);
  return h;
}

export function readLabHash(hash: string): { circuit: QuirkCircuit; from: LessonId | null } | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  let circuitText: string | null = null;
  let from: string | null = null;
  for (const part of raw.split("&")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq);
    const value = part.slice(eq + 1);
    try {
      if (key === "circuit") circuitText = decodeURIComponent(value);
      else if (key === "from") from = decodeURIComponent(value);
    } catch {
      return null;
    }
  }
  if (circuitText === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(circuitText);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  if (!Array.isArray((parsed as { cols?: unknown }).cols)) return null;
  return { circuit: parsed as QuirkCircuit, from: from && from.length > 0 ? from : null };
}

export function setCodeHandoff(h: CodeHandoff): void {
  try {
    sessionStorage.setItem(CODE_KEY, JSON.stringify(h));
  } catch {
    /* storage unavailable */
  }
}

export function takeCodeHandoff(): CodeHandoff | null {
  try {
    const raw = sessionStorage.getItem(CODE_KEY);
    if (raw === null) return null;
    sessionStorage.removeItem(CODE_KEY);
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return null;
    const o = v as { mode?: unknown; source?: unknown };
    if (typeof o.mode !== "string" || typeof o.source !== "string") return null;
    return { mode: o.mode as CodeHandoff["mode"], source: o.source };
  } catch {
    return null;
  }
}
