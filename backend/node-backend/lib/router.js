const { HttpError, CODES, readJson, sendJson, sendError, corsHeaders } = require("./http");

/** @typedef {import("./types").Route} Route */

function splitPath(p) {
  return p.split("/").filter(Boolean);
}

/**
 * Match `/a/:id/b` style paths. Returns {route, params} or null.
 * @param {Route[]} routes
 * @param {string} method
 * @param {string} pathname
 */
function matchRoute(routes, method, pathname) {
  const parts = splitPath(pathname);
  for (const route of routes) {
    if (route.method !== method) continue;
    const pat = splitPath(route.path);
    if (pat.length !== parts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < pat.length; i++) {
      if (pat[i].startsWith(":")) {
        let v;
        try {
          v = decodeURIComponent(parts[i]);
        } catch {
          ok = false;
          break;
        }
        params[pat[i].slice(1)] = v;
      } else if (pat[i] !== parts[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { route, params };
  }
  return null;
}

// Separate bounded maps so anonymous (IP) key floods cannot evict or reset user counters.
const userBuckets = new Map();
const anonBuckets = new Map();
const MAX_BUCKETS = 10000;

/**
 * Fixed one-minute window counter. Never clears live counters: when a map is
 * full of unexpired keys, new keys are refused instead.
 * @param {string} key
 * @param {number} perMinute
 * @returns {{ok: boolean, retryAfterS: number}}
 */
function rateLimit(key, perMinute) {
  const now = Date.now();
  const buckets = key.startsWith("u:") ? userBuckets : anonBuckets;
  let b = buckets.get(key);
  if (!b || now >= b.resetAt) {
    if (!b && buckets.size >= MAX_BUCKETS) {
      for (const [k, v] of buckets) if (now >= v.resetAt) buckets.delete(k);
      if (buckets.size >= MAX_BUCKETS) return { ok: false, retryAfterS: 60 };
    }
    b = { count: 0, resetAt: now + 60000 };
    buckets.set(key, b);
  }
  if (b.count >= perMinute) {
    return { ok: false, retryAfterS: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) };
  }
  b.count++;
  return { ok: true, retryAfterS: 0 };
}

function clientIp(req) {
  if (process.env.TRUST_PROXY === "1") {
    // Proxies append to X-Forwarded-For, so the leftmost entries are client-controlled.
    // Take the entry N from the right, N = number of trusted proxy hops (default 1).
    const xff = req.headers["x-forwarded-for"];
    const parts = (Array.isArray(xff) ? xff.join(",") : xff || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    const hops = Math.max(1, parseInt(process.env.TRUST_PROXY_HOPS || "1", 10) || 1);
    const ip = parts[parts.length - hops];
    if (ip) return ip;
  }
  return req.socket?.remoteAddress || "unknown";
}

// Failed-auth throttle: per IP, bounded, fixed one-minute window.
const AUTH_FAIL_LIMIT = 30;
const authFails = new Map();

function resetAuthFailures() {
  authFails.clear();
}

function authFailBlocked(ip, now) {
  const b = authFails.get(ip);
  return !!b && now < b.resetAt && b.count >= AUTH_FAIL_LIMIT;
}

function recordAuthFailure(ip, now) {
  let b = authFails.get(ip);
  if (!b || now >= b.resetAt) {
    if (!b && authFails.size >= MAX_BUCKETS) {
      for (const [k, v] of authFails) if (now >= v.resetAt) authFails.delete(k);
      if (authFails.size >= MAX_BUCKETS) return;
    }
    b = { count: 0, resetAt: now + 60000 };
    authFails.set(ip, b);
  }
  b.count++;
}

/** @param {import("./types").RouteCtx} ctx */
function requireStore(ctx) {
  const store = ctx.deps && ctx.deps.store;
  if (!store) {
    throw new HttpError(CODES.DATA_NOT_CONFIGURED, "Data storage is not configured.");
  }
  return store;
}

/**
 * @param {Route[]} routes
 * @param {import("./types").Deps} deps
 * @returns {(req: any, res: any) => Promise<boolean>} true when the request was handled
 */
function createRouter(routes, deps) {
  return async function handle(req, res) {
    let url;
    try {
      url = new URL(req.url || "/", "http://localhost");
    } catch {
      return false;
    }
    const method = req.method || "GET";

    if (method === "OPTIONS") {
      const known = routes.some((r) => matchRoute([r], r.method, url.pathname));
      if (!known) return false;
      res.writeHead(204, corsHeaders(req));
      res.end();
      return true;
    }

    const m = matchRoute(routes, method, url.pathname);
    if (!m) return false;
    const { route, params } = m;

    try {
      let user = null;
      const auth = route.auth || "none";
      if (auth === "user" || auth === "instructor") {
        if (!deps || typeof deps.authenticate !== "function") {
          throw new HttpError(CODES.DATA_NOT_CONFIGURED, "Authentication is not configured.");
        }
        const ip = clientIp(req);
        const hasBearer = /^Bearer\s/i.test(String(req.headers.authorization || ""));
        if (hasBearer && authFailBlocked(ip, Date.now())) {
          throw new HttpError(CODES.RATE_LIMITED, "Too many failed sign-in attempts. Try again shortly.", {
            retryAfterS: 60,
          });
        }
        try {
          user = await deps.authenticate(req, deps);
        } catch (err) {
          if (err instanceof HttpError && err.code === CODES.UNAUTHORIZED) recordAuthFailure(ip, Date.now());
          throw err;
        }
        if (!user) {
          if (hasBearer) recordAuthFailure(ip, Date.now());
          throw new HttpError(CODES.UNAUTHORIZED, "Sign in required.");
        }
        if (auth === "instructor" && user.role !== "instructor") {
          throw new HttpError(CODES.FORBIDDEN, "Instructor access required.");
        }
      }

      if (route.rate) {
        const who = user ? `u:${user.id}` : `ip:${clientIp(req)}`;
        const r = rateLimit(`${who}|${route.method} ${route.path}`, route.rate);
        if (!r.ok) {
          throw new HttpError(CODES.RATE_LIMITED, "Too many requests. Try again shortly.", {
            retryAfterS: r.retryAfterS,
          });
        }
      }

      let body;
      if (method === "POST" || method === "PUT") body = await readJson(req, route.maxBytes);

      const query = Object.fromEntries(url.searchParams);
      const out = await route.handler({ req, params, query, body, user, deps });
      if (out) {
        if (!res.headersSent) sendJson(res, out.status ?? 200, out.body ?? {});
      } else if (!res.headersSent && !res.writableEnded) {
        console.error(`Handler returned nothing and wrote nothing: ${route.method} ${route.path}`);
        sendError(res, new Error("handler produced no response"));
      }
    } catch (err) {
      sendError(res, err);
    }
    return true;
  };
}

module.exports = { matchRoute, createRouter, rateLimit, requireStore, resetAuthFailures };
