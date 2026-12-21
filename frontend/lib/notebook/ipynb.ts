import type { Framework } from "@/lib/api/types";

export interface ParsedNotebook {
  name: string;
  cells: string[];
  framework: Framework | null;
  skipped: { markdown: number; raw: number; magics: number };
}

export type ParseResult = { ok: true; notebook: ParsedNotebook } | { ok: false; error: string };

export const MAX_CELLS = 50;
export const MAX_BYTES = 100000;

const MARKER = /^# %% \[cell \d+\]\s*$/;

function sourceText(source: unknown): string | null {
  if (typeof source === "string") return source;
  if (Array.isArray(source) && source.every((s) => typeof s === "string")) return source.join("");
  return null;
}

function stripTrailingBlank(lines: string[]): string[] {
  let end = lines.length;
  while (end > 0 && lines[end - 1].trim() === "") end--;
  return lines.slice(0, end);
}

// Backend script size: cells joined with "\n# %% [cell i]\n" (routes/run.js joinNotebook).
function scriptBytes(cells: string[]): number {
  let script = cells[0] ?? "";
  for (let i = 1; i < cells.length; i++) script += `\n# %% [cell ${i}]\n${cells[i]}`;
  return new TextEncoder().encode(script).length;
}

export function detectFramework(cells: string[]): Framework | null {
  const re = /^\s*(?:from|import)\s+(qiskit|pennylane|cirq)\b/gm;
  const m = re.exec(cells.join("\n"));
  return m ? (m[1] as Framework) : null;
}

export function parseIpynb(text: string, name: string): ParseResult {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file is not valid JSON, so it is not a notebook." };
  }
  if (typeof doc !== "object" || doc === null) {
    return { ok: false, error: "This file is not a Jupyter notebook." };
  }
  const nbformat = (doc as { nbformat?: unknown }).nbformat;
  if (nbformat !== 4) {
    return { ok: false, error: `Only nbformat 4 notebooks are supported (this one is nbformat ${String(nbformat)}).` };
  }
  const raw = (doc as { cells?: unknown }).cells;
  if (!Array.isArray(raw)) return { ok: false, error: "The notebook has no cells list." };

  const skipped = { markdown: 0, raw: 0, magics: 0 };
  const cells: string[] = [];
  for (const cell of raw) {
    const type = (cell as { cell_type?: unknown } | null)?.cell_type;
    if (type === "markdown") skipped.markdown++;
    else if (type === "raw") skipped.raw++;
    else if (type === "code") {
      const src = sourceText((cell as { source?: unknown }).source);
      if (src === null) return { ok: false, error: "A code cell has a source that is not text." };
      const lines = src.replace(/\r\n?/g, "\n").split("\n").map((line) => {
        const t = line.trimStart();
        if (t.startsWith("%") || t.startsWith("!")) {
          skipped.magics++;
          return `# skipped: ${t}`;
        }
        return line;
      });
      const body = stripTrailingBlank(lines).join("\n");
      if (body.trim() !== "") cells.push(body);
    }
  }
  if (cells.length === 0) return { ok: false, error: "The notebook has no code cells with code in them." };
  if (cells.length > MAX_CELLS) {
    return { ok: false, error: `The notebook has ${cells.length} code cells; the limit is ${MAX_CELLS}.` };
  }
  if (scriptBytes(cells) > MAX_BYTES) {
    return { ok: false, error: `The notebook code is larger than ${MAX_BYTES} bytes.` };
  }
  return { ok: true, notebook: { name, cells, framework: detectFramework(cells), skipped } };
}

export function joinCells(cells: string[]): string {
  return cells.map((c, i) => `# %% [cell ${i + 1}]\n${c}`).join("\n\n");
}

// Cells of an editor text plus the 1-based editor line where each cell's source starts.
function scan(text: string): { cells: string[]; starts: number[] } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (!lines.some((l) => MARKER.test(l))) return { cells: [text], starts: [1] };
  const cells: string[] = [];
  const starts: number[] = [];
  let cur: string[] = [];
  let curStart = 1;
  let seenMarker = false;
  const flush = () => {
    const body = stripTrailingBlank(cur);
    // text before the first marker only counts when it has content
    if (seenMarker || body.length > 0) {
      cells.push(body.join("\n"));
      starts.push(curStart);
    }
  };
  lines.forEach((line, i) => {
    if (MARKER.test(line)) {
      flush();
      seenMarker = true;
      cur = [];
      curStart = i + 2;
    } else {
      cur.push(line);
    }
  });
  flush();
  return { cells, starts };
}

export function splitCells(text: string): string[] {
  return scan(text).cells;
}

export function locateLine(
  text: string,
  cellOffsets: number[] | null,
  scriptLine: number,
): { editorLine: number; cell: number; cellLine: number } | null {
  if (!cellOffsets || cellOffsets.length === 0 || !Number.isInteger(scriptLine) || scriptLine < 1) return null;
  let k = -1;
  for (let i = 0; i < cellOffsets.length; i++) if (cellOffsets[i] <= scriptLine) k = i;
  if (k < 0) return null;
  const { cells, starts } = scan(text);
  if (cells.length !== cellOffsets.length) return null;
  const cellLine = scriptLine - cellOffsets[k] + 1;
  return { editorLine: starts[k] + cellLine - 1, cell: k + 1, cellLine };
}
