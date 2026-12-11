"use client";

import Editor from "@monaco-editor/react";
import type { Monaco, OnMount } from "@monaco-editor/react";
import { useEffect, useRef, useState } from "react";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { Textarea } from "@/components/ui/field";
import { defineLqsTheme, LQS_THEME } from "./monaco-theme";

type MonacoEditor = Parameters<OnMount>[0];

export interface CodeMarker {
  line: number;
  message: string;
  severity: "error" | "warning";
}

export interface CodeEditorProps {
  value: string;
  onChange(v: string): void;
  language: "python" | "plaintext";
  onRun?(): void;
  markers?: CodeMarker[];
  height?: string;
  readOnly?: boolean;
  ariaLabel: string;
}

const LOAD_TIMEOUT_MS = 15_000;
const MARKER_OWNER = "run";

function applyMarkers(monaco: Monaco, editor: MonacoEditor, markers: CodeMarker[]): void {
  const model = editor.getModel();
  if (!model) return;
  const lineCount = model.getLineCount();
  monaco.editor.setModelMarkers(
    model,
    MARKER_OWNER,
    markers.map((m) => {
      const line = Math.min(Math.max(Math.round(m.line) || 1, 1), lineCount);
      return {
        severity: m.severity === "error" ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
        message: m.message,
        startLineNumber: line,
        startColumn: model.getLineFirstNonWhitespaceColumn(line) || 1,
        endLineNumber: line,
        endColumn: model.getLineMaxColumn(line),
      };
    }),
  );
}

export function CodeEditor({
  value,
  onChange,
  language,
  onRun,
  markers,
  height = "100%",
  readOnly = false,
  ariaLabel,
}: CodeEditorProps) {
  const [mounted, setMounted] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const editorRef = useRef<MonacoEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const onRunRef = useRef(onRun);
  const markersRef = useRef(markers);

  useEffect(() => {
    onRunRef.current = onRun;
  }, [onRun]);

  useEffect(() => {
    markersRef.current = markers;
    if (editorRef.current && monacoRef.current) {
      applyMarkers(monacoRef.current, editorRef.current, markers ?? []);
    }
  }, [markers, value, language]);

  useEffect(() => {
    if (mounted) return;
    const t = setTimeout(() => setTimedOut(true), LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [mounted]);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    editor.addAction({
      id: "lqs.run",
      label: "Run code",
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
      run: () => {
        onRunRef.current?.();
      },
    });
    applyMarkers(monaco, editor, markersRef.current ?? []);
    setMounted(true);
  };

  if (!mounted && timedOut) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-3 bg-sunken p-3" style={{ height }}>
        <ErrorState title="Editor could not load (CDN blocked?)" message="Using a plain text editor instead. Your code is kept." />
        <Textarea
          aria-label={ariaLabel}
          value={value}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          className="min-h-0 flex-1 bg-sunken! font-mono text-small!"
        />
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 w-full bg-sunken" style={{ height }} role="group" aria-label={ariaLabel}>
      <Editor
        height="100%"
        language={language}
        value={value}
        theme={LQS_THEME}
        beforeMount={defineLqsTheme}
        onMount={handleMount}
        onChange={(v) => onChange(v ?? "")}
        loading={<Skeleton className="h-full w-full rounded-none" />}
        options={{
          readOnly,
          automaticLayout: true,
          minimap: { enabled: false },
          fontSize: 13,
          lineHeight: 20,
          fontFamily: "var(--font-plex-mono), IBM Plex Mono, ui-monospace, monospace",
          tabSize: 4,
          insertSpaces: true,
          scrollBeyondLastLine: false,
          padding: { top: 12, bottom: 12 },
          lineNumbersMinChars: 3,
          ariaLabel,
        }}
      />
    </div>
  );
}
