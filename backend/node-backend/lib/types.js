/**
 * Shared JSDoc typedefs and constants for the HTTP layer.
 * Shapes: .ccgu/contracts.md "Backend". Rules: .ccgu/plan/backend.md.
 */

/** @typedef {"qubits"|"gates"|"superposition"|"entanglement"|"measurement"|"deutsch-jozsa"|"bernstein-vazirani"|"grover"|"qft"|"qpe"|"qaoa"|"vqe"} ModuleId */
/** @typedef {string} LessonId `${ModuleId}/${slug}`, max 120 chars */
/** @typedef {"qiskit"|"pennylane"|"cirq"} Framework */
/** @typedef {"aer"|"pennylane"|"cirq"|"qbraid"} BackendId */
/** @typedef {{cols: Array<Array<any>>, init?: any[]}} QuirkCircuit */
/** @typedef {string} Bits basis label, highest wire leftmost */
/** @typedef {{error: string, code: string, line?: number, col?: number, wire?: number, retryAfterS?: number}} ErrorBody */
/** @typedef {"ok"|"wrong_state"|"wrong_unitary"|"wrong_distribution"|"wrong_outcome"|"has_measurement"|"wrong_qubit_count"|"forbidden_gate"|"too_many_gates"|"invalid_circuit"|"build_error"|"no_circuit"|"timeout"|"runtime_error"|"unsupported_gate"} Reason */

/** @typedef {{id: string, email: string | null, displayName: string | null, role: "learner"|"instructor"}} AuthUser */

/**
 * @typedef {Object} RunSource
 * @property {"python"|"notebook"|"circuit"|"qasm"} kind
 * @property {Framework} [framework]
 * @property {string} [code]
 * @property {string[]} [cells]
 * @property {QuirkCircuit} [circuit]
 * @property {number} [qubits]
 * @property {string} [qasm]
 */

/**
 * @typedef {Object} RunRequest
 * @property {RunSource} source
 * @property {BackendId} [backend]
 * @property {number} [shots]
 * @property {number} [seed]
 * @property {string} [deviceId]
 */

/**
 * @typedef {Object} CodeRunResult
 * @property {"python"|"notebook"} kind
 * @property {Framework} framework
 * @property {boolean} ok
 * @property {number | null} exitCode
 * @property {string} stdout
 * @property {string} stderr
 * @property {boolean} truncated
 * @property {boolean} timedOut
 * @property {number} durationMs
 * @property {{type: string, message: string, line: number | null} | null} error
 * @property {number[] | null} cellOffsets
 */

/**
 * @typedef {Object} CircuitRunResult
 * @property {"circuit"} kind
 * @property {BackendId} backend
 * @property {string | null} deviceId
 * @property {number} qubits
 * @property {number} shots
 * @property {number} seed
 * @property {number[] | null} probabilities
 * @property {Record<string, number>} counts
 * @property {"simulator"|"sampled"|"qbraid"} countsSource
 * @property {number[]} measuredWires
 * @property {Record<string, number>} measurementCounts
 * @property {string} qasm
 * @property {number} durationMs
 * @property {Record<string, string>} versions
 */

/**
 * @typedef {Object} BackendInfo
 * @property {BackendId} id
 * @property {string} label
 * @property {Framework | "qbraid"} framework
 * @property {boolean} available
 * @property {string | null} reason
 * @property {{id: string, name: string}[]} devices
 */

/** @typedef {{questionId: string, correct: boolean, explanation: string}} QuestionResult */
/** @typedef {{id: string, visible: boolean, passed: boolean, reason: Reason, message: string}} CaseResult */
/** @typedef {{submissionId: string, passed: boolean, score: number, cases: CaseResult[], run: {stdout: string, stderr: string, truncated: boolean, timedOut: boolean} | null}} SubmissionResult */
/** @typedef {{lessonId: LessonId, moduleId: ModuleId, status: "started"|"completed", timeSpentS: number, completedAt: string | null, updatedAt: string}} LessonProgress */
/** @typedef {{moduleId: ModuleId, title: string, lessonsStarted: number, lessonsCompleted: number, quizBest: number | null, quizAttempts: number, challengesPassed: number, challengesAttempted: number, status: "not-started"|"in-progress"|"mastered"}} ModuleProgress */
/** @typedef {{type: "lesson"|"quiz"|"challenge", id: string, moduleId: ModuleId, at: string, score: number | null, passed: boolean | null}} Activity */

/**
 * @typedef {Object} LearnerAnalytics
 * @property {ModuleProgress[]} modules
 * @property {{lessonsCompleted: number, quizzesTaken: number, quizAverage: number | null, challengesPassed: number, timeSpentS: number}} totals
 * @property {Activity[]} recent
 * @property {number} streakDays
 * @property {ModuleId[]} weakModules
 * @property {ModuleId | null} nextModule
 */

/** @typedef {{id: string, name: string, role: "owner"|"member", joinCode: string | null, memberCount: number, createdAt: string}} ClassSummary */
/** @typedef {Object} ClassAnalytics */

