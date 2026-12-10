import type { Monaco } from "@monaco-editor/react";

export const LQS_THEME = "lqs-dark";

// Literal hex copied from .ccgu/design.md (Monaco cannot read CSS tokens).
export function defineLqsTheme(monaco: Monaco): void {
  monaco.editor.defineTheme(LQS_THEME, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "5d6476" },
      { token: "keyword", foreground: "a78bfa" },
      { token: "string", foreground: "34d399" },
      { token: "number", foreground: "fbbf24" },
      { token: "type", foreground: "22d3ee" },
      { token: "type.identifier", foreground: "22d3ee" },
      { token: "identifier.function", foreground: "22d3ee" },
    ],
    colors: {
      "editor.background": "#050609",
      "editor.foreground": "#e6e8ee",
      "editor.lineHighlightBackground": "#0c0e14",
      "editor.selectionBackground": "#22d3ee33",
      "editorCursor.foreground": "#22d3ee",
      "editorLineNumber.foreground": "#5d6476",
      "editorLineNumber.activeForeground": "#e6e8ee",
      "editorGutter.background": "#050609",
    },
  });
}
