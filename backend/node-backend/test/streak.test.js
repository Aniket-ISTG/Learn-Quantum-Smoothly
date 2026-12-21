const test = require("node:test");
const assert = require("node:assert/strict");
const { dayKey, activityUnits, streakInfo } = require("../lib/streak");

const u = (...isos) => isos.map((at) => ({ at }));
const opts = (o) => ({ timeZone: "UTC", now: "2026-12-10T12:00:00Z", dailyGoal: 2, ...o });

test("dayKey differs between UTC and Asia/Kolkata at the boundary", () => {
  const iso = "2026-12-10T20:00:00Z"; // 01:30 on the 11th in Kolkata
  assert.equal(dayKey(iso, "UTC"), "2026-12-10");
  assert.equal(dayKey(iso, "Asia/Kolkata"), "2026-12-11");
  assert.equal(dayKey("nope", "UTC"), null);
});

test("invalid timezone falls back to UTC", () => {
  assert.equal(dayKey("2026-12-10T20:00:00Z", "Not/AZone"), "2026-12-10");
  const s = streakInfo(u("2026-12-10T01:00:00Z"), opts({ timeZone: "Not/AZone" }));
  assert.equal(s.current, 1);
});

test("activityUnits collects lessons, quizzes, passed submissions, completed sets", () => {
  const units = activityUnits({
    lessons: [{ completedAt: "2026-12-01T00:00:00Z" }, { completedAt: null }],
    quizAttempts: [{ createdAt: "2026-12-02T00:00:00Z" }],
    submissions: [{ passed: true, createdAt: "2026-12-03T00:00:00Z" }, { passed: false, createdAt: "2026-12-04T00:00:00Z" }],
    practiceSets: [{ completedAt: "2026-12-05T00:00:00Z" }, { completedAt: null }],
  });
  assert.deepEqual(units.map((x) => x.at), [
    "2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z", "2026-12-03T00:00:00.000Z", "2026-12-05T00:00:00.000Z",
  ]);
  assert.deepEqual(activityUnits({}), []);
});

test("today not yet active keeps yesterday's streak", () => {
  const s = streakInfo(u("2026-12-08T05:00:00Z", "2026-12-09T05:00:00Z"), opts());
  assert.equal(s.current, 2);
  assert.equal(s.todayDone, false);
  assert.equal(s.brokenYesterday, false);
  assert.equal(s.lastActiveDay, "2026-12-09");
  assert.deepEqual(s.daily, { target: 2, done: 0, met: false });
});

test("today active extends streak and counts daily goal", () => {
  const s = streakInfo(u("2026-12-09T05:00:00Z", "2026-12-10T01:00:00Z", "2026-12-10T02:00:00Z"), opts());
  assert.equal(s.current, 2);
  assert.equal(s.best, 2);
  assert.equal(s.todayDone, true);
  assert.deepEqual(s.daily, { target: 2, done: 2, met: true });
});

test("broken streak reports previous", () => {
  const s = streakInfo(u("2026-12-06T05:00:00Z", "2026-12-07T05:00:00Z", "2026-12-08T05:00:00Z"), opts());
  assert.equal(s.current, 0);
  assert.equal(s.previous, 3);
  assert.equal(s.brokenYesterday, true);
  assert.equal(s.best, 3);
});

test("a one-day run is not reported as broken; long gaps are not brokenYesterday", () => {
  assert.equal(streakInfo(u("2026-12-08T05:00:00Z"), opts()).brokenYesterday, false);
  assert.equal(streakInfo(u("2026-12-01T05:00:00Z", "2026-12-02T05:00:00Z"), opts()).brokenYesterday, false);
});

test("timezone moves a unit to the next day", () => {
  const units = u("2026-12-09T20:00:00Z"); // 10th in Kolkata
  assert.equal(streakInfo(units, opts()).todayDone, false);
  assert.equal(streakInfo(units, opts({ timeZone: "Asia/Kolkata" })).todayDone, true);
});

test("empty input", () => {
  const s = streakInfo([], opts());
  assert.deepEqual(s, { current: 0, best: 0, previous: 0, todayDone: false, brokenYesterday: false, lastActiveDay: null, daily: { target: 2, done: 0, met: false } });
});
