"use client";

import { useState } from "react";
import { GATES, MAX_FORMULA_LENGTH } from "@/lib/circuit-builder/gates";
import type { ParameterEditorProps } from "@/lib/circuit-builder/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

const PRESETS: { label: string; arg: string }[] = [
  { label: "π/4", arg: "pi/4" },
  { label: "π/2", arg: "pi/2" },
  { label: "π", arg: "pi" },
  { label: "−π/2", arg: "-pi/2" },
];

export function ParameterEditor(props: ParameterEditorProps) {
  const { selection } = props;
  if (!selection) {
    return <p className="text-small text-ink-3">Select a gate to change its angle or size</p>;
  }
  const { at, gate } = selection;
  return (
    <ParameterForm
      key={`${at.col}:${at.wire}:${gate.arg ?? ""}:${gate.span}`}
      {...props}
      selection={selection}
    />
  );
}

function ParameterForm({
  selection,
  qubits,
  onArgChange,
  onSpanChange,
  onMove,
  onDelete,
}: ParameterEditorProps & { selection: NonNullable<ParameterEditorProps["selection"]> }) {
  const [draft, setDraft] = useState(selection.gate.arg ?? "");
  const [error, setError] = useState<string | null>(null);

  const { at, gate } = selection;
  const def = GATES[gate.gate];
  const maxSpan = Math.min(def.maxSpan, qubits - at.wire);
  const resizable = def.maxSpan > def.minSpan;

  const commit = (value: string) => {
    const text = value.trim();
    if (text === "") {
      setError("Enter an angle");
      return;
    }
    if (text.length > MAX_FORMULA_LENGTH) {
      setError(`Use at most ${MAX_FORMULA_LENGTH} characters`);
      return;
    }
    setError(null);
    onArgChange(text);
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-small text-ink-2">{def.title}</p>

      {def.param === "angle" && (
        <div>
          <label htmlFor="param-angle" className="text-small text-ink-2">
            Angle (radians)
          </label>
          <Input
            id="param-angle"
            type="text"
            value={draft}
            maxLength={MAX_FORMULA_LENGTH + 1}
            placeholder="pi/2"
            aria-invalid={error !== null}
            aria-describedby={error ? "param-angle-error" : undefined}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
            onBlur={() => commit(draft)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit(draft);
              }
            }}
            className="mt-1 font-mono text-small tabular-nums"
          />
          {error && (
            <p id="param-angle-error" role="alert" className="mt-1 text-meta text-negative">
              {error}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <Button
                key={p.arg}
                size="sm"
                onClick={() => {
                  setDraft(p.arg);
                  commit(p.arg);
                }}
              >
                {p.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {resizable && (
        <div className="flex items-center gap-2" role="group" aria-label="Gate size">
          <span className="text-small text-ink-2">Span</span>
          <Button
            size="sm"
            aria-label="Decrease span"
            disabled={gate.span <= def.minSpan}
            onClick={() => onSpanChange(gate.span - 1)}
          >
            −
          </Button>
          <span className="font-mono text-small tabular-nums text-ink">{gate.span}</span>
          <Button
            size="sm"
            aria-label="Increase span"
            disabled={gate.span >= maxSpan}
            onClick={() => onSpanChange(gate.span + 1)}
          >
            +
          </Button>
        </div>
      )}

      <div className="flex gap-2">
        <Button size="sm" onClick={onMove}>
          Move
        </Button>
        <Button size="sm" onClick={onDelete}>
          Delete
        </Button>
      </div>
    </div>
  );
}
