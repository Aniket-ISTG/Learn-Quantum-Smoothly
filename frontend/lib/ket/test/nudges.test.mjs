import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  NUDGE_COOLDOWN_MS,
  KEY_REPEAT_MS,
  INITIAL_NUDGE_STATE,
  evaluate,
} from "../nudges.ts";

const T0 = 1_700_000_000_000;
const open = { quiet: false, panelOpen: false };
const stamp = (event, at = T0, pathname = "/lab") => ({ event, at, pathname });

const other = { type: "goal-met", target: 3, day: "2026-12-11" };

/** Shared checks for every rule. `make(i)` builds a distinct-key event. */
function ruleSuite({ name, rule, path, make, key, mood, text, actions }) {
  describe(name, () => {
    test("trigger produces the nudge with its key and mood", () => {
      const { nudge, state } = evaluate(INITIAL_NUDGE_STATE, stamp(make(0), T0, path), open);
      assert.ok(nudge, "nudge expected");
      assert.equal(nudge.rule, rule);
      assert.equal(nudge.key, key);
      assert.equal(nudge.mood, mood);
      assert.equal(nudge.at, T0);
      assert.match(nudge.text, text);
      assert.deepEqual(
        nudge.actions.map((a) => a.label),
        actions,
      );
      assert.equal(state.lastShownAt, T0);
      assert.equal(state.lastByKey[key], T0);
    });

    test("a second trigger inside 3 min is dropped", () => {
      const first = evaluate(INITIAL_NUDGE_STATE, stamp(make(0), T0, path), open);
      const second = evaluate(
        first.state,
        stamp(make(1), T0 + NUDGE_COOLDOWN_MS - 1, path),
        open,
      );
      assert.equal(second.nudge, null);
      assert.equal(second.state.lastShownAt, T0);
    });

    test("after 3 min it shows", () => {
      const first = evaluate(INITIAL_NUDGE_STATE, stamp(make(0), T0, path), open);
      const later = evaluate(
        first.state,
        stamp(make(1), T0 + NUDGE_COOLDOWN_MS, path),
        open,
      );
      assert.ok(later.nudge);
      assert.equal(later.nudge.rule, rule);
    });

    test("quiet suppresses it", () => {
      const r = evaluate(INITIAL_NUDGE_STATE, stamp(make(0), T0, path), { quiet: true, panelOpen: false });
      assert.equal(r.nudge, null);
      assert.equal(r.state.lastShownAt, null);
    });
  });
}

ruleSuite({
  name: "simulate-error",
  rule: "simulate-error",
  path: "/lab",
  make: (i) => ({ type: "simulate-error", code: "BAD_GATE", message: "Gate is too wide.", col: 3 + i, wire: 1 }),
  key: "sim:BAD_GATE:3:1",
  mood: "concerned",
  text: /column 3: Gate is too wide\. I can look at it with you\./,
  actions: ["Explain"],
});

ruleSuite({
  name: "measured-wire",
  rule: "measured-wire",
  path: "/lab",
  make: (i) => ({ type: "simulate-error", code: "MEASURED_REMIX", message: "x", col: 2 + i, wire: 0 }),
  key: "mw:2:0",
  mood: "concerned",
  text: /^q0 is already measured when column 2 acts on it\. Move that gate before the measurement or onto another wire\.$/,
  actions: ["Why?"],
});

ruleSuite({
  name: "code-run-failed",
  rule: "code-run-failed",
  path: "/code",
  make: (i) => ({ type: "code-run-failed", framework: "qiskit", errorType: "NameError", line: 7 + i }),
  key: "run:NameError:7",
  mood: "concerned",
  text: /^NameError on line 7\. Want me to debug it\?$/,
  actions: ["Debug"],
});

