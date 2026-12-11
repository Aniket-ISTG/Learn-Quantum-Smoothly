import type {
  CSSProperties,
  DragEvent,
  MouseEvent,
  PointerEvent,
} from "react";

export type GateKey =
  | "H"
  | "X"
  | "Y"
  | "Z"
  | "S"
  | "Sdg"
  | "T"
  | "Tdg"
  | "SqrtX"
  | "Rx"
  | "Ry"
  | "Rz"
  | "Phase"
  | "Swap"
  | "Control"
  | "AntiControl"
  | "Measure"
  | "Bloch"
  | "Chance"
  | "Amps"
  | "Density"
  | "QFT"
  | "QFTdg"
  | "Inc"
  | "Dec"
  | "AddA"
  | "SubA"
  | "InputA";

export type GateFamily =
  | "basic"
  | "rotation"
  | "link"
  | "measure"
  | "display"
  | "arithmetic";

export interface GateDef {
  key: GateKey;
  label: string;
  title: string;
  family: GateFamily;
  minSpan: number;
  maxSpan: number;
  defaultSpan: number;
  param: "angle" | null;
  defaultArg?: string;
}

export type InitValue = 0 | 1 | "+" | "-" | "i" | "-i";

export interface PlacedGate {
  gate: GateKey;
  span: number;
  arg?: string;
}

/** One entry per wire. Covered cells of a multi-wire gate are null. */
export type Column = (PlacedGate | null)[];

export interface CircuitState {
  qubits: number;
  init: InitValue[];
  columns: Column[];
}

export interface CellRef {
  col: number;
  wire: number;
}

export type ArmedItem =
  | { kind: "palette"; gate: GateKey }
  | { kind: "cell"; from: CellRef };

export interface History {
  past: CircuitState[];
  present: CircuitState;
  future: CircuitState[];
}

export interface BuilderState {
  history: History;
  selected: CellRef | null;
  armed: ArmedItem | null;
}

export type BuilderAction =
  | { type: "place"; gate: GateKey; at: CellRef }
  | { type: "move"; from: CellRef; to: CellRef }
  | { type: "remove"; at: CellRef }
  | { type: "setArg"; at: CellRef; arg: string }
  | { type: "setSpan"; at: CellRef; span: number }
  | { type: "addQubit" }
  | { type: "removeQubit" }
  | { type: "cycleInit"; wire: number }
  | { type: "clear" }
  | { type: "load"; circuit: CircuitState }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "select"; at: CellRef | null }
  | { type: "arm"; item: ArmedItem | null };

// API mirror of contracts.md "Backend"

export type GateEntry = 1 | null | string | { id: string; arg?: string | number };

export interface QuirkCircuit {
  cols: GateEntry[][];
  init?: InitValue[];
}

export interface SimulateRequest {
  circuit: QuirkCircuit;
  qubits?: number;
}

export type Complex = [number, number];

export interface Bloch {
  x: number;
  y: number;
  z: number;
}

export interface Display {
  col: number;
  wire: number;
  span: number;
  kind: "bloch" | "chance" | "amps" | "density";
  conditionProbability: number;
  bloch?: Bloch | null;
  probabilities?: number[] | null;
  pure?: boolean | null;
  amplitudes?: Complex[] | null;
  density?: Complex[][] | null;
}

export interface SimulateResponse {
  qubits: number;
  probabilities: number[];
  amplitudes: Complex[];
  bloch: Bloch[];
  displays: Display[];
  measurements: { col: number; wire: number; p1: number }[];
  measuredWires: number[];
  measurementDistribution: Record<string, number>;
}

export interface SimulateErrorBody {
  error: string;
  code: string;
  col?: number;
  wire?: number;
}

// Client state

export interface SimulateFailure {
  kind: "network" | "timeout" | "http" | "invalid-response";
  message: string;
  status?: number;
  code?: string;
  col?: number;
  wire?: number;
}

export type SimulationStatus = "idle" | "loading" | "success" | "error";

export interface SimulationView {
  status: SimulationStatus;
  data: SimulateResponse | null;
  error: SimulateFailure | null;
  retry: () => void;
}

// Drag

export type DragPayload =
  | { kind: "palette"; gate: GateKey }
  | { kind: "cell"; from: CellRef; gate: PlacedGate };

export interface DragState {
  payload: DragPayload;
  x: number;
  y: number;
  over: CellRef | null;
  overGrid: boolean;
}

export interface GateSourceProps {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: PointerEvent<HTMLElement>) => void;
  onClickCapture: (e: MouseEvent<HTMLElement>) => void;
  onDragStart: (e: DragEvent<HTMLElement>) => void;
  style: CSSProperties;
}

// Props

export interface GateTileProps {
  gate: GateKey;
  span?: number;
  arg?: string;
  tone?: "idle" | "armed" | "selected" | "error" | "ghost";
}

export interface GatePaletteProps {
  armed: ArmedItem | null;
  sourceProps: (payload: DragPayload) => GateSourceProps;
  onArm: (gate: GateKey) => void;
}

export interface DragGhostProps {
  drag: DragState | null;
}

export interface CircuitGridProps {
  circuit: CircuitState;
  selected: CellRef | null;
  armed: ArmedItem | null;
  drag: DragState | null;
  sourceProps: (payload: DragPayload) => GateSourceProps;
  displays: Display[] | null;
  errorCell: CellRef | null;
  onCellActivate: (at: CellRef) => void;
  onCellDelete: (at: CellRef) => void;
  /** Resize a multi-wire gate from the canvas. */
  onCellResize?: (at: CellRef, span: number) => void;
  onCycleInit: (wire: number) => void;
  onEscape: () => void;
}

export interface DisplayReadoutProps {
  gate: PlacedGate;
  display: Display | null;
}

export interface BlochPanelProps {
  bloch: Bloch[];
  measuredWires: number[];
}

export interface ResultsPanelProps {
  view: SimulationView;
  isEmpty: boolean;
  qubits: number;
}

export interface BuilderToolbarProps {
  canUndo: boolean;
  canRedo: boolean;
  qubits: number;
  hasGates: boolean;
  status: SimulationStatus;
  exportText: string;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onAddQubit: () => void;
  onRemoveQubit: () => void;
  /** Returns an error message, or null on success. */
  onImport: (text: string) => string | null;
}

export interface ParameterEditorProps {
  selection: { at: CellRef; gate: PlacedGate } | null;
  qubits: number;
  onArgChange: (arg: string) => void;
  onSpanChange: (span: number) => void;
  onMove: () => void;
  onDelete: () => void;
}

export interface CircuitBuilderProps {
  initialCircuit?: string;
  onCircuitChange?: (json: string) => void;
  className?: string;
}
