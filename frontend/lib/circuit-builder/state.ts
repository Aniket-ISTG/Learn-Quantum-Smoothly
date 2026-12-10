import { GATES, INIT_CYCLE, MAX_COLUMNS, MAX_QUBITS, MIN_QUBITS, DEFAULT_QUBITS } from "./gates";
import type {
  BuilderAction,
  BuilderState,
  CellRef,
  CircuitState,
  Column,
  InitValue,
  PlacedGate,
} from "./types";

export const HISTORY_LIMIT = 100;

export function emptyCircuit(qubits: number = DEFAULT_QUBITS): CircuitState {
  const n = Math.min(MAX_QUBITS, Math.max(MIN_QUBITS, Math.trunc(qubits)));
  return { qubits: n, init: Array<InitValue>(n).fill(0), columns: [] };
}

export function initialBuilderState(circuit?: CircuitState): BuilderState {
  return {
    history: { past: [], present: circuit ?? emptyCircuit(), future: [] },
    selected: null,
    armed: null,
  };
}

export function gateAt(
  circuit: CircuitState,
  at: CellRef,
): { top: CellRef; gate: PlacedGate } | null {
  const column = circuit.columns[at.col];
  if (!column || at.wire < 0 || at.wire >= column.length) return null;
  for (let w = 0; w <= at.wire; w++) {
    const g = column[w];
    if (g && w + g.span > at.wire) return { top: { col: at.col, wire: w }, gate: g };
  }
  return null;
}

export function hasGates(circuit: CircuitState): boolean {
  return circuit.columns.some((col) => col.some((g) => g !== null));
}

export function isTrivial(circuit: CircuitState): boolean {
  return !hasGates(circuit) && circuit.init.every((v) => v === 0);
}

export function canUndo(state: BuilderState): boolean {
  return state.history.past.length > 0;
}

export function canRedo(state: BuilderState): boolean {
  return state.history.future.length > 0;
}

function cloneColumns(c: CircuitState): Column[] {
  return c.columns.map((col) => col.slice());
}

/** Places g in column `col` (must exist or equal columns.length), clamped, replacing overlaps. */
function placeGate(c: CircuitState, g: PlacedGate, at: CellRef): CircuitState | null {
  if (at.col < 0 || at.col > c.columns.length || at.col >= MAX_COLUMNS) return null;
  if (at.wire < 0 || at.wire >= c.qubits) return null;
  const span = Math.min(g.span, c.qubits);
  const top = Math.min(at.wire, c.qubits - span);
  const columns = cloneColumns(c);
  if (at.col === columns.length) columns.push(Array<PlacedGate | null>(c.qubits).fill(null));
  const col = columns[at.col];
  for (let w = 0; w < c.qubits; w++) {
    const other = col[w];
    if (other && w < top + span && w + other.span > top) col[w] = null;
  }
  col[top] = { ...g, span };
  return { ...c, columns };
}

function removeGate(c: CircuitState, at: CellRef): CircuitState {
  const hit = gateAt(c, at);
  if (!hit) return c;
  const columns = cloneColumns(c);
  columns[hit.top.col][hit.top.wire] = null;
  return { ...c, columns };
}

function dropEmpty(c: CircuitState): CircuitState {
  const columns = c.columns.filter((col) => col.some((g) => g !== null));
  return columns.length === c.columns.length ? c : { ...c, columns };
}

