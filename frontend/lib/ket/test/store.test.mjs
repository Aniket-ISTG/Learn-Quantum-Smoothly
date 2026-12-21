import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  openKet,
  closeKet,
  toggleKet,
  setKetMood,
  registerInlineHost,
  getKetState,
  subscribeKet,
  resetKet,
} from "../store.ts";
import { emitKetEvent, subscribeKetEvents } from "../events.ts";

beforeEach(() => {
  resetKet();
  delete globalThis.location;
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("starts closed and idle", () => {
  const s = getKetState();
  assert.equal(s.open, false);
  assert.equal(s.request, null);
  assert.equal(s.mood, "idle");
  assert.equal(s.moodUntil, null);
  assert.equal(s.inlineHost, null);
});

test("nonce increments on every request", () => {
  openKet({ mode: "debug", prompt: "a" });
  const first = getKetState().request;
  openKet({ mode: "debug", prompt: "a" });
  const second = getKetState().request;
  assert.equal(second.nonce, first.nonce + 1);
  assert.equal(first.target, "panel");
  assert.equal(getKetState().open, true);
});

test("open without args keeps the last request and mode defaults to chat", () => {
  openKet({ prompt: "hi" });
  assert.equal(getKetState().request.mode, "chat");
  const n = getKetState().request.nonce;
  closeKet();
  openKet();
  assert.equal(getKetState().open, true);
  assert.equal(getKetState().request.nonce, n);
});

test("close and toggle", () => {
  toggleKet();
  assert.equal(getKetState().open, true);
  toggleKet();
  assert.equal(getKetState().open, false);
  closeKet();
  assert.equal(getKetState().open, false);
});

test("inline host takes chat and explain only", () => {
  const off = registerInlineHost("lesson");
  assert.equal(getKetState().inlineHost, "lesson");
  openKet({ mode: "chat", prompt: "x" });
  assert.equal(getKetState().request.target, "inline");
  assert.equal(getKetState().open, false);
  openKet({ mode: "explain" });
  assert.equal(getKetState().request.target, "inline");
  assert.equal(getKetState().open, false);
  openKet({ mode: "debug" });
  assert.equal(getKetState().request.target, "panel");
  assert.equal(getKetState().open, true);
  off();
  assert.equal(getKetState().inlineHost, null);
  closeKet();
  openKet({ mode: "chat" });
  assert.equal(getKetState().request.target, "panel");
  assert.equal(getKetState().open, true);
});

test("unregistering an old host keeps the newer one", () => {
  const offA = registerInlineHost("a");
  const offB = registerInlineHost("b");
  offA();
  assert.equal(getKetState().inlineHost, "b");
  offB();
  assert.equal(getKetState().inlineHost, null);
});

test("mood expires back to idle", async () => {
  setKetMood("happy", 30);
  assert.equal(getKetState().mood, "happy");
  assert.ok(getKetState().moodUntil > Date.now() - 5);
  await sleep(80);
  assert.equal(getKetState().mood, "idle");
  assert.equal(getKetState().moodUntil, null);
});

test("mood without duration stays; a new mood replaces the old timer", async () => {
  setKetMood("thinking");
  assert.equal(getKetState().moodUntil, null);
  setKetMood("concerned", 30);
  setKetMood("celebrating", 200);
  await sleep(80);
  assert.equal(getKetState().mood, "celebrating");
  setKetMood("idle");
  assert.equal(getKetState().mood, "idle");
});

test("subscribers are notified and can unsubscribe", () => {
  let n = 0;
  const off = subscribeKet(() => {
    n += 1;
  });
  openKet({ mode: "plan" });
  assert.equal(n, 1);
  off();
  closeKet();
  assert.equal(n, 1);
});

test("events reach subscribers with at and pathname", () => {
  globalThis.location = { pathname: "/lab" };
  const seen = [];
  const off = subscribeKetEvents((e) => seen.push(e));
  const before = Date.now();
  emitKetEvent({ type: "check-wrong", questionKey: "q1" });
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].event, { type: "check-wrong", questionKey: "q1" });
  assert.equal(seen[0].pathname, "/lab");
  assert.ok(seen[0].at >= before && seen[0].at <= Date.now());
  off();
  emitKetEvent({ type: "activity", kind: "quiz" });
  assert.equal(seen.length, 1);
});

test("pathname is empty without a window", () => {
  const seen = [];
  const off = subscribeKetEvents((e) => seen.push(e));
  emitKetEvent({ type: "activity", kind: "lesson" });
  assert.equal(seen[0].pathname, "");
  off();
});

test("reset clears everything", async () => {
  registerInlineHost("h");
  openKet({ mode: "debug" });
  setKetMood("happy", 30);
  let n = 0;
  subscribeKet(() => {
    n += 1;
  });
  resetKet();
  const s = getKetState();
  assert.deepEqual(s, { open: false, request: null, mood: "idle", moodUntil: null, inlineHost: null });
  const calls = n;
  await sleep(80);
  assert.equal(n, calls, "cancelled timer does not fire");
  openKet({ mode: "chat" });
  assert.equal(getKetState().request.target, "panel");
});