/**
 * Persistence used by routes. Implemented by lib/store-supabase.js and lib/store-memory.js.
 * All methods async; userId is always the authenticated user's id.
 * @typedef {Object} Store
 * @property {(userId: string) => Promise<{id: string, email: string | null, displayName: string | null, role: "learner"|"instructor"} | null>} getProfile
 * @property {(userId: string) => Promise<LessonProgress[]>} listLessonProgress
 * @property {(userId: string, lessonId: LessonId, status: "started"|"completed", timeSpentS: number) => Promise<LessonProgress>} upsertLessonProgress
 * @property {(row: {userId: string, quizId: string, moduleId: ModuleId, score: number, correct: number, total: number, answers: object}) => Promise<{id: string, createdAt: string}>} insertQuizAttempt
 * @property {(userId: string) => Promise<any[]>} listQuizAttempts
 * @property {(row: {userId: string, challengeId: string, moduleId: ModuleId, kind: string, passed: boolean, score: number, cases: CaseResult[], graderVersion: string}) => Promise<{id: string, createdAt: string}>} insertSubmission
 * @property {(userId: string) => Promise<any[]>} listSubmissions
 * @property {(userId: string, name: string) => Promise<ClassSummary>} createClass
 * @property {(userId: string) => Promise<ClassSummary[]>} listClasses
 * @property {(userId: string, joinCode: string) => Promise<ClassSummary | null>} joinClass
 * @property {(classId: string) => Promise<{class: any, members: any[]} | null>} getClass
 * @property {(classId: string, userId: string) => Promise<boolean>} removeMember
 */

/**
 * Executor client (lib/executor-client.js).
 * @typedef {Object} Executor
 * @property {(req: object) => Promise<object>} runCode
 * @property {(req: object) => Promise<object>} runQasm
 * @property {() => Promise<{configured: boolean, reachable: boolean, backends: BackendInfo[]}>} backends
 */

/**
 * @typedef {Object} Deps
 * @property {(req: any, deps: Deps) => Promise<AuthUser | null>} [authenticate]
 * @property {any | null} supabase SupabaseClient or null
 * @property {Store | null} store
 * @property {Executor | null} executor
 * @property {(opts: object) => Promise<any>} [generateJson]
 */

/**
 * @typedef {Object} RouteCtx
 * @property {import("node:http").IncomingMessage} req
 * @property {Record<string, string>} params
 * @property {Record<string, string>} query
 * @property {any} body parsed JSON for POST/PUT, else undefined
 * @property {AuthUser | null} user
 * @property {Deps} deps
 */

/**
 * @typedef {Object} Route
 * @property {"GET"|"POST"|"PUT"|"PATCH"|"DELETE"} method
 * @property {string} path e.g. "/api/classes/:id/analytics"
 * @property {"none"|"user"|"instructor"} auth
 * @property {number} [rate] requests per minute per user (per IP when auth is none)
 * @property {number} [maxBytes] body cap, default 1 MB
 * @property {(ctx: RouteCtx) => Promise<{status: number, body: any}>} handler
 */

const MODULE_DEFS = [
  ["qubits", "Qubits"],
  ["gates", "Quantum Gates"],
  ["superposition", "Superposition"],
  ["entanglement", "Entanglement"],
  ["measurement", "Measurement"],
  ["deutsch-jozsa", "Deutsch-Jozsa"],
  ["bernstein-vazirani", "Bernstein-Vazirani"],
  ["grover", "Grover's Search"],
  ["qft", "Quantum Fourier Transform"],
  ["qpe", "Quantum Phase Estimation"],
  ["qaoa", "QAOA"],
  ["vqe", "VQE"],
];

/** @type {readonly {id: ModuleId, title: string, order: number}[]} */
const MODULES = Object.freeze(
  MODULE_DEFS.map(([id, title], order) => Object.freeze({ id, title, order })),
);
const MODULE_IDS = Object.freeze(MODULES.map((m) => m.id));

const LESSON_ID_RE = /^(?=.{1,120}$)(qubits|gates|superposition|entanglement|measurement|deutsch-jozsa|bernstein-vazirani|grover|qft|qpe|qaoa|vqe)\/[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_LESSON_ID = 120;

const FRAMEWORKS = Object.freeze(["qiskit", "pennylane", "cirq"]);
const BACKEND_IDS = Object.freeze(["aer", "pennylane", "cirq", "qbraid"]);
const CORE_BASIS = Object.freeze(["h", "x", "y", "z", "s", "sdg", "t", "tdg", "rx", "ry", "rz", "p", "cx", "cz", "swap"]);

const LIMITS = Object.freeze({
  maxCodeBytes: 100000,
  maxQasmBytes: 200000,
  maxShots: 8192,
  defaultShots: 1024,
  maxNotebookCells: 50,
  maxCases: 10,
  maxQubits: 10,
  maxLessonIdLength: MAX_LESSON_ID,
  rates: Object.freeze({ run: 20, submit: 10, ai: 10, public: 60, progress: 60 }),
});

const REASONS = Object.freeze([
  "ok", "wrong_state", "wrong_unitary", "wrong_distribution", "wrong_outcome",
  "has_measurement", "wrong_qubit_count", "forbidden_gate", "too_many_gates",
  "invalid_circuit", "build_error", "no_circuit", "timeout", "runtime_error", "unsupported_gate",
]);

const GRADER_VERSION = "2026-12-10.1";

module.exports = {
  MODULES, MODULE_IDS, LESSON_ID_RE, FRAMEWORKS, BACKEND_IDS, CORE_BASIS, LIMITS, REASONS, GRADER_VERSION,
};