describe("check-wrong-twice", () => {
  const wrong = (k, at) => stamp({ type: "check-wrong", questionKey: k }, at, "/learn/x");
  const primed = () => evaluate(INITIAL_NUDGE_STATE, wrong("q1", T0 - 1000), open).state;

  test("second miss produces the nudge with its key and mood", () => {
    const { nudge } = evaluate(primed(), wrong("q1", T0), open);
    assert.ok(nudge);
    assert.equal(nudge.rule, "check-wrong-twice");
    assert.equal(nudge.key, "qw:q1");
    assert.equal(nudge.mood, "listening");
    assert.equal(nudge.text, "Second miss on this question. I can give a hint without the answer.");
    assert.deepEqual(nudge.actions.map((x) => x.label), ["Hint"]);
    assert.equal(nudge.actions[0].action.mode, "chat");
  });

  test("a second trigger inside 3 min is dropped", () => {
    const first = evaluate(primed(), wrong("q1", T0), open);
    const p2 = evaluate(first.state, wrong("q2", T0 + 1000), open).state;
    const r = evaluate(p2, wrong("q2", T0 + NUDGE_COOLDOWN_MS - 1), open);
    assert.equal(r.nudge, null);
  });

  test("after 3 min it shows", () => {
    const first = evaluate(primed(), wrong("q1", T0), open);
    const p2 = evaluate(first.state, wrong("q2", T0 + 1000), open).state;
    const r = evaluate(p2, wrong("q2", T0 + NUDGE_COOLDOWN_MS), open);
    assert.ok(r.nudge);
  });

  test("quiet suppresses it", () => {
    const r = evaluate(primed(), wrong("q1", T0), { quiet: true, panelOpen: false });
    assert.equal(r.nudge, null);
  });
});

describe("check-wrong-twice counting", () => {
  const wrong = (k, at) => stamp({ type: "check-wrong", questionKey: k }, at, "/learn/x");

  test("first miss counts, no nudge", () => {
    const r = evaluate(INITIAL_NUDGE_STATE, wrong("q1", T0), open);
    assert.equal(r.nudge, null);
    assert.equal(r.state.wrongCounts.q1, 1);
  });

  test("second miss on the same key nudges", () => {
    const a = evaluate(INITIAL_NUDGE_STATE, wrong("q1", T0), open);
    const b = evaluate(a.state, wrong("q1", T0 + 1000), open);
    assert.ok(b.nudge);
    assert.equal(b.state.wrongCounts.q1, 2);
  });

  test("counts are per key", () => {
    const a = evaluate(INITIAL_NUDGE_STATE, wrong("q1", T0), open);
    const b = evaluate(a.state, wrong("q2", T0 + 1000), open);
    assert.equal(b.nudge, null);
    assert.equal(b.state.wrongCounts.q1, 1);
    assert.equal(b.state.wrongCounts.q2, 1);
  });

  test("counters still update while quiet, so the second miss after quiet ends nudges", () => {
    const quiet = { quiet: true, panelOpen: false };
    const a = evaluate(INITIAL_NUDGE_STATE, wrong("q1", T0), quiet);
    const b = evaluate(a.state, wrong("q1", T0 + 1000), quiet);
    assert.equal(b.nudge, null);
    assert.equal(b.state.wrongCounts.q1, 2);
    const c = evaluate(b.state, wrong("q1", T0 + 2000), open);
    assert.ok(c.nudge);
  });

  test("a miss held back by the cooldown still nudges on the next miss", () => {
    const shown = evaluate(INITIAL_NUDGE_STATE, stamp(other, T0, "/dashboard"), open);
    const a = evaluate(shown.state, wrong("q1", T0 + 1000), open);
    const b = evaluate(a.state, wrong("q1", T0 + 2000), open);
    assert.equal(b.nudge, null);
    const c = evaluate(b.state, wrong("q1", T0 + NUDGE_COOLDOWN_MS + 5000), open);
    assert.ok(c.nudge);
  });
});

