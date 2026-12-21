"use client";

import { useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import { parseIpynb, type ParseResult, type ParsedNotebook } from "@/lib/notebook/ipynb";

const MAX_FILE_BYTES = 20_000_000;

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The "Notebook · name · 6 cells · 2 lines skipped" line. */
export function notebookSummary(nb: Pick<ParsedNotebook, "name" | "cells" | "skipped">, cellCount = nb.cells.length): string {
  const parts = ["Notebook", nb.name, plural(cellCount, "cell", "cells")];
  if (nb.skipped.magics > 0) parts.push(`${plural(nb.skipped.magics, "line", "lines")} skipped`);
  return parts.join(" · ");
}

/** Toolbar button that opens a file picker and parses the chosen .ipynb. */
export function OpenNotebookButton({
  onOpen,
  disabled,
}: {
  onOpen(result: ParseResult): void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      onOpen({ ok: false, error: "This file is larger than 20 MB, which is too big for a notebook of code cells." });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      onOpen({ ok: false, error: "The file could not be read." });
      return;
    }
    onOpen(parseIpynb(text, file.name));
  }

  return (
    <>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept=".ipynb,application/x-ipynb+json,application/json"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          void onFile(file);
        }}
      />
      <Button variant="secondary" size="sm" icon="upload" disabled={disabled} onClick={() => inputRef.current?.click()}>
        Open .ipynb
      </Button>
    </>
  );
}

/** Row under the toolbar while a notebook is open, or after one failed to open. */
export function NotebookBar({
  notebook,
  cellCount,
  openError,
  onExit,
  onDismissError,
}: {
  notebook: Pick<ParsedNotebook, "name" | "cells" | "skipped"> | null;
  cellCount?: number;
  openError: string | null;
  onExit(): void;
  onDismissError(): void;
}) {
  if (!notebook && !openError) return null;
  return (
    <div className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-raised px-3 py-1">
      {notebook && (
        <>
          <p className="min-w-0 truncate font-mono text-meta tabular-nums text-ink-2" title={notebookSummary(notebook, cellCount)}>
            {notebookSummary(notebook, cellCount)}
          </p>
          <span className="text-meta text-ink-3">Runs as one script. Markdown cells and outputs were left out.</span>
          <Button
            variant="ghost"
            size="sm"
            icon="x"
            className="ml-auto"
            onClick={() => {
              onExit();
              onDismissError();
            }}
          >
            Exit notebook
          </Button>
        </>
      )}
      {openError && (
        <>
          <p role="alert" className="text-small text-negative">
            {openError}
          </p>
          <Button variant="ghost" size="sm" icon="x" className={notebook ? undefined : "ml-auto"} onClick={onDismissError}>
            Dismiss
          </Button>
        </>
      )}
    </div>
  );
}
