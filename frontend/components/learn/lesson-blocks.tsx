"use client";

import { useCallback, useRef, useState } from "react";
import type { Block, LessonId } from "@/content/types";
import type { QuirkCircuit } from "@/lib/circuit-builder/types";
import { labHref, setCodeHandoff } from "@/lib/handoff";
import { cn } from "@/lib/ui/cn";
import { CircuitFigure } from "@/components/figure/circuit-figure";
import { CircuitBuilder } from "@/components/circuit-builder/circuit-builder";
import { ButtonLink } from "@/components/ui/button";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { Markdown, Tex } from "@/components/ui/markdown";
import { Panel } from "@/components/ui/panel";
import { ProbabilityBars } from "@/components/viz/probability-bars";

const CALLOUT: Record<"note" | "insight" | "warning", string> = {
  note: "border-l-ink-3",
  insight: "border-l-accent",
  warning: "border-l-warning",
};

type CircuitBlock = Extract<Block, { kind: "circuit" }>;
type CodeBlockData = Extract<Block, { kind: "code" }>;

function CircuitPanel({ block, lessonId }: { block: CircuitBlock; lessonId: LessonId }) {
  const [resetKey, setResetKey] = useState(0);
  const current = useRef<QuirkCircuit>(block.circuit);
  const [href, setHref] = useState(() => labHref(block.circuit, lessonId));

  const onChange = useCallback(
    (c: QuirkCircuit) => {
      current.current = c;
      setHref(labHref(c, lessonId));
    },
    [lessonId],
  );

  const reset = () => {
    current.current = block.circuit;
    setHref(labHref(block.circuit, lessonId));
    setResetKey((k) => k + 1);
  };

  return (
    <div data-ket-avoid>
    <Panel
      title={block.title}
      actions={
        <>
          <Button variant="ghost" size="sm" icon="undo" onClick={reset}>
            Reset
          </Button>
          <ButtonLink href={href} variant="ghost" size="sm" icon="external">
            Open in lab
          </ButtonLink>
        </>
      }
      bodyClassName="space-y-4 p-4"
    >
      <Markdown size="lesson">{block.md}</Markdown>
      <CircuitBuilder
        key={resetKey}
        variant="compact"
        initialCircuit={block.circuit}
        minQubits={block.qubits}
        onCircuitChange={onChange}
      />
      <div>
        <p className="mb-1 text-small text-ink-2">Expected</p>
        <ProbabilityBars
          series={[{ id: "expected", label: "Expected", values: block.expect }]}
          ariaLabel={`Expected outcome probabilities for ${block.title}`}
          height={120}
        />
      </div>
    </Panel>
    </div>
  );
}

function CodePanel({ block }: { block: CodeBlockData }) {
  return (
    <div className="space-y-2">
      {block.md ? <Markdown size="lesson">{block.md}</Markdown> : null}
      <CodeBlock code={block.code} language="python" title={block.title} copy />
      <ButtonLink
        href="/code"
        variant="secondary"
        size="sm"
        icon="code"
        onClick={() => setCodeHandoff({ mode: block.framework, source: block.code })}
      >
        Open in Code
      </ButtonLink>
    </div>
  );
}

export function LessonBlocks({ blocks, lessonId }: { blocks: Block[]; lessonId: LessonId }) {
  return (
    <div className="space-y-6">
      {blocks.map((b, i) => (
        <div key={i} id={blockAnchor(i)} className="scroll-mt-20">
          {renderBlock(b, i, lessonId)}
        </div>
      ))}
    </div>
  );
}

/** Anchor id of the i-th block, used by the lesson outline. */
export function blockAnchor(i: number): string {
  return `b-${i}`;
}

function renderBlock(b: Block, i: number, lessonId: LessonId) {
        switch (b.kind) {
          case "text":
            return (
              <Markdown key={i} size="lesson">
                {b.md}
              </Markdown>
            );
          case "math":
            return (
              <figure key={i} className="space-y-1">
                <div className="overflow-x-auto">
                  <Tex tex={b.tex} display />
                </div>
                {b.caption ? <figcaption className="text-center text-meta text-ink-3">{b.caption}</figcaption> : null}
              </figure>
            );
          case "callout":
            return (
              <aside
                key={i}
                className={cn("rounded-lg border border-l-2 border-line bg-card px-4 py-3", CALLOUT[b.tone])}
              >
                <p className="mb-1 text-small font-medium text-ink">{b.title}</p>
                <Markdown size="lesson">{b.md}</Markdown>
              </aside>
            );
          case "circuit":
            return <CircuitPanel key={`${b.id}-${i}`} block={b} lessonId={lessonId} />;
          case "code":
            return <CodePanel key={i} block={b} />;
          case "figure":
            return (
              <CircuitFigure key={`${b.id}-${i}`} circuit={b.circuit} qubits={b.qubits} title={b.caption} caption={b.caption} />
            );
        }
}
