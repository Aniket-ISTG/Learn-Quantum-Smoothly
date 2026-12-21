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
/** @typedef {"ok"|"wrong_state"|"wrong_unitary"|"wrong_distribution"|"wrong_outcome"|"has_measurement"|"wrong_qubit_count"|"forbidden_gate"|"too_many_gates"|"invalid_circuit"|"build_error"|"no_circuit"|"timeout"|"runtime_error"|"unsupported_gate"|"oracle_modified"|"wrong_value"} Reason */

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

// ---- Run 04 typedefs. Shapes: .ccgu/contracts.md "Backend · Run 04 additions". ----

/** @typedef {string} ConceptId one of the 30 ids in content/concepts.js, matches CONCEPT_ID_RE */
/** @typedef {string} QuestionKey `${quizId}/${questionId}`, matches QUESTION_KEY_RE */
/** @typedef {string} DayKey "YYYY-MM-DD" in the learner's timezone */
/** @typedef {{conceptId: ConceptId, box: 0|1|2|3, dueAt: string | null}} ReviewUpdate */
/** @typedef {{id: ConceptId, title: string, summary: string, moduleId: ModuleId, lessonIds: LessonId[], prereqs: ConceptId[]}} ConceptInfo */
/** @typedef {{concepts: ConceptInfo[], lessons: {id: LessonId, moduleId: ModuleId, title: string}[]}} ConceptsResponse */
/** @typedef {{id: ConceptId, title: string, moduleId: ModuleId, lessonIds: LessonId[], prereqs: ConceptId[], status: "not-started"|"learning"|"weak"|"mastered", mastery: number | null, box: 0|1|2|3, dueAt: string | null, evidence: {correct: number, total: number}}} SkillNode */
/** @typedef {{concepts: SkillNode[], edges: {from: ConceptId, to: ConceptId}[], modules: {moduleId: ModuleId, title: string}[]}} SkillMapResponse */
/** @typedef {{conceptId: ConceptId, title: string, moduleId: ModuleId, lessonId: LessonId, box: 1|2|3, dueAt: string, lapses: number}} ReviewItem */
/** @typedef {{due: ReviewItem[], upcoming: ReviewItem[], counts: {due: number, upcoming: number}}} ReviewsResponse */
/** @typedef {{key: QuestionKey, quizId: ModuleId, questionId: string, concepts: ConceptId[], type: "single"|"multi"|"numeric", prompt: string, choices: {id: string, text: string}[] | null}} PracticeItem */
/** @typedef {{id: string, source: "mistakes"|"review", conceptIds: ConceptId[], items: PracticeItem[], createdAt: string, completedAt: string | null, score: number | null}} PracticeSet */
/** @typedef {{key: QuestionKey, correct: boolean, explanation: string, concepts: ConceptId[]}} PracticeResult */
/** @typedef {{id: string, source: "mistakes"|"review", conceptIds: ConceptId[], itemCount: number, createdAt: string, completedAt: string | null, score: number | null}} PracticeSetSummary */
/** @typedef {{source: "mistakes", attemptId: string} | {source: "review"}} PracticeCreate */
/** @typedef {{score: number, correct: number, total: number, results: PracticeResult[], review: ReviewUpdate[]}} PracticeAnswerResult */
/** @typedef {{goal: string | null, dailyGoal: number, timezone: string, ketQuiet: boolean, updatedAt: string | null}} Settings */
/** @typedef {Partial<{goal: string | null, dailyGoal: number, timezone: string, ketQuiet: boolean}>} SettingsPatch */
/** @typedef {{id: string, kind: "lesson"|"quiz"|"practice"|"review"|"challenge", ref: string, title: string, conceptIds: ConceptId[], minutes: number, why: string, done: boolean}} PlanItem */
/** @typedef {{id: string, weekStart: DayKey, goal: string | null, summary: string, days: {date: DayKey, items: PlanItem[]}[], source: "ai"|"rules", createdAt: string, followThrough: {done: number, total: number}}} StudyPlan */

/**
 * @typedef {Object} CompanionState
 * @property {{displayName: string | null}} user
 * @property {Settings} settings
 * @property {{current: number, best: number, previous: number, todayDone: boolean, brokenYesterday: boolean, lastActiveDay: DayKey | null}} streak
 * @property {{target: number, done: number, met: boolean}} dailyGoal
 * @property {{dueCount: number, nextDueAt: string | null, due: ReviewItem[]}} reviews
 * @property {{conceptId: ConceptId, title: string, lessonId: LessonId, lapses: number, lastWrongAt: string | null}[]} weakConcepts
 * @property {{type: "lesson"|"quiz"|"challenge"|"practice", id: string, title: string, moduleId: ModuleId | null, at: string} | null} lastActivity
 * @property {{id: string, weekStart: DayKey, today: PlanItem[]} | null} studyPlan
 * @property {string} generatedAt
 */

