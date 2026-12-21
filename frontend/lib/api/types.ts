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
  concepts?: ConceptId[];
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
  results: { questionId: string; correct: boolean; explanation: string; concepts?: ConceptId[] }[];
  missedConcepts?: ConceptId[];
  review?: ReviewUpdate[];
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

// Run 04

export type ConceptId = string;
/** `${quizId}/${questionId}`, e.g. "qubits/q3". */
export type QuestionKey = string;
/** "YYYY-MM-DD" in the learner's timezone. */
export type DayKey = string;

export interface ReviewUpdate {
  conceptId: ConceptId;
  box: 0 | 1 | 2 | 3;
  dueAt: string | null;
}

export interface ConceptInfo {
  id: ConceptId;
  title: string;
  summary: string;
  moduleId: ModuleId;
  lessonIds: LessonId[];
  prereqs: ConceptId[];
}

export interface ConceptsResponse {
  concepts: ConceptInfo[];
  lessons: { id: LessonId; moduleId: ModuleId; title: string }[];
}

export interface SkillNode {
  id: ConceptId;
  title: string;
  moduleId: ModuleId;
  lessonIds: LessonId[];
  prereqs: ConceptId[];
  status: "not-started" | "learning" | "weak" | "mastered";
  /** correct/total of the last 10 answers */
  mastery: number | null;
  box: 0 | 1 | 2 | 3;
  dueAt: string | null;
  evidence: { correct: number; total: number };
}

export interface SkillMapResponse {
  concepts: SkillNode[];
  /** `from` is the prerequisite. */
  edges: { from: ConceptId; to: ConceptId }[];
  modules: { moduleId: ModuleId; title: string }[];
}

export interface ReviewItem {
  conceptId: ConceptId;
  title: string;
  moduleId: ModuleId;
  lessonId: LessonId;
  box: 1 | 2 | 3;
  dueAt: string;
  lapses: number;
}

export interface ReviewsResponse {
  due: ReviewItem[];
  upcoming: ReviewItem[];
  counts: { due: number; upcoming: number };
}

export interface PracticeItem {
  key: QuestionKey;
  quizId: ModuleId;
  questionId: string;
  concepts: ConceptId[];
  type: "single" | "multi" | "numeric";
  prompt: string;
  choices: { id: string; text: string }[] | null;
}

export interface PracticeSet {
  id: string;
  source: "mistakes" | "review";
  conceptIds: ConceptId[];
  items: PracticeItem[];
  createdAt: string;
  completedAt: string | null;
  score: number | null;
}

export interface PracticeResult {
  key: QuestionKey;
  correct: boolean;
  explanation: string;
  concepts: ConceptId[];
}

export interface PracticeSetSummary {
  id: string;
  source: "mistakes" | "review";
  conceptIds: ConceptId[];
  itemCount: number;
  createdAt: string;
  completedAt: string | null;
  score: number | null;
}

export type PracticeCreate =
  | { source: "mistakes"; attemptId: string }
  | { source: "review" };

export interface PracticeAnswerResult {
  score: number;
  correct: number;
  total: number;
  results: PracticeResult[];
  review: ReviewUpdate[];
}

export interface Settings {
  goal: string | null;
  dailyGoal: number;
  timezone: string;
  ketQuiet: boolean;
  updatedAt: string | null;
}

export type SettingsPatch = Partial<Pick<Settings, "goal" | "dailyGoal" | "timezone" | "ketQuiet">>;

export interface PlanItem {
  id: string;
  kind: "lesson" | "quiz" | "practice" | "review" | "challenge";
  /** LessonId | ModuleId (quiz) | challenge id | "review" | "mistakes" */
  ref: string;
  title: string;
  conceptIds: ConceptId[];
  minutes: number;
  why: string;
  done: boolean;
}

export interface StudyPlan {
  id: string;
  weekStart: DayKey;
  goal: string | null;
  summary: string;
  days: { date: DayKey; items: PlanItem[] }[];
  source: "ai" | "rules";
  createdAt: string;
  followThrough: { done: number; total: number };
}

