import type { LessonId, ModuleId } from "../../content/types";
import type { QuirkCircuit } from "../circuit-builder/types";

export { MODULE_IDS } from "../../content/types";
export type { LessonId, ModuleId, QuirkCircuit };

export interface ErrorBody {
  error: string;
  code: string;
  line?: number;
  col?: number;
  wire?: number;
  retryAfterS?: number;
}

export type Framework = "qiskit" | "pennylane" | "cirq";
export type BackendId = "aer" | "pennylane" | "cirq" | "qbraid";
/** Basis label, highest wire leftmost, wire 0 rightmost. */
export type Bits = string;

// Run and circuit I/O

export type RunSource =
  | { kind: "python"; framework: Framework; code: string }
  | { kind: "notebook"; framework: Framework; cells: string[] }
  | { kind: "circuit"; circuit: QuirkCircuit; qubits?: number }
  | { kind: "qasm"; qasm: string };

export interface RunRequest {
  source: RunSource;
  backend?: BackendId;
  shots?: number;
  seed?: number;
  deviceId?: string;
}

export interface CodeRunResult {
  kind: "python" | "notebook";
  framework: Framework;
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  truncated: boolean;
  timedOut: boolean;
  durationMs: number;
  error: { type: string; message: string; line: number | null } | null;
  cellOffsets: number[] | null;
}

export interface CircuitRunResult {
  kind: "circuit";
  backend: BackendId;
  deviceId: string | null;
  qubits: number;
  shots: number;
  seed: number;
  probabilities: number[] | null;
  counts: Record<Bits, number>;
  countsSource: "simulator" | "sampled" | "qbraid";
  measuredWires: number[];
  measurementCounts: Record<Bits, number>;
  qasm: string;
  durationMs: number;
  versions: Record<string, string>;
}

export type RunResult = CodeRunResult | CircuitRunResult;

export interface CompareRequest {
  source: Extract<RunSource, { kind: "circuit" | "qasm" }>;
  backends: BackendId[];
  shots?: number;
  seed?: number;
  deviceId?: string;
}

export type CompareEntry =
  | { backend: BackendId; ok: true; result: CircuitRunResult }
  | { backend: BackendId; ok: false; error: ErrorBody };

export interface CompareResponse {
  qubits: number;
  results: CompareEntry[];
  agreement: {
    pairs: { a: BackendId; b: BackendId; tvd: number }[];
    maxTvd: number | null;
  };
}

export interface BackendsResponse {
  executor: { configured: boolean; reachable: boolean };
  backends: {
    id: BackendId;
    label: string;
    framework: Framework | "qbraid";
    available: boolean;
    reason: string | null;
    devices: { id: string; name: string }[];
  }[];
}

export interface ExportRequest {
  circuit: QuirkCircuit;
  qubits?: number;
}

export interface ExportResponse {
  qubits: number;
  qasm: string;
  code: { qiskit: string; cirq: string; pennylane: string };
  measuredWires: number[];
  warnings: string[];
}

export interface ImportRequest {
  qasm: string;
}

export interface ImportResponse {
  circuit: QuirkCircuit;
  qubits: number;
  warnings: string[];
}

// Assessment

export interface QuizSummary {
  id: ModuleId;
  moduleId: ModuleId;
  title: string;
  questionCount: number;
}

export interface Question {
  id: string;
  type: "single" | "multi" | "numeric";
  prompt: string;
  choices: { id: string; text: string }[] | null;
}

export interface Quiz {
  id: ModuleId;
  moduleId: ModuleId;
  title: string;
  questions: Question[];
}

export type QuizAnswers = Record<string, string | string[] | number>;

export interface QuizAttemptResult {
  attemptId: string;
  score: number;
  correct: number;
  total: number;
  results: { questionId: string; correct: boolean; explanation: string }[];
}

export interface ChallengeSummary {
  id: string;
  moduleId: ModuleId;
  title: string;
  difficulty: "intro" | "core" | "stretch";
  qubits: number;
  checkType: "state" | "unitary" | "distribution" | "outcome";
}

export interface ChallengeDetail extends ChallengeSummary {
  prompt: string;
  kinds: ("circuit" | "code")[];
  forbiddenGates: string[];
  maxGates: number | null;
  starter: { circuit: QuirkCircuit | null; code: string | null };
  visibleParams: Record<string, unknown>;
}

export type ChallengeSubmission =
  | { kind: "circuit"; circuit: QuirkCircuit }
  | { kind: "code"; framework: "qiskit"; code: string };

