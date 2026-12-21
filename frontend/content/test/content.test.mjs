import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import katex from "katex";
import { MODULE_IDS } from "../types.ts";
import { TRACKS, MODULES, LESSON_OUTLINE, moduleById, outlineById, lessonsOfModule, lessonHref } from "../curriculum.ts";
import { fromQuirkJson } from "../../lib/circuit-builder/quirk-json.ts";
import { labHref, readLabHash } from "../../lib/handoff.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { simulateCircuit } = require(path.resolve(here, "../../../backend/node-backend/circuit/index.js"));

const TRACK_IDS = ["foundations", "superposition", "entanglement", "query", "search", "fourier", "variational"];
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FIXED_GATES = new Set([
  "H", "X", "Y", "Z", "Z^½", "Z^-½", "Z^¼", "Z^-¼", "X^½",
  "Rxft", "Ryft", "Rzft", "Z^ft", "Swap", "•", "◦", "Measure", "Bloch", "Chance", "Density",
]);
const CONTROLS = new Set(["•", "◦"]);
const ALLOWED_IMPORTS = new Set(["qiskit", "qiskit_aer", "pennylane", "cirq", "numpy", "math"]);

function gateAllowed(id) {
  if (FIXED_GATES.has(id)) return true;
  return /^(Chance|Density)\d+$/.test(id) || /^Amps\d+$/.test(id) || /^QFT\d+$/.test(id) || /^QFT†\d+$/.test(id);
}

// ---------- outline integrity (always runs) ----------

test("outline: 31 unique ids of the form <moduleId>/<slug>", () => {
  assert.equal(LESSON_OUTLINE.length, 31);
  const ids = new Set(LESSON_OUTLINE.map((l) => l.id));
  assert.equal(ids.size, 31);
  for (const l of LESSON_OUTLINE) {
    const slash = l.id.indexOf("/");
    assert.ok(slash > 0, l.id);
    assert.equal(l.id.slice(0, slash), l.moduleId, l.id);
    const slug = l.id.slice(slash + 1);
    assert.match(slug, SLUG_RE, l.id);
    assert.ok(l.id.length <= 120, l.id);
    assert.notEqual(slug, "quiz", l.id);
    assert.ok(MODULE_IDS.includes(l.moduleId), l.id);
    assert.ok(l.title.length > 0 && l.summary.length > 0, l.id);
    assert.ok(Number.isInteger(l.minutes) && l.minutes >= 8 && l.minutes <= 15, l.id + " minutes");
  }
});

test("outline: modules and tracks", () => {
  assert.equal(MODULE_IDS.length, 12);
  assert.deepEqual(MODULES.map((m) => m.id), [...MODULE_IDS]);
  assert.equal(TRACKS.length, 7);
  assert.deepEqual(TRACKS.map((t) => t.id), TRACK_IDS);
  // tracks cover the 12 modules in Backend order
  assert.deepEqual(TRACKS.flatMap((t) => t.modules), [...MODULE_IDS]);
  for (const t of TRACKS) {
    for (const m of t.modules) assert.equal(moduleById(m).trackId, t.id, m);
  }
  for (const l of LESSON_OUTLINE) assert.equal(l.trackId, moduleById(l.moduleId).trackId, l.id);
  // outline follows module order, each module non-empty
  const order = LESSON_OUTLINE.map((l) => MODULE_IDS.indexOf(l.moduleId));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  for (const m of MODULE_IDS) assert.ok(lessonsOfModule(m).length > 0, m);
});

test("outline: helpers", () => {
  assert.equal(outlineById("qubits/bloch-sphere").title, "The Bloch sphere");
  assert.equal(outlineById("nope/none"), undefined);
  assert.equal(lessonHref("grover/iterations"), "/learn/grover/iterations");
});

// ---------- handoff (always runs) ----------

const sample = { cols: [["H"], [{ id: "Ryft", arg: "pi/3" }, "•"]], init: [0, "+"] };

