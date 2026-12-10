"use client";

import type { QuirkCircuit } from "@/lib/circuit-builder/types";
import { cn } from "@/lib/ui/cn";
import { Button } from "@/components/ui/button";
import { BuilderToolbar } from "./builder-toolbar";
import { CircuitGrid } from "./circuit-grid";
import { DragGhost } from "./drag-ghost";
import { GatePalette } from "./gate-palette";
import { ParameterEditor } from "./parameter-editor";
import { ResultsPanel } from "./results-panel";
import { useCircuitBuilder } from "./use-circuit-builder";

export interface CircuitBuilderProps {
  initialCircuit?: QuirkCircuit | string;
  minQubits?: number;
  onCircuitChange?: (c: QuirkCircuit) => void;
  variant?: "embedded" | "compact";
  className?: string;
}

export function CircuitBuilder({
  initialCircuit,
  minQubits,
  onCircuitChange,
  variant = "embedded",
  className,
}: CircuitBuilderProps) {
  const b = useCircuitBuilder({ initialCircuit, minQubits, onChange: onCircuitChange });
  const { toolbarProps } = b;

  return (
    <div className={className} onKeyDown={b.onKeyDown}>
      {variant === "embedded" ? (
        <>
          <BuilderToolbar {...toolbarProps} />
          <div className="mt-4 grid gap-4 lg:grid-cols-[200px_minmax(0,1fr)]">
            <div className="space-y-4">
              <GatePalette {...b.paletteProps} />
            </div>
            <CircuitGrid {...b.gridProps} />
            <div className="lg:col-start-1">
              <ParameterEditor {...b.paramProps} />
            </div>
            <div className="lg:col-start-2">
              <ResultsPanel {...b.resultsProps} />
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={!toolbarProps.canUndo} onClick={toolbarProps.onUndo}>
              Undo
            </Button>
            <Button size="sm" disabled={!toolbarProps.canRedo} onClick={toolbarProps.onRedo}>
              Redo
            </Button>
            <Button size="sm" disabled={!toolbarProps.hasGates} onClick={toolbarProps.onClear}>
              Clear
            </Button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <div className={cn("[&>div]:flex [&>div]:w-max [&>div]:gap-4 [&>div>div]:!mt-0 [&>div>div>div]:flex-nowrap")}>
              <GatePalette {...b.paletteProps} />
            </div>
          </div>
          <div className="mt-3">
            <CircuitGrid {...b.gridProps} />
          </div>
          <div className="mt-3">
            <ResultsPanel {...b.resultsProps} />
          </div>
        </>
      )}

      <DragGhost drag={b.drag} />
      <p className="sr-only" aria-live="polite">
        {b.announcement}
      </p>
    </div>
  );
}