/**
 * @typedef {Object} GenerateCodeRequest
 * @property {{kind: "task", framework: Framework, text: string} | {kind: "circuit", framework: Framework, circuit: QuirkCircuit}} source
 * @property {{kind: "probabilities", expected: number[], tol?: number}} [check]
 */

/**
 * @typedef {Object} GenerateCodeResponse
 * @property {"verified"|"unverified"|"failed"} status
 * @property {"exporter"|"llm"} source
 * @property {Framework} framework
 * @property {string} code
 * @property {string} explanation
 * @property {number} attempts
 * @property {{ok: boolean, exitCode: number | null, stdout: string, stderr: string, durationMs: number, truncated: boolean, timedOut: boolean} | null} run
 * @property {{passed: boolean, detail: string} | null} check
 * @property {string[]} uncertainty
 * @property {Record<string, string>} versions
 */

/** @typedef {{token: string, kind: "circuit"|"code", title: string | null, path: string, createdAt: string}} ShareSummary */
/** @typedef {ShareSummary & {payload: {circuit: QuirkCircuit} | {framework: Framework, code: string}, ownerName: string | null, mine: boolean}} SharedSnapshot */
/** @typedef {{kind: "circuit", title?: string, circuit: QuirkCircuit} | {kind: "code", title?: string, framework: Framework, code: string}} ShareCreate */
/** @typedef {{id: string, author: {id: string, displayName: string | null}, body: string, anchor: {col: number, wire: number} | null, createdAt: string, mine: boolean, canDelete: boolean}} Comment */
/** @typedef {{id: string, classId: string, kind: "circuit"|"challenge"|"note", title: string, body: string | null, share: ShareSummary | null, challengeId: string | null, author: {id: string, displayName: string | null}, createdAt: string}} ClassPost */
/** @typedef {{kind: "circuit", title: string, body?: string, shareToken: string} | {kind: "challenge", title: string, body?: string, challengeId: string} | {kind: "note", title: string, body: string}} ClassPostCreate */
/** @typedef {{id: string, title: string, role: "owner"|"editor", inviteCode: string | null, memberCount: number, channel: string, createdAt: string, updatedAt: string}} RoomSummary */
/** @typedef {{userId: string, displayName: string | null, role: "owner"|"editor", joinedAt: string}} RoomMember */
/** @typedef {{room: RoomSummary, members: RoomMember[], snapshot: {seq: number, state: string | null, updatedAt: string | null}}} RoomDetail */

/**
 * Learning persistence (lib/stores/learning-supabase.js, lib/stores/learning-memory.js). Same method names in both.
 * @typedef {Object} LearningStore
 * @property {(userId: string) => Promise<Settings>} getSettings
 * @property {(userId: string, patch: SettingsPatch) => Promise<Settings>} upsertSettings
 * @property {(userId: string) => Promise<any[]>} listReviewStates
 * @property {(userId: string, events: any[], states: any[]) => Promise<void>} saveReview
 * @property {(userId: string, opts?: {since?: string, limit?: number}) => Promise<any[]>} listReviewEvents newest first, max 2000
 * @property {(userId: string, sourceId: string) => Promise<any[]>} listEventsBySource
 * @property {(row: object) => Promise<PracticeSet>} createPracticeSet
 * @property {(userId: string, id: string) => Promise<any | null>} getPracticeSet
 * @property {(userId: string, id: string, done: {score: number, results: PracticeResult[]}) => Promise<any | null>} completePracticeSet null when already completed
 * @property {(userId: string, opts: {limit: number, since?: string}) => Promise<any[]>} listPracticeSets
 * @property {(row: object) => Promise<StudyPlan>} insertStudyPlan
 * @property {(userId: string) => Promise<StudyPlan | null>} getLatestStudyPlan
 * @property {(userId: string, opts?: {since?: string}) => Promise<StudyPlan[]>} listStudyPlans
 */