test("handoff: labHref / readLabHash round trip", () => {
  const href = labHref(sample, "gates/rotations");
  assert.ok(href.startsWith("/lab#circuit="));
  const r = readLabHash(href.slice(href.indexOf("#")));
  assert.deepEqual(r, { circuit: sample, from: "gates/rotations" });
  const r2 = readLabHash(labHref(sample).slice(4));
  assert.deepEqual(r2, { circuit: sample, from: null });
});

test("handoff: readLabHash rejects bad input", () => {
  assert.equal(readLabHash(""), null);
  assert.equal(readLabHash("#from=x"), null);
  assert.equal(readLabHash("#circuit=%7Bnot-json"), null);
  assert.equal(readLabHash("#circuit=%5B%5D"), null);
  assert.equal(readLabHash("#circuit=%E0%A4%A"), null);
});

// ---------- lesson files ----------

const only = process.env.TRACK ? process.env.TRACK : null;
const strict = process.env.CONTENT_STRICT === "1";
if (only !== null && !TRACK_IDS.includes(only)) throw new Error("Unknown TRACK " + only);

const loaded = [];
for (const trackId of only ? [only] : TRACK_IDS) {
  const file = path.resolve(here, "../lessons/" + trackId + ".ts");
  if (!fs.existsSync(file)) {
    if (strict) test("lessons: " + trackId + " exists", () => assert.fail("missing " + file));
    continue;
  }
  const mod = await import(file);
  loaded.push({ trackId, lessons: mod.LESSONS });
}

if (strict) {
  test("lessons: all 7 tracks present, 31 lessons", () => {
    assert.equal(loaded.length, 7);
    assert.equal(loaded.reduce((n, t) => n + t.lessons.length, 0), 31);
  });
}

function mdStrings(lesson) {
  const out = [];
  for (const b of lesson.blocks) {
    if (b.kind === "text" || b.kind === "callout" || b.kind === "circuit") out.push(b.md);
    if (b.kind === "code" && b.md) out.push(b.md);
    if (b.kind === "math" && b.caption) out.push(b.caption);
  }
  for (const q of lesson.check) out.push(q.prompt, q.explanation, ...q.choices.map((c) => c.text));
  out.push(...lesson.objectives, ...lesson.recap);
  return out;
}

function mathSpans(md) {
  const spans = [];
  const rest = md.replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => {
    spans.push({ tex: t, display: true });
    return " ";
  });
  rest.replace(/\$([^$\n]+?)\$/g, (_, t) => {
    spans.push({ tex: t, display: false });
    return " ";
  });
  return spans;
}

function words(s) {
  return s.split(/\s+/).filter((w) => w.length > 0).length;
}

function checkGates(circuit, where) {
  circuit.cols.forEach((col, c) => {
    const ids = col.map((e) => (e === 1 || e === null ? null : typeof e === "string" ? e : e.id));
    ids.forEach((id, w) => {
      if (id !== null) assert.ok(gateAllowed(id), where + " col " + c + " wire " + w + ": gate " + id + " not allowed");
    });
    const controls = ids.filter((id) => id !== null && CONTROLS.has(id)).length;
    assert.ok(controls <= 2, where + " col " + c + ": more than 2 controls");
    if (controls > 0) {
      for (const id of ids) {
        if (id === null || CONTROLS.has(id)) continue;
        assert.ok(!/^QFT/.test(id), where + " col " + c + ": controlled QFT");
        if (controls === 2) assert.ok(id === "X" || id === "Z", where + " col " + c + ": 2 controls need X or Z targets, got " + id);
      }
    }
  });
}

function bitsKey(index, n) {
  return index.toString(2).padStart(n, "0");
}