export type Reason =
  | "ok"
  | "wrong_state"
  | "wrong_unitary"
  | "wrong_distribution"
  | "wrong_outcome"
  | "has_measurement"
  | "wrong_qubit_count"
  | "forbidden_gate"
  | "too_many_gates"
  | "invalid_circuit"
  | "build_error"
  | "no_circuit"
  | "timeout"
  | "runtime_error"
  | "unsupported_gate";

export interface SubmissionResult {
  submissionId: string;
  passed: boolean;
  score: number;
  cases: {
    id: string;
    visible: boolean;
    passed: boolean;
    reason: Reason;
    message: string;
  }[];
  run: {
    stdout: string;
    stderr: string;
    truncated: boolean;
    timedOut: boolean;
  } | null;
}

// Progress, analytics, classes

export interface Me {
  user: {
    id: string;
    email: string | null;
    displayName: string | null;
    role: "learner" | "instructor";
  };
}

export interface LessonProgress {
  lessonId: LessonId;
  moduleId: ModuleId;
  status: "started" | "completed";
  timeSpentS: number;
  completedAt: string | null;
  updatedAt: string;
}

export interface LessonProgressUpdate {
  lessonId: LessonId;
  status: "started" | "completed";
  timeSpentS?: number;
}

export interface ModuleProgress {
  moduleId: ModuleId;
  title: string;
  lessonsStarted: number;
  lessonsCompleted: number;
  quizBest: number | null;
  quizAttempts: number;
  challengesPassed: number;
  challengesAttempted: number;
  status: "not-started" | "in-progress" | "mastered";
}

export interface Activity {
  type: "lesson" | "quiz" | "challenge";
  id: string;
  moduleId: ModuleId;
  at: string;
  score: number | null;
  passed: boolean | null;
}

export interface LearnerAnalytics {
  modules: ModuleProgress[];
  totals: {
    lessonsCompleted: number;
    quizzesTaken: number;
    quizAverage: number | null;
    challengesPassed: number;
    timeSpentS: number;
  };
  recent: Activity[];
  streakDays: number;
  weakModules: ModuleId[];
  nextModule: ModuleId | null;
}

export interface ClassSummary {
  id: string;
  name: string;
  role: "owner" | "member";
  joinCode: string | null;
  memberCount: number;
  createdAt: string;
}

export interface ClassAnalytics {
  class: ClassSummary;
  members: {
    userId: string;
    displayName: string | null;
    joinedAt: string;
    lastActiveAt: string | null;
    lessonsCompleted: number;
    quizAverage: number | null;
    challengesPassed: number;
    modules: {
      moduleId: ModuleId;
      status: ModuleProgress["status"];
      quizBest: number | null;
    }[];
  }[];
  modules: {
    moduleId: ModuleId;
    title: string;
    masteredCount: number;
    inProgressCount: number;
    avgQuizBest: number | null;
  }[];
}

// AI

export interface Recommendations {
  summary: string;
  recommendations: {
    moduleId: ModuleId;
    lessonId: LessonId | null;
    title: string;
    reason: string;
    priority: "low" | "medium" | "high";
    action: string;
  }[];
  basedOn: {
    lessonsCompleted: number;
    quizAverage: number | null;
    challengesPassed: number;
    weakModules: ModuleId[];
    nextModule: ModuleId | null;
  };
  source: "ai" | "rules";
}

export interface RecommendationsRequest {
  note?: string;
  currentPath?: string;
}

export interface DebugRequest {
  code: string;
  framework: Framework;
  run: {
    stderr: string;
    stdout?: string;
    exitCode?: number | null;
    timedOut?: boolean;
    error?: CodeRunResult["error"];
  };
  note?: string;
}

export interface DebugResponse {
  summary: string;
  likelyCause: string;
  line: number | null;
  fixes: { description: string; code: string | null }[];
  concepts: string[];
  source: "ai" | "rules";
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiIssue {
  type: "validation" | "conceptual" | "objective" | "measurement";
  severity: "low" | "medium" | "high";
  message: string;
  explanation?: string;
  suggestion?: string;
}

export interface AnalyzeResponse {
  status: "ok" | "warning" | "error";
  summary: string;
  issues: AiIssue[];
  deterministicIssues: AiIssue[];
}

export interface OptimizeResponse {
  summary: string;
  suggestions: {
    description: string;
    reason: string;
    affectedGates: string[];
    confidence: string;
  }[];
}

export interface TutorContext {
  page: { pathname: string; kind: string };
  circuit?: unknown;
  circuitJson?: string;
  circuitSummary?: string;
  lesson?: { id: LessonId; title: string; moduleId: ModuleId };
  code?: {
    framework: Framework | "qasm";
    source: string;
    lastRun?: CodeRunResult | null;
  };
  challengeId?: string;
}