/**
 * Collaboration persistence (lib/stores/collab-supabase.js, lib/stores/collab-memory.js). Same method names in both.
 * @typedef {Object} CollabStore
 * @property {(row: object) => Promise<ShareSummary>} createShare
 * @property {(token: string) => Promise<any | null>} getShareByToken
 * @property {(userId: string) => Promise<ShareSummary[]>} listShares
 * @property {(userId: string) => Promise<number>} countShares
 * @property {(userId: string, token: string) => Promise<boolean>} revokeShare
 * @property {(shareId: string) => Promise<any[]>} listComments
 * @property {(shareId: string) => Promise<number>} countComments
 * @property {(row: object) => Promise<any>} addComment
 * @property {(id: string) => Promise<any | null>} getComment
 * @property {(id: string) => Promise<boolean>} deleteComment
 * @property {(classId: string) => Promise<any[]>} listClassPosts
 * @property {(row: object) => Promise<any>} addClassPost
 * @property {(classId: string, postId: string) => Promise<boolean>} deleteClassPost
 * @property {(userId: string, title: string) => Promise<RoomSummary>} createRoom
 * @property {(userId: string) => Promise<RoomSummary[]>} listRooms
 * @property {(userId: string) => Promise<number>} countOwnedRooms
 * @property {(roomId: string) => Promise<any | null>} getRoom
 * @property {(inviteCode: string) => Promise<any | null>} findRoomByInvite
 * @property {(roomId: string, userId: string, role: "owner"|"editor") => Promise<any>} addRoomMember
 * @property {(roomId: string, userId: string) => Promise<boolean>} removeRoomMember
 * @property {(roomId: string) => Promise<{seq: number, state: Buffer | null, updatedAt: string | null}>} getSnapshot
 * @property {(roomId: string, baseSeq: number, bytes: Buffer) => Promise<number | null>} putSnapshot null on a seq mismatch
 */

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
 * @property {(userIds: string[]) => Promise<Map<string, {lessons: any[], quizAttempts: any[], submissions: any[]}>>} listActivityForUsers batched reads, chunks of 100
 * @property {(day: string, limit: number) => Promise<boolean>} bumpQbraidUsage false once the daily cap is used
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
 * @property {(opts: {system: string, user: string, schemaName: string, schema: object, maxTokens?: number, reasoningEffort?: string, timeoutMs?: number}) => Promise<any>} [generateStructured]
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
  maxGoalChars: 500,
  maxTaskChars: 1000,
  maxGeneratedCodeBytes: 12000,
  maxCommentChars: 2000,
  maxShareBytes: 200000,
  maxSnapshotBytes: 524288,
  maxRoomMembers: 8,
  maxRoomsOwned: 20,
  maxSharesOwned: 500,
  maxCommentsPerShare: 500,
  maxPracticeItems: 8,
  maxValues: 16,
  maxOracleOps: 200,
  rates: Object.freeze({
    run: 20, submit: 10, ai: 10, public: 60, progress: 60,
    social: 30, rooms: 10, snapshot: 120, codegen: 5, plan: 5, practice: 20, settings: 30, companion: 60,
  }),
});

const CONCEPT_ID_RE = /^(?=.{1,48}$)[a-z0-9]+(-[a-z0-9]+)*$/;
const QUESTION_KEY_RE = /^(?=.{1,80}$)(qubits|gates|superposition|entanglement|measurement|deutsch-jozsa|bernstein-vazirani|grover|qft|qpe|qaoa|vqe)\/[A-Za-z0-9_-]{1,32}$/;
const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INVITE_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;
const REVIEW_INTERVAL_DAYS = Object.freeze({ 1: 1, 2: 3, 3: 7 });
const ENTRIES = Object.freeze(["build", "values"]);
const CHECK_TYPES = Object.freeze(["state", "unitary", "distribution", "outcome", "expected_cut", "energy"]);

const REASONS = Object.freeze([
  "ok", "wrong_state", "wrong_unitary", "wrong_distribution", "wrong_outcome",
  "has_measurement", "wrong_qubit_count", "forbidden_gate", "too_many_gates",
  "invalid_circuit", "build_error", "no_circuit", "timeout", "runtime_error", "unsupported_gate",
  "oracle_modified", "wrong_value",
]);

const GRADER_VERSION = "2026-12-11.1";

module.exports = {
  MODULES, MODULE_IDS, LESSON_ID_RE, FRAMEWORKS, BACKEND_IDS, CORE_BASIS, LIMITS, REASONS, GRADER_VERSION,
  CONCEPT_ID_RE, QUESTION_KEY_RE, SHARE_TOKEN_RE, UUID_RE, INVITE_CODE_RE, REVIEW_INTERVAL_DAYS, ENTRIES, CHECK_TYPES,
};