ruleSuite({
  name: "challenge-failed",
  rule: "challenge-failed",
  path: "/challenges/c1",
  make: (i) => ({ type: "challenge-failed", challengeId: "c1", reason: "wrong_" + (i === 0 ? "state" : "other"), reasonText: "The output state differs." }),
  key: "ch:c1:wrong_state",
  mood: "concerned",
  text: /^The output state differs\. I can explain what the grader checks, without the solution\.$/,
  actions: ["Ask Ket"],
});

ruleSuite({
  name: "lesson-finished",
  rule: "lesson-finished",
  path: "/learn/a",
  make: (i) => ({ type: "lesson-finished", lessonId: "l" + (i === 0 ? "1" : "2"), title: "Superposition" }),
  key: "lf:l1",
  mood: "celebrating",
  text: /^Lesson done: Superposition\.$/,
  actions: ["Open my plan"],
});

ruleSuite({
  name: "goal-met",
  rule: "goal-met",
  path: "/dashboard",
  make: (i) => ({ type: "goal-met", target: 3, day: i === 0 ? "2026-12-11" : "2026-12-12" }),
  key: "gm:2026-12-11",
  mood: "celebrating",
  text: /^Daily goal met: 3 of 3\.$/,
  actions: [],
});

ruleSuite({
  name: "review-due",
  rule: "review-due",
  path: "/dashboard",
  make: (i) => ({ type: "review-due", count: 2, day: i === 0 ? "2026-12-11" : "2026-12-12" }),
  key: "rd:2026-12-11",
  mood: "idle",
  text: /^2 concepts due for review today\.$/,
  actions: ["Review now"],
});

ruleSuite({
  name: "streak-broken",
  rule: "streak-broken",
  path: "/dashboard",
  make: (i) => ({ type: "streak-broken", previous: 5, day: i === 0 ? "2026-12-11" : "2026-12-12" }),
  key: "sb:2026-12-11",
  mood: "concerned",
  text: /^Your 5-day streak ended yesterday\. One lesson today starts a new one\.$/,
  actions: ["Pick a lesson"],
});

describe("actions", () => {
  test("simulate-error opens explain", () => {
    const { nudge } = evaluate(
      INITIAL_NUDGE_STATE,
      stamp({ type: "simulate-error", code: "E", message: "m", col: 1, wire: 0 }),
      open,
    );
    assert.equal(nudge.actions[0].action.kind, "open");
    assert.equal(nudge.actions[0].action.mode, "explain");
  });

  test("code-run-failed opens debug", () => {
    const { nudge } = evaluate(
      INITIAL_NUDGE_STATE,
      stamp({ type: "code-run-failed", framework: "qiskit", errorType: null, line: null }, T0, "/code"),
      open,
    );
    assert.equal(nudge.actions[0].action.mode, "debug");
    assert.equal(nudge.text, "Your run failed. Want me to debug it?");
    assert.equal(nudge.key, "run:null:null");
  });

  test("link actions", () => {
    const lf = evaluate(INITIAL_NUDGE_STATE, stamp({ type: "lesson-finished", lessonId: "a", title: "A" }, T0, "/learn/a"), open);
    assert.deepEqual(lf.nudge.actions[0].action, { kind: "link", href: "/plan" });
    const rd = evaluate(INITIAL_NUDGE_STATE, stamp({ type: "review-due", count: 1, day: "d" }, T0, "/dashboard"), open);
    assert.deepEqual(rd.nudge.actions[0].action, { kind: "link", href: "/dashboard#reviews" });
    assert.equal(rd.nudge.text, "1 concept due for review today.");
    const sb = evaluate(INITIAL_NUDGE_STATE, stamp({ type: "streak-broken", previous: 2, day: "d" }, T0, "/dashboard"), open);
    assert.equal(sb.nudge.actions[0].action.mode, "today");
  });

  test("copy has no exclamation mark", () => {
    const events = [
      { type: "simulate-error", code: "E", message: "m", col: 1, wire: 0 },
      { type: "lesson-finished", lessonId: "a", title: "A" },
      { type: "goal-met", target: 1, day: "d" },
    ];
    for (const e of events) {
      const { nudge } = evaluate(INITIAL_NUDGE_STATE, stamp(e), open);
      assert.ok(!nudge.text.includes("!"));
    }
  });
});

