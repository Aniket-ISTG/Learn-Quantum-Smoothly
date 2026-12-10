"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { Dispatch, KeyboardEvent } from "react";
import { setLiveCircuit } from "@/lib/circuit-tracker";
import { GATES, MAX_QUBITS } from "@/lib/circuit-builder/gates";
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
  BuilderAction,
  BuilderState,
  BuilderToolbarProps,
  CellRef,
  CircuitGridProps,
  CircuitState,
  DragPayload,
  DragState,
  GateKey,
  GatePaletteProps,
  ParameterEditorProps,
  QuirkCircuit,
  ResultsPanelProps,
  SimulateRequest,
  SimulationView,
} from "@/lib/circuit-builder/types";
import { useSimulation } from "@/lib/circuit-builder/use-simulation";
import { useGateDrag } from "./use-gate-drag";

export interface UseCircuitBuilderOptions {
  initialCircuit?: QuirkCircuit | string;
  minQubits?: number;
  trackLive?: boolean;
  onChange?: (c: QuirkCircuit) => void;
}

export interface UseCircuitBuilderResult {
  circuit: CircuitState;
  quirk: QuirkCircuit;
  view: SimulationView;
  isEmpty: boolean;
  dispatch: Dispatch<BuilderAction>;
  load: (c: QuirkCircuit | string) => string | null;
  paletteProps: GatePaletteProps;
  gridProps: CircuitGridProps;
  paramProps: ParameterEditorProps & { key: string };
  toolbarProps: BuilderToolbarProps;
  resultsProps: ResultsPanelProps;
  drag: DragState | null;
  announcement: string;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}

function pad(c: CircuitState, minQubits: number | undefined): CircuitState {
  const target = Math.min(MAX_QUBITS, Math.trunc(minQubits ?? 0));
  if (c.qubits >= target) return c;
  const extra = target - c.qubits;
  return {
    qubits: target,
    init: [...c.init, ...Array<0>(extra).fill(0)],
    columns: c.columns.map((col) => [...col, ...Array<null>(extra).fill(null)]),
  };
}

function init(args: { initialCircuit?: QuirkCircuit | string; minQubits?: number }): BuilderState {
  if (args.initialCircuit) {
    const parsed = fromQuirkJson(args.initialCircuit);
    if (parsed.ok) return initialBuilderState(pad(parsed.circuit, args.minQubits));
  }
  return initialBuilderState(pad(emptyCircuit(), args.minQubits));
}

export function useCircuitBuilder(opts: UseCircuitBuilderOptions = {}): UseCircuitBuilderResult {
  const { initialCircuit, minQubits, trackLive = true, onChange } = opts;
  const [state, dispatch] = useReducer(builderReducer, { initialCircuit, minQubits }, init);
  const [announcement, setAnnouncement] = useState("");
  const present = state.history.present;
  const { selected, armed } = state;

  const request = useMemo<SimulateRequest | null>(
    () => (isTrivial(present) ? null : { circuit: toQuirkJson(present), qubits: present.qubits }),
    [present],
  );
  const view = useSimulation(request);

  const quirk = useMemo(() => toQuirkJson(present), [present]);
  const exportText = useMemo(() => toQuirkJsonText(present, true), [present]);

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    if (trackLive) setLiveCircuit(toQuirkJsonText(present));
    onChangeRef.current?.(toQuirkJson(present));
  }, [present, trackLive]);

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

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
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

  const load = useCallback(
    (c: QuirkCircuit | string): string | null => {
      const parsed = fromQuirkJson(c);
      if (!parsed.ok) return parsed.error;
      dispatch({ type: "load", circuit: pad(parsed.circuit, minQubits) });
      setAnnouncement("Circuit imported");
      return null;
    },
    [minQubits],
  );

  return {
    circuit: present,
    quirk,
    view,
    isEmpty: request === null,
    dispatch,
    load,
    paletteProps: { armed, sourceProps, onArm },
    gridProps: {
      circuit: present,
      selected,
      armed,
      drag,
      sourceProps,
      displays: view.data?.displays ?? null,
      errorCell,
      onCellActivate,
      onCellDelete: removeAt,
      onCycleInit: (wire: number) => dispatch({ type: "cycleInit", wire }),
      onEscape,
    },
    paramProps: {
      key: selection
        ? `${selection.at.col}:${selection.at.wire}:${selection.gate.arg ?? ""}:${selection.gate.span}`
        : "none",
      selection,
      qubits: present.qubits,
      onArgChange: (arg) => selection && dispatch({ type: "setArg", at: selection.at, arg }),
      onSpanChange: (span) => selection && dispatch({ type: "setSpan", at: selection.at, span }),
      onMove: () => {
        if (!selection) return;
        dispatch({ type: "arm", item: { kind: "cell", from: selection.at } });
        setAnnouncement("Gate armed for moving. Pick a destination cell.");
      },
      onDelete: () => selection && removeAt(selection.at),
    },
    toolbarProps: {
      canUndo: canUndo(state),
      canRedo: canRedo(state),
      qubits: present.qubits,
      hasGates: hasGates(present),
      status: view.status,
      exportText,
      onUndo: () => dispatch({ type: "undo" }),
      onRedo: () => dispatch({ type: "redo" }),
      onClear: () => {
        dispatch({ type: "clear" });
        setAnnouncement("Circuit cleared");
      },
      onAddQubit: () => dispatch({ type: "addQubit" }),
      onRemoveQubit: () => dispatch({ type: "removeQubit" }),
      onImport: load,
    },
    resultsProps: { view, isEmpty: request === null, qubits: present.qubits },
    drag,
    announcement,
    onKeyDown,
  };
}
