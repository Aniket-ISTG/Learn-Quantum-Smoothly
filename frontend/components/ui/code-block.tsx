"use client";

import { useEffect, useRef, useState } from "react";

export function CodeBlock({
  code,
  language,
  title,
  copy = true,
  maxHeight,
}: {
  code: string;
  language: string;
  title?: string;
  copy?: boolean;
  maxHeight?: number;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setFailed(false);
    } catch {
      setFailed(true);
      setCopied(false);
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setCopied(false);
      setFailed(false);
    }, 2000);
  }

  return (
    <figure className="overflow-hidden rounded-lg border border-line bg-sunken">
      <figcaption className="flex h-9 items-center justify-between border-b border-line px-3">
        <span className="text-small text-ink-2">{title ?? language}</span>
        {copy && (
          <button
            type="button"
            onClick={onCopy}
            aria-label={`Copy ${title ?? language} code`}
            className="inline-flex h-8 items-center rounded-md px-2 text-meta text-ink-2 transition-colors duration-150 hover:text-ink"
          >
            {copied ? "Copied" : failed ? "Copy failed" : "Copy"}
          </button>
        )}
      </figcaption>
      <pre
        tabIndex={0}
        aria-label={`${title ?? language} source`}
        className="overflow-auto p-3 font-mono text-small tabular-nums text-ink"
        style={maxHeight ? { maxHeight } : undefined}
      >
        <code data-language={language}>{code}</code>
      </pre>
      <span role="status" className="sr-only">
        {copied ? "Copied to clipboard" : failed ? "Copy failed" : ""}
      </span>
    </figure>
  );
}
