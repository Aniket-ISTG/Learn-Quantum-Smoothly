"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import type { KeyboardEvent } from "react";
import { setLiveCircuit } from "@/lib/circuit-tracker";
import { GATES } from "@/lib/circuit-builder/gates";
import { fromQuirkJson, toQuirkJson, toQuirkJsonText } from "@/lib/circuit-builder/quirk-json";
import {
  builderReducer,
  canRedo,
  canUndo,
  emptyCircuit,
  gateAt,
  hasGates,
  initialBuilderState,
  isTrivial,
} from "@/lib/circuit-builder/state";
import type {
  BuilderState,
  CellRef,
  CircuitBuilderProps,
  DragPayload,
  GateKey,
  SimulateRequest,
} from "@/lib/circuit-builder/types";
import { useSimulation } from "@/lib/circuit-builder/use-simulation";
import { BuilderToolbar } from "./builder-toolbar";
import { CircuitGrid } from "./circuit-grid";
import { DragGhost } from "./drag-ghost";
import { GatePalette } from "./gate-palette";
import { ParameterEditor } from "./parameter-editor";
import { ResultsPanel } from "./results-panel";
import { useGateDrag } from "./use-gate-drag";

function init(initialCircuit: string | undefined): BuilderState {
  if (initialCircuit) {
    const parsed = fromQuirkJson(initialCircuit);
    if (parsed.ok) return initialBuilderState(parsed.circuit);
  }
  return initialBuilderState(emptyCircuit());
}

