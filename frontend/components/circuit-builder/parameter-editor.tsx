"use client";

import { useState } from "react";
import { GATES, MAX_FORMULA_LENGTH } from "@/lib/circuit-builder/gates";
import type { ParameterEditorProps } from "@/lib/circuit-builder/types";

const PRESETS: { label: string; arg: string }[] = [
  { label: "π/4", arg: "pi/4" },
  { label: "π/2", arg: "pi/2" },
  { label: "π", arg: "pi" },
  { label: "−π/2", arg: "-pi/2" },
];

const BTN = "btn-secondary !text-xs !px-3 !py-2 disabled:cursor-not-allowed disabled:opacity-50";

export function ParameterEditor({
  selection,
  qubits,
  onArgChange,
  onSpanChange,
  onMove,
  onDelete,
}: ParameterEditorProps) {
  const [draft, setDraft] = useState(selection?.gate.arg ?? "");
  const [error, setError] = useState<string | null>(null);

  if (!selection) {
    return (
      <div className="panel rounded-xl border border-cyan-100 bg-white p-4">
        <p className="text-sm text-slate-600">Select a gate to change its angle or size.</p>
      </div>
    );
  }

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
    <div className="panel rounded-xl border border-cyan-100 bg-white p-4">
      <p className="text-xs font-bold uppercase tracking-[.2em] text-cyan-600">{def.title}</p>

      {def.param === "angle" && (
        <div className="mt-3">
          <label htmlFor="param-angle" className="text-xs font-semibold text-slate-700">
            Angle (radians)
          </label>
          <input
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
            className="mt-1 w-full rounded-lg border border-cyan-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
          />
          {error && (
            <p id="param-angle-error" role="alert" className="mt-1 text-xs text-red-700">
              {error}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.arg}
                type="button"
                className={BTN}
                onClick={() => {
                  setDraft(p.arg);
                  commit(p.arg);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {resizable && (
        <div className="mt-3 flex items-center gap-2" role="group" aria-label="Gate size">
          <span className="text-xs font-semibold text-slate-700">Span</span>
          <button
            type="button"
            className={BTN}
            aria-label="Decrease span"
            disabled={gate.span <= def.minSpan}
            onClick={() => onSpanChange(gate.span - 1)}
          >
            −
          </button>
          <span className="font-mono text-xs text-slate-700">{gate.span}</span>
          <button
            type="button"
            className={BTN}
            aria-label="Increase span"
            disabled={gate.span >= maxSpan}
            onClick={() => onSpanChange(gate.span + 1)}
          >
            +
          </button>
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <button type="button" className={BTN} onClick={onMove}>
          Move
        </button>
        <button type="button" className={BTN} onClick={onDelete}>
          Delete
        </button>
      </div>
    </div>
  );
}
