const crypto = require("node:crypto");
const { HttpError, CODES } = require("./http");

const CACHE_TTL_MS = 60 * 1000;
const CACHE_MAX = 1000;
/** @type {Map<string, {user: import("./types").AuthUser, until: number}>} */
const cache = new Map();

function clearAuthCache() {
  cache.clear();
}

/** exp claim (ms) from an unverified JWT payload, or null. Supabase already verified the token. */
function tokenExpMs(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * Resolve the caller from `Authorization: Bearer <jwt>`.
 * @param {import("node:http").IncomingMessage} req
 * @param {import("./types").Deps} deps
 * @returns {Promise<import("./types").AuthUser | null>} null when no header
 */
async function authenticate(req, deps) {
  if (!deps || !deps.supabase) {
    throw new HttpError(CODES.DATA_NOT_CONFIGURED, "Data service is not configured.");
  }
  const header = req.headers && req.headers.authorization;
  if (!header) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(header);
  if (!m) throw new HttpError(CODES.UNAUTHORIZED, "Invalid authorization header.");
  const token = m[1];

  const key = crypto.createHash("sha256").update(token).digest("hex");
  const now = Date.now();
  const hit = cache.get(key);
  if (hit) {
    if (hit.until > now) return hit.user;
    cache.delete(key);
  }

  let res;
  try {
    res = await deps.supabase.auth.getUser(token);
  } catch (err) {
    console.error("auth.getUser failed:", err && err.name);
    throw new HttpError(CODES.UNAUTHORIZED, "Invalid or expired token.");
  }
  const u = res && res.data && res.data.user;
  if (!res || res.error || !u) throw new HttpError(CODES.UNAUTHORIZED, "Invalid or expired token.");

  const profile = deps.store ? await deps.store.getProfile(u.id) : null;
  /** @type {import("./types").AuthUser} */
  const user = {
    id: u.id,
    email: u.email ?? (profile && profile.email) ?? null,
    displayName: (profile && profile.displayName) ?? null,
    role: profile && profile.role === "instructor" ? "instructor" : "learner",
  };

  const exp = tokenExpMs(token);
  const until = Math.min(now + CACHE_TTL_MS, exp ?? Infinity);
  if (until > now) {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(key, { user, until });
  }
  return user;
}

module.exports = { authenticate, clearAuthCache };