export interface CompanionState {
  user: { displayName: string | null };
  settings: Settings;
  streak: {
    current: number;
    best: number;
    previous: number;
    todayDone: boolean;
    brokenYesterday: boolean;
    lastActiveDay: DayKey | null;
  };
  dailyGoal: { target: number; done: number; met: boolean };
  reviews: { dueCount: number; nextDueAt: string | null; due: ReviewItem[] };
  weakConcepts: {
    conceptId: ConceptId;
    title: string;
    lessonId: LessonId;
    lapses: number;
    lastWrongAt: string | null;
  }[];
  lastActivity: {
    type: "lesson" | "quiz" | "challenge" | "practice";
    id: string;
    title: string;
    moduleId: ModuleId | null;
    at: string;
  } | null;
  studyPlan: { id: string; weekStart: DayKey; today: PlanItem[] } | null;
  generatedAt: string;
}

export interface GenerateCodeRequest {
  source:
    | { kind: "task"; framework: Framework; text: string }
    | { kind: "circuit"; framework: Framework; circuit: QuirkCircuit };
  check?: { kind: "probabilities"; expected: number[]; tol?: number };
}

export interface GenerateCodeResponse {
  status: "verified" | "unverified" | "failed";
  source: "exporter" | "llm";
  framework: Framework;
  code: string;
  explanation: string;
  attempts: number;
  run: {
    ok: boolean;
    exitCode: number | null;
    stdout: string;
    stderr: string;
    durationMs: number;
    truncated: boolean;
    timedOut: boolean;
  } | null;
  check: { passed: boolean; detail: string } | null;
  uncertainty: string[];
  versions: Record<string, string>;
}

export type ShareCreate =
  | { kind: "circuit"; title?: string; circuit: QuirkCircuit }
  | { kind: "code"; title?: string; framework: Framework; code: string };

export interface ShareSummary {
  token: string;
  kind: "circuit" | "code";
  title: string | null;
  /** "/s/<token>" */
  path: string;
  createdAt: string;
}

export interface SharedSnapshot extends ShareSummary {
  payload: { circuit: QuirkCircuit } | { framework: Framework; code: string };
  ownerName: string | null;
  /** false when signed out */
  mine: boolean;
}

export interface Comment {
  id: string;
  author: { id: string; displayName: string | null };
  body: string;
  anchor: { col: number; wire: number } | null;
  createdAt: string;
  mine: boolean;
  canDelete: boolean;
}

export interface ClassPost {
  id: string;
  classId: string;
  kind: "circuit" | "challenge" | "note";
  title: string;
  body: string | null;
  share: ShareSummary | null;
  challengeId: string | null;
  author: { id: string; displayName: string | null };
  createdAt: string;
}

export type ClassPostCreate =
  | { kind: "circuit"; title: string; body?: string; shareToken: string }
  | { kind: "challenge"; title: string; body?: string; challengeId: string }
  | { kind: "note"; title: string; body: string };

export interface RoomSummary {
  id: string;
  title: string;
  role: "owner" | "editor";
  /** owner only */
  inviteCode: string | null;
  memberCount: number;
  /** "room:<id>" */
  channel: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoomMember {
  userId: string;
  displayName: string | null;
  role: "owner" | "editor";
  joinedAt: string;
}

export interface RoomDetail {
  room: RoomSummary;
  members: RoomMember[];
  /** `state` is a base64 Yjs update */
  snapshot: { seq: number; state: string | null; updatedAt: string | null };
}

// Challenges, run 04 shapes (the unsuffixed types above stay as they were)

export type CheckTypeV4 = ChallengeSummary["checkType"] | "expected_cut" | "energy";
export type ReasonV4 = Reason | "oracle_modified" | "wrong_value";

export type ChallengeSummaryV4 = Omit<ChallengeSummary, "checkType"> & {
  checkType: CheckTypeV4;
  concepts: ConceptId[];
  frameworks: Framework[];
};

export type ChallengeDetailV4 = ChallengeSummaryV4 &
  Omit<ChallengeDetail, keyof ChallengeSummary | "starter"> & {
    entry: "build" | "values";
    starter: {
      circuit: QuirkCircuit | null;
      code: string | null;
      codeByFramework: Partial<Record<Framework, string>>;
    };
    /** Column range of the oracle block, `from` inclusive, `to` exclusive. */
    lockedColumns: { from: number; to: number } | null;
  };

export type ChallengeSubmissionV4 =
  | { kind: "circuit"; circuit: QuirkCircuit }
  | { kind: "code"; framework: Framework; code: string };

export type SubmissionResultV4 = Omit<SubmissionResult, "cases"> & {
  cases: (Omit<SubmissionResult["cases"][number], "reason"> & { reason: ReasonV4 })[];
};
