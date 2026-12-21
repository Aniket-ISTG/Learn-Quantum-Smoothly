/**
 * Streak and daily goal. Pure: no I/O, `now` is injected.
 * Rules: .ccgu/plan/backend.md "Personalization rules" (Streak).
 */
const DAY_MS = 86400000;
const fmtCache = new Map();

function formatter(timeZone) {
  let f = fmtCache.get(timeZone);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    } catch {
      f = formatter("UTC");
    }
    fmtCache.set(timeZone, f);
  }
  return f;
}

/** Local calendar day `YYYY-MM-DD` of an instant in a timezone; invalid zone -> UTC; invalid instant -> null. */
function dayKey(iso, timeZone = "UTC") {
  if (typeof iso !== "string" && typeof iso !== "number" && !(iso instanceof Date)) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  const parts = formatter(typeof timeZone === "string" && timeZone ? timeZone : "UTC").formatToParts(new Date(t));
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const dayNum = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
};

const isoOf = (v) => {
  if (typeof v !== "string" && !(v instanceof Date)) return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

/**
 * One unit per lesson completed, quiz attempt, passed submission, completed practice set.
 * @returns {{at: string}[]} sorted by time
 */
function activityUnits({ lessons, quizAttempts, submissions, practiceSets } = {}) {
  const arr = (x) => (Array.isArray(x) ? x.filter((r) => r && typeof r === "object") : []);
  const out = [];
  const push = (v) => {
    const at = isoOf(v);
    if (at) out.push({ at });
  };
  for (const r of arr(lessons)) push(r.completedAt);
  for (const r of arr(quizAttempts)) push(r.createdAt);
  for (const r of arr(submissions)) if (r.passed === true) push(r.createdAt);
  for (const r of arr(practiceSets)) push(r.completedAt);
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/**
 * @param {{at: string}[]} units
 * @param {{timeZone?: string, now?: Date | number | string, dailyGoal?: number}} [opts]
 */
function streakInfo(units, { timeZone = "UTC", now = new Date(), dailyGoal = 1 } = {}) {
  const today = dayKey(now, timeZone) || dayKey(new Date(), timeZone);
  const todayN = dayNum(today);
  const counts = new Map();
  for (const u of Array.isArray(units) ? units : []) {
    const k = u && dayKey(u.at, timeZone);
    if (k) counts.set(k, (counts.get(k) || 0) + 1);
  }
  const days = [...counts.keys()].map(dayNum).sort((a, b) => a - b);

  // Runs of consecutive days, oldest first.
  const runs = [];
  for (const d of days) {
    const last = runs[runs.length - 1];
    if (last && d === last.end + 1) last.end = d;
    else if (!last || d > last.end) runs.push({ start: d, end: d });
  }
  const best = runs.reduce((m, r) => Math.max(m, r.end - r.start + 1), 0);
  const lastRun = runs[runs.length - 1];
  const lastActive = lastRun ? lastRun.end : null;
  const alive = lastActive !== null && lastActive >= todayN - 1;
  const current = alive ? lastRun.end - lastRun.start + 1 : 0;
  const previous = !alive && lastRun ? lastRun.end - lastRun.start + 1 : 0;
  const brokenYesterday = !alive && lastActive === todayN - 2 && previous >= 2;
  const done = counts.get(today) || 0;
  const target = Number.isFinite(dailyGoal) && dailyGoal > 0 ? Math.floor(dailyGoal) : 1;
  const lastKey = lastActive === null ? null : new Date(lastActive * DAY_MS).toISOString().slice(0, 10);

  return {
    current, best, previous,
    todayDone: done > 0,
    brokenYesterday,
    lastActiveDay: lastKey,
    daily: { target, done, met: done >= target },
  };
}

module.exports = { dayKey, activityUnits, streakInfo };
