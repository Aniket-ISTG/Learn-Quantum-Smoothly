"use client";

import { useRef, useState } from "react";

interface JsonPanelProps {
  mode: "export" | "import";
  exportText: string;
  onImport: (text: string) => string | null;
  onClose: () => void;
}

export function JsonPanel({ mode, exportText, onImport, onClose }: JsonPanelProps) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const exportRef = useRef<HTMLTextAreaElement>(null);

  const fieldClass =
    "h-40 w-full resize-y rounded-xl border border-cyan-200 bg-white p-3 font-mono text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      setCopyNote("Copied");
    } catch {
      exportRef.current?.select();
      setCopyNote("Press Ctrl+C");
    }
  };

  const handleImport = () => {
    const message = onImport(draft);
    if (message === null) {
      setError(null);
      onClose();
    } else {
      setError(message);
    }
  };

  return (
    <div className="panel mt-3 rounded-xl border border-cyan-100 bg-white p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-cyan-600">
          {mode === "export" ? "Export circuit" : "Import circuit"}
        </p>
        <button type="button" onClick={onClose} className="btn-secondary !text-xs !px-3 !py-2">
          Close
        </button>
      </div>

      {mode === "export" ? (
        <>
          <textarea
            ref={exportRef}
            readOnly
            value={exportText}
            aria-label="Circuit JSON"
            className={fieldClass}
          />
          <div className="mt-2 flex items-center gap-3">
            <button type="button" onClick={handleCopy} className="btn-secondary !text-xs !px-3 !py-2">
              Copy
            </button>
            {copyNote && (
              <span role="status" className="text-xs text-slate-600">
                {copyNote}
              </span>
            )}
          </div>
        </>
      ) : (
        <>
          <textarea
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
            placeholder='Paste circuit JSON, for example {"cols":[["H"]]}'
            aria-label="Circuit JSON to import"
            aria-invalid={error !== null}
            className={fieldClass}
          />
          {error && (
            <p role="alert" className="mt-2 text-xs text-red-700">
              {error}
            </p>
          )}
          <div className="mt-2">
            <button
              type="button"
              onClick={handleImport}
              disabled={draft.trim() === ""}
              className="btn-primary !text-xs !px-3 !py-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Import
            </button>
          </div>
        </>
      )}
    </div>
  );
}