function reduceCircuit(c: CircuitState, action: BuilderAction): CircuitState {
  switch (action.type) {
    case "place": {
      const def = GATES[action.gate];
      const g: PlacedGate = { gate: action.gate, span: def.defaultSpan };
      if (def.defaultArg !== undefined) g.arg = def.defaultArg;
      return placeGate(c, g, action.at) ?? c;
    }
    case "move": {
      const hit = gateAt(c, action.from);
      if (!hit) return c;
      if (hit.top.col === action.to.col && hit.top.wire === action.to.wire) return c;
      return placeGate(removeGate(c, action.from), hit.gate, action.to) ?? c;
    }
    case "remove":
      return removeGate(c, action.at);
    case "setArg": {
      const hit = gateAt(c, action.at);
      const arg = action.arg.trim();
      if (!hit || GATES[hit.gate.gate].param === null || arg === "" || hit.gate.arg === arg) return c;
      const columns = cloneColumns(c);
      columns[hit.top.col][hit.top.wire] = { ...hit.gate, arg };
      return { ...c, columns };
    }
    case "setSpan": {
      const hit = gateAt(c, action.at);
      if (!hit) return c;
      const def = GATES[hit.gate.gate];
      const max = Math.max(def.minSpan, Math.min(def.maxSpan, c.qubits - hit.top.wire));
      const span = Math.min(max, Math.max(def.minSpan, Math.trunc(action.span)));
      if (span === hit.gate.span) return c;
      const columns = cloneColumns(c);
      const col = columns[hit.top.col];
      for (let w = 0; w < c.qubits; w++) {
        const other = col[w];
        if (w !== hit.top.wire && other && w < hit.top.wire + span && w + other.span > hit.top.wire) {
          col[w] = null;
        }
      }
      col[hit.top.wire] = { ...hit.gate, span };
      return { ...c, columns };
    }
    case "addQubit": {
      if (c.qubits >= MAX_QUBITS) return c;
      return {
        qubits: c.qubits + 1,
        init: [...c.init, 0],
        columns: c.columns.map((col) => [...col, null]),
      };
    }
    case "removeQubit": {
      if (c.qubits <= MIN_QUBITS) return c;
      const n = c.qubits - 1;
      const columns = c.columns.map((col) => {
        const next = col.slice(0, n);
        for (let w = 0; w < n; w++) {
          const g = next[w];
          if (g && w + g.span > n) {
            const span = n - w;
            next[w] = span < GATES[g.gate].minSpan ? null : { ...g, span };
          }
        }
        return next;
      });
      return { qubits: n, init: c.init.slice(0, n), columns };
    }
    case "cycleInit": {
      if (action.wire < 0 || action.wire >= c.qubits) return c;
      const i = INIT_CYCLE.indexOf(c.init[action.wire]);
      const init = c.init.slice();
      init[action.wire] = INIT_CYCLE[(i + 1) % INIT_CYCLE.length];
      return { ...c, init };
    }
    case "clear":
      return { qubits: c.qubits, init: Array<InitValue>(c.qubits).fill(0), columns: [] };
    case "load":
      return action.circuit;
    default:
      return c;
  }
}

export function builderReducer(state: BuilderState, action: BuilderAction): BuilderState {
  const { history } = state;
  switch (action.type) {
    case "undo": {
      if (history.past.length === 0) return state;
      const past = history.past.slice(0, -1);
      const present = history.past[history.past.length - 1];
      return {
        history: { past, present, future: [history.present, ...history.future] },
        selected: null,
        armed: null,
      };
    }
    case "redo": {
      if (history.future.length === 0) return state;
      const [present, ...future] = history.future;
      return {
        history: { past: [...history.past, history.present], present, future },
        selected: null,
        armed: null,
      };
    }
    case "select": {
      const hit = action.at ? gateAt(history.present, action.at) : null;
      const selected = hit ? hit.top : null;
      const same =
        selected === null
          ? state.selected === null
          : state.selected !== null &&
            state.selected.col === selected.col &&
            state.selected.wire === selected.wire;
      return same ? state : { ...state, selected };
    }
    case "arm":
      return state.armed === action.item ? state : { ...state, armed: action.item };
    default: {
      const reduced = reduceCircuit(history.present, action);
      const next = dropEmpty(reduced);
      if (next === history.present || JSON.stringify(next) === JSON.stringify(history.present)) {
        return state;
      }
      let sel = state.selected;
      if (sel !== null && next.columns.length !== reduced.columns.length) {
        const isEmpty = (col: readonly unknown[]) => col.every((g) => g === null);
        if (reduced.columns[sel.col] === undefined || isEmpty(reduced.columns[sel.col])) {
          sel = null;
        } else {
          const dropped = reduced.columns.slice(0, sel.col).filter(isEmpty).length;
          sel = { col: sel.col - dropped, wire: sel.wire };
        }
      }
      const hit = sel === null ? null : gateAt(next, sel);
      const keep = sel !== null && hit !== null && hit.top.col === sel.col && hit.top.wire === sel.wire;
      const armed = state.armed?.kind === "cell" ? null : state.armed;
      return {
        history: {
          past: [...history.past, history.present].slice(-HISTORY_LIMIT),
          present: next,
          future: [],
        },
        selected: keep ? sel : null,
        armed,
      };
    }
  }
}
