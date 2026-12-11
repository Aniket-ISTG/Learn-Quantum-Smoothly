import type { Monaco } from "@monaco-editor/react";

export const LQS_THEME = "qmentor-light";

// Literal hex copied from .ccgu/design.md (Monaco cannot read CSS tokens).
export function defineLqsTheme(monaco: Monaco): void {
  monaco.editor.defineTheme(LQS_THEME, {
    base: "vs",
    inherit: true,
    rules: [
      { token: "comment", foreground: "78716c" },
      { token: "keyword", foreground: "1e40af" },
      { token: "string", foreground: "15803d" },
      { token: "number", foreground: "b45309" },
      { token: "type", foreground: "1c1917" },
      { token: "type.identifier", foreground: "1c1917" },
      { token: "identifier.function", foreground: "1c1917" },
    ],
    colors: {
      "editor.background": "#fbfbf9",
      "editor.foreground": "#1c1917",
      "editor.lineHighlightBackground": "#f1f0ed",
      "editor.selectionBackground": "#1d4ed826",
      "editorCursor.foreground": "#1d4ed8",
      "editorLineNumber.foreground": "#a8a29e",
      "editorLineNumber.activeForeground": "#1c1917",
      "editorGutter.background": "#fbfbf9",
    },
  });
}
