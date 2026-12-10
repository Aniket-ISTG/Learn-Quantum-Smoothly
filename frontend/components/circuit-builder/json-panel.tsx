"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";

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

  const fieldClass = "h-40 font-mono text-small tabular-nums";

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
    <section
      aria-label={mode === "export" ? "Export circuit" : "Import circuit"}
      className="mt-3 rounded-md border border-line bg-bg-raised p-4"
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-label text-fg-muted">
          {mode === "export" ? "Export circuit" : "Import circuit"}
        </h2>
        <Button size="sm" onClick={onClose}>
          Close
        </Button>
      </div>

      {mode === "export" ? (
        <>
          <Textarea
            ref={exportRef}
            readOnly
            value={exportText}
            aria-label="Circuit JSON"
            className={fieldClass}
          />
          <div className="mt-2 flex items-center gap-3">
            <Button size="sm" onClick={handleCopy}>
              Copy
            </Button>
            {copyNote && (
              <span role="status" className="text-small text-fg-muted">
                {copyNote}
              </span>
            )}
          </div>
        </>
      ) : (
        <>
          <Textarea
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
            <p role="alert" className="mt-2 text-small text-danger">
              {error}
            </p>
          )}
          <div className="mt-2">
            <Button variant="primary" size="sm" onClick={handleImport} disabled={draft.trim() === ""}>
              Import
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