for (const { trackId, lessons } of loaded) {
  const outline = LESSON_OUTLINE.filter((l) => l.trackId === trackId);

  test(trackId + ": lessons match the outline in order", () => {
    assert.deepEqual(lessons.map((l) => l.id), outline.map((l) => l.id));
    lessons.forEach((l, i) => {
      assert.equal(l.moduleId, outline[i].moduleId, l.id);
      assert.equal(l.title, outline[i].title, l.id);
      assert.equal(l.summary, outline[i].summary, l.id);
      assert.equal(l.minutes, outline[i].minutes, l.id);
    });
  });

  for (const lesson of lessons) {
    const tag = lesson.id;

    test(tag + ": anatomy", () => {
      assert.ok(lesson.objectives.length >= 2 && lesson.objectives.length <= 4, "objectives 2..4");
      assert.equal(lesson.blocks[0]?.kind, "text", "first block is text");
      assert.ok(lesson.blocks.some((b) => b.kind === "math"), "at least one math block");
      assert.ok(lesson.blocks.some((b) => b.kind === "circuit"), "at least one circuit block");
      assert.ok(lesson.check.length >= 2 && lesson.check.length <= 3, "2 or 3 check questions");
      assert.equal(lesson.recap.length, 3, "exactly 3 recap bullets");
      const qids = new Set();
      for (const q of lesson.check) {
        assert.ok(!qids.has(q.id), "duplicate question id " + q.id);
        qids.add(q.id);
        assert.ok(q.choices.length >= 2, q.id + " choices");
        assert.equal(new Set(q.choices.map((c) => c.id)).size, q.choices.length, q.id + " choice ids unique");
        assert.equal(q.choices.filter((c) => c.id === q.answer).length, 1, q.id + " answer is exactly one choice");
        assert.ok(q.explanation.trim().length > 0, q.id + " explanation");
      }
      const cids = lesson.blocks.filter((b) => b.kind === "circuit").map((b) => b.id);
      assert.equal(new Set(cids).size, cids.length, "circuit ids unique");
    });

    test(tag + ": teaching text length and no filler", () => {
      const n = lesson.blocks
        .filter((b) => b.kind === "text" || b.kind === "callout")
        .reduce((sum, b) => sum + words(b.md), 0);
      assert.ok(n >= 300 && n <= 600, "word count " + n + " not in 300..600");
      const all = mdStrings(lesson).join("\n");
      assert.ok(!/lorem|\bTODO\b|\bTBD\b|\bFIXME\b/i.test(all), "filler or placeholder text");
    });

    test(tag + ": KaTeX renders", () => {
      for (const b of lesson.blocks) {
        if (b.kind === "math") assert.ok(!/\\(ket|bra|braket)\b/.test(b.tex), "\\ket, \\bra are not KaTeX");
        if (b.kind === "math") katex.renderToString(b.tex, { throwOnError: true, displayMode: true });
      }
      for (const md of mdStrings(lesson)) {
        assert.ok(!/\\(ket|bra|braket)\b/.test(md), "\\ket, \\bra are not KaTeX");
        for (const s of mathSpans(md)) katex.renderToString(s.tex, { throwOnError: true, displayMode: s.display });
      }
    });

    test(tag + ": circuits parse, use allowed gates, match expect", () => {
      for (const b of lesson.blocks) {
        if (b.kind !== "circuit") continue;
        const where = tag + " circuit " + b.id;
        assert.ok(Number.isInteger(b.qubits) && b.qubits >= 1 && b.qubits <= 10, where + " qubits");
        checkGates(b.circuit, where);
        const parsed = fromQuirkJson(b.circuit);
        assert.equal(parsed.ok, true, where + " fromQuirkJson: " + (parsed.ok ? "" : parsed.error));

        for (const [k, v] of Object.entries(b.expect)) {
          assert.equal(k.length, b.qubits, where + " expect key " + k + " length");
          assert.match(k, /^[01]+$/, where + " expect key " + k);
          assert.equal(Number(v.toFixed(3)), v, where + " expect value " + v + " has more than 3 decimals");
        }

        const res = simulateCircuit({ circuit: b.circuit, qubits: b.qubits });
        assert.equal(res.status, 200, where + " engine: " + JSON.stringify(res.body));
        const probs = res.body.probabilities;
        assert.equal(probs.length, 2 ** b.qubits, where + " probabilities length");
        const actual = {};
        probs.forEach((p, i) => {
          if (p > 0.001) actual[bitsKey(i, b.qubits)] = p;
        });
        assert.deepEqual(Object.keys(actual).sort(), Object.keys(b.expect).sort(), where + " outcome keys");
        let sum = 0;
        for (const [k, v] of Object.entries(b.expect)) {
          sum += v;
          assert.ok(Math.abs(actual[k] - v) <= 0.0005, where + " " + k + ": expect " + v + " engine " + actual[k]);
        }
        assert.ok(Math.abs(sum - 1) <= 0.005, where + " expect sums to " + sum);

        const href = labHref(b.circuit, lesson.id);
        assert.deepEqual(readLabHash(href.slice(href.indexOf("#"))), { circuit: b.circuit, from: lesson.id }, where + " handoff round trip");
      }
    });

    test(tag + ": figure blocks are valid", () => {
      const ids = new Set();
      for (const b of lesson.blocks) {
        if (b.kind !== "figure") continue;
        const where = tag + " figure " + b.id;
        assert.ok(typeof b.id === "string" && b.id.length > 0 && !ids.has(b.id), where + " id unique");
        ids.add(b.id);
        assert.ok(Number.isInteger(b.qubits) && b.qubits >= 1 && b.qubits <= 10, where + " qubits");
        checkGates(b.circuit, where);
        const parsed = fromQuirkJson(b.circuit);
        assert.equal(parsed.ok, true, where + " fromQuirkJson: " + (parsed.ok ? "" : parsed.error));
        assert.ok(typeof b.caption === "string" && b.caption.trim().length > 0, where + " caption");
      }
    });

    test(tag + ": code blocks import only executor packages", () => {
      for (const b of lesson.blocks) {
        if (b.kind !== "code") continue;
        for (const line of b.code.split("\n")) {
          const m = /^\s*(?:from\s+([A-Za-z_][\w.]*)\s+import\b|import\s+(.+))$/.exec(line);
          if (!m) continue;
          const mods = m[1] ? [m[1]] : m[2].split(",").map((s) => s.trim().split(/\s+as\s+/)[0]);
          for (const name of mods) {
            const root = name.split(".")[0];
            assert.ok(ALLOWED_IMPORTS.has(root), tag + " code block " + b.title + ": import " + name + " not allowed");
          }
        }
      }
    });
  }
}

// ---------- wrong sentences stay gone ----------

const OLD_SENTENCES = [
  "That makes T the gate that supplies the quantum advantage",
  "one run in four or five gives a different answer",
  "0 + 1 + ... + (n-1)",
];

test("lessons: old wrong sentences are gone", () => {
  for (const { lessons } of loaded) {
    for (const lesson of lessons) {
      const all = JSON.stringify(lesson.blocks) + mdStrings(lesson).join("\n");
      for (const old of OLD_SENTENCES) assert.ok(!all.includes(old), lesson.id + ": still contains \"" + old + "\"");
    }
  }
});

if (strict) {
  test("qft/circuit has a figure block after the gate-count caption", () => {
    const l = loaded.find((t) => t.trackId === "fourier").lessons.find((x) => x.id === "qft/circuit");
    assert.ok(l, "lesson id");
    const i = l.blocks.findIndex((b) => b.kind === "math" && /phase gates add up to \(n−1\) \+ … \+ 1 \+ 0/.test(b.caption));
    assert.ok(i >= 0, "new caption");
    assert.equal(l.blocks[i + 1].kind, "figure");
  });
}
