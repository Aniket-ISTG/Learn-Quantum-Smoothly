"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import katex from "katex";
import "katex/dist/katex.min.css";
import { cn } from "@/lib/ui/cn";

const PROSE = cn(
  "text-ink",
  "[&_em]:not-italic [&_em]:font-medium",
  "[&_p]:my-3 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
  "[&_h1]:mt-6 [&_h1]:mb-3 [&_h1]:text-section [&_h1]:font-medium",
  "[&_h2]:mt-6 [&_h2]:mb-3 [&_h2]:text-sub [&_h2]:font-medium",
  "[&_h3]:mt-4 [&_h3]:mb-2 [&_h3]:font-medium",
  "[&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1",
  "[&_a]:text-accent-ink [&_a]:underline [&_a]:underline-offset-2",
  "[&_strong]:font-medium [&_strong]:text-ink",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_blockquote]:text-ink-2",
  "[&_code]:rounded-sm [&_code]:bg-raised [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-small",
  "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-line [&_pre]:bg-sunken [&_pre]:p-3",
  "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_table]:text-small",
  "[&_th]:border [&_th]:border-line [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:font-medium",
  "[&_td]:border [&_td]:border-line [&_td]:px-2 [&_td]:py-1",
  "[&_hr]:my-4 [&_hr]:border-line",
  "[&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden",
);

const SIZES = { body: "text-body", lesson: "text-lesson" } as const;

export function Markdown({
  children,
  className,
  size = "body",
  inline = false,
}: {
  children: string;
  className?: string;
  size?: "body" | "lesson";
  inline?: boolean;
}) {
  const content = (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeKatex]}
      components={inline ? { p: ({ children: c }) => <>{c}</> } : undefined}
    >
      {children}
    </ReactMarkdown>
  );
  if (inline) return <span className={cn(PROSE, SIZES[size], className)}>{content}</span>;
  return <div className={cn(PROSE, SIZES[size], className)}>{content}</div>;
}

export function Tex({ tex, display = false }: { tex: string; display?: boolean }) {
  const html = katex.renderToString(tex, { throwOnError: false, displayMode: display });
  return display ? (
    <div className="overflow-x-auto" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span dangerouslySetInnerHTML={{ __html: html }} />
  );
}
