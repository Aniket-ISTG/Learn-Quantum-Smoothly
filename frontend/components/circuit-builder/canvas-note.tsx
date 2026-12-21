import type { CircuitState, SimulateFailure } from "@/lib/circuit-builder/types";
import { measuredWireMessage } from "./measured-note";

export interface CanvasNoteProps {
  circuit: CircuitState;
  error: SimulateFailure | null;
}

export function CanvasNote({ circuit, error }: CanvasNoteProps) {
  if (!error || error.code !== "MEASURED_REMIX") return null;
  if (error.col === undefined || error.wire === undefined) return null;
  return (
    <p
      role="status"
      className="mt-3 border-l-2 border-warning bg-card px-3 py-2 text-sm text-ink-2"
    >
      {measuredWireMessage(circuit, error.col, error.wire)}
    </p>
  );
}
