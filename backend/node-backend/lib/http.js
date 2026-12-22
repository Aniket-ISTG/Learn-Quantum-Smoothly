const { CircuitError, toErrorBody } = require("../circuit/errors");

const CODES = Object.freeze({
  INVALID_JSON: "INVALID_JSON",
  INVALID_REQUEST: "INVALID_REQUEST",
  UNAUTHORIZED: "UNAUTHORIZED",
  AUTH_UNAVAILABLE: "AUTH_UNAVAILABLE",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  BACKEND_UNAVAILABLE: "BACKEND_UNAVAILABLE",
  UNSUPPORTED_GATE: "UNSUPPORTED_GATE",
  UNSUPPORTED_QASM: "UNSUPPORTED_QASM",
  INVALID_QASM: "INVALID_QASM",
  DEVICE_NOT_ALLOWED: "DEVICE_NOT_ALLOWED",
  TOO_MANY_QUBITS: "TOO_MANY_QUBITS",
  RATE_LIMITED: "RATE_LIMITED",
  EXECUTOR_BUSY: "EXECUTOR_BUSY",
  QUOTA_EXCEEDED: "QUOTA_EXCEEDED",
  INTERNAL: "INTERNAL",
  EXECUTOR_ERROR: "EXECUTOR_ERROR",
  BACKEND_ERROR: "BACKEND_ERROR",
  DATA_ERROR: "DATA_ERROR",
  EXECUTOR_NOT_CONFIGURED: "EXECUTOR_NOT_CONFIGURED",
  EXECUTOR_UNAVAILABLE: "EXECUTOR_UNAVAILABLE",
  DATA_NOT_CONFIGURED: "DATA_NOT_CONFIGURED",
  TIMEOUT: "TIMEOUT",
});

const STATUS = Object.freeze({
  INVALID_JSON: 400,
  INVALID_REQUEST: 400,
  UNAUTHORIZED: 401,
  AUTH_UNAVAILABLE: 503,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  BACKEND_UNAVAILABLE: 409,
  UNSUPPORTED_GATE: 422,
  UNSUPPORTED_QASM: 422,
  INVALID_QASM: 422,
  DEVICE_NOT_ALLOWED: 422,
  TOO_MANY_QUBITS: 422,
  RATE_LIMITED: 429,
  EXECUTOR_BUSY: 429,
  QUOTA_EXCEEDED: 429,
  INTERNAL: 500,
  EXECUTOR_ERROR: 502,
  BACKEND_ERROR: 502,
  DATA_ERROR: 502,
  EXECUTOR_NOT_CONFIGURED: 503,
  EXECUTOR_UNAVAILABLE: 503,
  DATA_NOT_CONFIGURED: 503,
  TIMEOUT: 504,
});

const EXTRA_KEYS = ["line", "col", "wire", "retryAfterS"];
const MAX_BODY_BYTES = 1024 * 1024;

class HttpError extends Error {
  /**
   * @param {string} code one of CODES
   * @param {string} message
   * @param {{line?: number, col?: number, wire?: number, retryAfterS?: number}} [extra]
   */
  constructor(code, message, extra) {
    super(message);
    this.name = "HttpError";
    this.code = code;
    this.status = STATUS[code] ?? 500;
    this.extra = {};
    for (const k of EXTRA_KEYS) {
      if (extra && extra[k] !== undefined) this.extra[k] = extra[k];
    }
  }
}

/** FRONTEND_ORIGIN may list several origins, comma-separated (e.g. localhost and a LAN address). */
function allowedOrigins() {
  return (process.env.FRONTEND_ORIGIN || "http://localhost:3000")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, "")) // an origin never ends in "/"
    .filter(Boolean);
}

/**
 * Read at call time, never at module load. Echoes the request's Origin when it is in the allowed
 * list; otherwise the first allowed origin, so unknown origins still fail the browser's CORS check.
 */
function corsHeaders(req) {
  const list = allowedOrigins();
  const origin = req && req.headers ? req.headers.origin : undefined;
  return {
    "Access-Control-Allow-Origin": origin && list.includes(origin) ? origin : list[0],
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function sendJson(res, status, body) {
  if (res.headersSent) return;
  res.writeHead(status, {
    ...corsHeaders(res.req),
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(JSON.stringify(body));
}

/** Map any thrown value to a JSON error response. Unknown errors are logged, never echoed. */
function sendError(res, err) {
  if (err instanceof HttpError) {
    return sendJson(res, err.status, { error: err.message, code: err.code, ...err.extra });
  }
  if (err instanceof CircuitError) {
    return sendJson(res, err.status, toErrorBody(err));
  }
  console.error("Unhandled error:", err);
  return sendJson(res, 500, { error: "Internal server error.", code: CODES.INTERNAL });
}

/**
 * Read and parse a JSON body. Empty body gives {}.
 * @param {import("node:http").IncomingMessage} req
 * @param {number} [maxBytes] default 1 MB
 */
async function readJson(req, maxBytes = MAX_BODY_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      throw new HttpError(CODES.INVALID_REQUEST, "Request body is too large.");
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (text.trim() === "") return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(CODES.INVALID_JSON, "Request body is not valid JSON.");
  }
}

module.exports = { HttpError, CODES, STATUS, readJson, sendJson, sendError, corsHeaders };
