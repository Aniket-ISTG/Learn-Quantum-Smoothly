import type { QuirkCircuit } from "../lib/circuit-builder/types";

export const MODULE_IDS = [
  "qubits",
  "gates",
  "superposition",
  "entanglement",
  "measurement",
  "deutsch-jozsa",
  "bernstein-vazirani",
  "grover",
  "qft",
  "qpe",
  "qaoa",
  "vqe",
] as const;

export type ModuleId = (typeof MODULE_IDS)[number];

/** `${ModuleId}/${slug}` */
export type LessonId = string;

export type TrackId =
  | "foundations"
  | "superposition"
  | "entanglement"
  | "query"
  | "search"
  | "fourier"
  | "variational";

export type Block =
  | { kind: "text"; md: string }
  | { kind: "math"; tex: string; caption?: string }
  | { kind: "callout"; tone: "note" | "insight" | "warning"; title: string; md: string }
  | {
      kind: "circuit";
      id: string;
      title: string;
      md: string;
      circuit: QuirkCircuit;
      qubits: number;
      expect: Record<string, number>;
    }
  | { kind: "figure"; id: string; circuit: QuirkCircuit; qubits: number; caption: string }
  | { kind: "code"; framework: "qiskit" | "pennylane" | "cirq"; title: string; code: string; md?: string };

export interface CheckQuestion {
  id: string;
  prompt: string;
  choices: { id: string; text: string }[];
  answer: string;
  explanation: string;
}

export interface Lesson {
  id: LessonId;
  moduleId: ModuleId;
  title: string;
  summary: string;
  minutes: number;
  objectives: string[];
  blocks: Block[];
  check: CheckQuestion[];
  recap: string[];
}

export interface LessonOutline {
  id: LessonId;
  moduleId: ModuleId;
  trackId: TrackId;
  title: string;
  summary: string;
  minutes: number;
}

export interface ModuleMeta {
  id: ModuleId;
  trackId: TrackId;
  title: string;
  summary: string;
}

export interface Track {
  id: TrackId;
  title: string;
  summary: string;
  modules: ModuleId[];
}