export function CircuitBuilder({ initialCircuit, onCircuitChange, className }: CircuitBuilderProps) {
  const [state, dispatch] = useReducer(builderReducer, initialCircuit, init);
  const [announcement, setAnnouncement] = useState("");
  const present = state.history.present;
  const { selected, armed } = state;

  const request = useMemo<SimulateRequest | null>(
    () =>
      isTrivial(present)
        ? null
        : { circuit: toQuirkJson(present), qubits: present.qubits },
    [present],
  );
  const view = useSimulation(request);

  const exportText = useMemo(() => toQuirkJsonText(present, true), [present]);

  useEffect(() => {
    const text = toQuirkJsonText(present);
    setLiveCircuit(text);
    onCircuitChange?.(text);
  }, [present, onCircuitChange]);

  const placeAt = (gate: GateKey, at: CellRef) => {
    const def = GATES[gate];
    dispatch({ type: "place", gate, at });
    dispatch({ type: "arm", item: null });
    if (def.param !== null || def.defaultSpan > 1) {
      const span = Math.min(def.defaultSpan, present.qubits);
      dispatch({
        type: "select",
        at: { col: at.col, wire: Math.min(at.wire, present.qubits - span) },
      });
    }
    setAnnouncement(`${def.title} placed at q${at.wire}, column ${at.col + 1}`);
  };

  const removeAt = (at: CellRef) => {
    dispatch({ type: "remove", at });
    setAnnouncement(`Removed gate at q${at.wire}, column ${at.col + 1}`);
  };

  const { drag, sourceProps } = useGateDrag({
    onDrop: (payload: DragPayload, over, overGrid) => {
      if (payload.kind === "palette") {
        if (over) placeAt(payload.gate, over);
        return;
      }
      if (over) {
        dispatch({ type: "move", from: payload.from, to: over });
        setAnnouncement(`Moved to q${over.wire}, column ${over.col + 1}`);
      } else if (!overGrid) {
        removeAt(payload.from);
      }
    },
  });

  const onArm = (gate: GateKey) => {
    if (armed?.kind === "palette" && armed.gate === gate) {
      dispatch({ type: "arm", item: null });
      setAnnouncement(`${GATES[gate].title} disarmed`);
    } else {
      dispatch({ type: "arm", item: { kind: "palette", gate } });
      setAnnouncement(`${GATES[gate].title} armed. Tab to the circuit, pick a cell, press Enter.`);
    }
  };

  const onCellActivate = (at: CellRef) => {
    if (armed?.kind === "palette") {
      placeAt(armed.gate, at);
      return;
    }
    if (armed?.kind === "cell") {
      dispatch({ type: "move", from: armed.from, to: at });
      dispatch({ type: "arm", item: null });
      setAnnouncement(`Moved to q${at.wire}, column ${at.col + 1}`);
      return;
    }
    const hit = gateAt(present, at);
    dispatch({ type: "select", at: hit ? hit.top : null });
    if (hit) setAnnouncement(`${GATES[hit.gate.gate].title} selected`);
  };

  const onEscape = () => {
    dispatch({ type: "arm", item: null });
    dispatch({ type: "select", at: null });
  };

  const hit = selected ? gateAt(present, selected) : null;
  const selection = hit ? { at: hit.top, gate: hit.gate } : null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target;
    if (t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === "z" && e.shiftKey) {
      e.preventDefault();
      dispatch({ type: "redo" });
    } else if (k === "z") {
      e.preventDefault();
      dispatch({ type: "undo" });
    } else if (k === "y") {
      e.preventDefault();
      dispatch({ type: "redo" });
    }
  };

  const errorCell: CellRef | null =
    view.error && view.error.col !== undefined && view.error.wire !== undefined
      ? { col: view.error.col, wire: view.error.wire }
      : null;

  return (
    <div className={className} onKeyDown={onKeyDown}>
      <BuilderToolbar
        canUndo={canUndo(state)}
        canRedo={canRedo(state)}
        qubits={present.qubits}
        hasGates={hasGates(present)}
        status={view.status}
        exportText={exportText}
        onUndo={() => dispatch({ type: "undo" })}
        onRedo={() => dispatch({ type: "redo" })}
        onClear={() => {
          dispatch({ type: "clear" });
          setAnnouncement("Circuit cleared");
        }}
        onAddQubit={() => dispatch({ type: "addQubit" })}
        onRemoveQubit={() => dispatch({ type: "removeQubit" })}
        onImport={(text) => {
          const parsed = fromQuirkJson(text);
          if (!parsed.ok) return parsed.error;
          dispatch({ type: "load", circuit: parsed.circuit });
          setAnnouncement("Circuit imported");
          return null;
        }}
      />

      <div className="mt-4 grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div className="space-y-4 xl:row-span-2">
          <GatePalette armed={armed} sourceProps={sourceProps} onArm={onArm} />
          <ParameterEditor
            key={
              selection
                ? `${selection.at.col}:${selection.at.wire}:${selection.gate.arg ?? ""}:${selection.gate.span}`
                : "none"
            }
            selection={selection}
            qubits={present.qubits}
            onArgChange={(arg) => selection && dispatch({ type: "setArg", at: selection.at, arg })}
            onSpanChange={(span) => selection && dispatch({ type: "setSpan", at: selection.at, span })}
            onMove={() => {
              if (!selection) return;
              dispatch({ type: "arm", item: { kind: "cell", from: selection.at } });
              setAnnouncement("Gate armed for moving. Pick a destination cell.");
            }}
            onDelete={() => selection && removeAt(selection.at)}
          />
        </div>
        <CircuitGrid
          circuit={present}
          selected={selected}
          armed={armed}
          drag={drag}
          sourceProps={sourceProps}
          displays={view.data?.displays ?? null}
          errorCell={errorCell}
          onCellActivate={onCellActivate}
          onCellDelete={removeAt}
          onCycleInit={(wire) => dispatch({ type: "cycleInit", wire })}
          onEscape={onEscape}
        />
        <div className="lg:col-span-2 xl:col-span-1 xl:col-start-2">
          <ResultsPanel view={view} isEmpty={request === null} qubits={present.qubits} />
        </div>
      </div>

      <DragGhost drag={drag} />
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
