import test from "node:test";
import assert from "node:assert/strict";
import { buildCsv, csvCell } from "../csv.ts";

test("csvCell quotes commas, quotes and newlines", () => {
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("a\nb"), '"a\nb"');
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell(3), "3");
});

test("csvCell guards formula starters", () => {
  for (const c of ["=", "+", "-", "@", "\t", "\r"]) {
    const out = csvCell(`${c}x`);
    assert.ok(out.replace(/^"/, "").startsWith("'"), JSON.stringify(c));
  }
  assert.equal(csvCell("=1+1"), "'=1+1");
  assert.equal(csvCell("a=b"), "a=b");
});

test("buildCsv writes header, rows, empty null cells and module status", () => {
  const modules = [
    { id: "m1", title: "Basics" },
    { id: "m2", title: "Gates, more" },
  ];
  const members = [
    {
      userId: "u1",
      displayName: "=Eve",
      joinedAt: "not a date",
      lastActiveAt: null,
      lessonsCompleted: 2,
      quizAverage: null,
      challengesPassed: 1,
      modules: [{ moduleId: "m1", status: "mastered", quizBest: null }],
    },
    {
      userId: "u2",
      displayName: null,
      joinedAt: "",
      lastActiveAt: null,
      lessonsCompleted: 0,
      quizAverage: 0.756,
      challengesPassed: 0,
      modules: [],
    },
  ];
  const lines = buildCsv(members, modules).split("\n");
  assert.equal(
    lines[0],
    'name,joined,last active,lessons completed,quiz average,challenges passed,Basics,"Gates, more"',
  );
  assert.equal(lines[1], "'=Eve,,,2,,1,mastered,not-started");
  assert.equal(lines[2], "Unnamed learner,,,0,0.76,0,not-started,not-started");
});