describe("global rules", () => {
  const sim = { type: "simulate-error", code: "E", message: "m", col: 1, wire: 0 };

  test("panel open suppresses", () => {
    const r = evaluate(INITIAL_NUDGE_STATE, stamp(sim), { quiet: false, panelOpen: true });
    assert.equal(r.nudge, null);
  });

  test("quiet wins over panel open and a free cooldown", () => {
    const r = evaluate(INITIAL_NUDGE_STATE, stamp(sim), { quiet: true, panelOpen: true });
    assert.equal(r.nudge, null);
  });

  test("same key inside 30 min is dropped, after 30 min it shows", () => {
    const a = evaluate(INITIAL_NUDGE_STATE, stamp(sim, T0), open);
    const b = evaluate(a.state, stamp(sim, T0 + KEY_REPEAT_MS - 1), open);
    assert.equal(b.nudge, null);
    const c = evaluate(a.state, stamp(sim, T0 + KEY_REPEAT_MS), open);
    assert.ok(c.nudge);
  });

  test("a dropped nudge is not queued", () => {
    const a = evaluate(INITIAL_NUDGE_STATE, stamp(other, T0, "/dashboard"), open);
    const b = evaluate(a.state, stamp(sim, T0 + 1000), open);
    assert.equal(b.nudge, null);
    assert.equal(b.state.lastByKey["sim:E:1:0"], undefined);
  });

  test("per-day keys fire once a day, even after 30 min", () => {
    const ev = { type: "review-due", count: 1, day: "2026-12-11" };
    const a = evaluate(INITIAL_NUDGE_STATE, stamp(ev, T0, "/dashboard"), open);
    assert.ok(a.nudge);
    const b = evaluate(a.state, stamp(ev, T0 + KEY_REPEAT_MS * 2, "/dashboard"), open);
    assert.equal(b.nudge, null);
    const next = { ...ev, day: "2026-12-12" };
    const c = evaluate(a.state, stamp(next, T0 + KEY_REPEAT_MS * 2, "/dashboard"), open);
    assert.ok(c.nudge);
  });

  test("path filters: lab rules only on /lab, code rule only on /code", () => {
    assert.equal(evaluate(INITIAL_NUDGE_STATE, stamp(sim, T0, "/code"), open).nudge, null);
    assert.ok(evaluate(INITIAL_NUDGE_STATE, stamp(sim, T0, "/lab/rooms/r1"), open).nudge);
    const run = { type: "code-run-failed", framework: "qiskit", errorType: "E", line: 1 };
    assert.equal(evaluate(INITIAL_NUDGE_STATE, stamp(run, T0, "/lab"), open).nudge, null);
    assert.equal(evaluate(INITIAL_NUDGE_STATE, stamp(run, T0, "/labs"), open).nudge, null);
  });

  test("activity events never nudge and leave state unchanged", () => {
    const r = evaluate(INITIAL_NUDGE_STATE, stamp({ type: "activity", kind: "quiz" }), open);
    assert.equal(r.nudge, null);
    assert.deepEqual(r.state, INITIAL_NUDGE_STATE);
  });

  test("evaluate does not mutate the input state", () => {
    const frozen = Object.freeze({
      lastShownAt: null,
      lastByKey: Object.freeze({}),
      wrongCounts: Object.freeze({}),
    });
    evaluate(frozen, stamp(sim), open);
    evaluate(frozen, stamp({ type: "check-wrong", questionKey: "q" }, T0, "/learn/x"), open);
  });
});
