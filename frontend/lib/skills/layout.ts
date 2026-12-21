import dagre from "@dagrejs/dagre";

export interface LayoutEdgeIn {
  from: string;
  to: string;
}

export interface LayoutOptions {
  nodeW?: number;
  nodeH?: number;
  rankdir?: "LR" | "TB";
}

export interface SkillMapLayout {
  width: number;
  height: number;
  nodes: { id: string; x: number; y: number; w: number; h: number }[];
  edges: { from: string; to: string; points: { x: number; y: number }[] }[];
}

const NODE_SEP = 24;
const RANK_SEP = 64;
const MARGIN = 16;

/** Coordinates for the skill map. Dagre places boxes and routes edges; drawing is left to the caller. */
export function layoutSkillMap(
  nodes: { id: string }[],
  edges: LayoutEdgeIn[],
  o: LayoutOptions = {},
): SkillMapLayout {
  const w = o.nodeW ?? 168;
  const h = o.nodeH ?? 56;
  if (nodes.length === 0) return { width: 0, height: 0, nodes: [], edges: [] };

  const g = new dagre.graphlib.Graph();
  g.setGraph({
    rankdir: o.rankdir ?? "LR",
    nodesep: NODE_SEP,
    ranksep: RANK_SEP,
    marginx: MARGIN,
    marginy: MARGIN,
  });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) g.setNode(n.id, { width: w, height: h });
  const known = new Set(nodes.map((n) => n.id));
  const used = edges.filter((e) => known.has(e.from) && known.has(e.to));
  for (const e of used) g.setEdge(e.from, e.to);

  dagre.layout(g);

  const graph = g.graph();
  return {
    width: Math.ceil(graph.width ?? 0),
    height: Math.ceil(graph.height ?? 0),
    nodes: nodes.map((n) => {
      const p = g.node(n.id);
      return { id: n.id, x: Math.round(p.x - w / 2), y: Math.round(p.y - h / 2), w, h };
    }),
    edges: used.map((e) => ({
      from: e.from,
      to: e.to,
      points: (g.edge(e.from, e.to).points ?? []).map((p: { x: number; y: number }) => ({ x: p.x, y: p.y })),
    })),
  };
}

/** Every concept reachable by following prerequisite edges backwards from `id`. Excludes `id`. */
export function prerequisitesOf(id: string, edges: LayoutEdgeIn[]): Set<string> {
  const parents = new Map<string, string[]>();
  for (const e of edges) {
    const list = parents.get(e.to);
    if (list) list.push(e.from);
    else parents.set(e.to, [e.from]);
  }
  const seen = new Set<string>();
  const stack = [id];
  while (stack.length > 0) {
    const cur = stack.pop() as string;
    for (const p of parents.get(cur) ?? []) {
      if (p !== id && !seen.has(p)) {
        seen.add(p);
        stack.push(p);
      }
    }
  }
  return seen;
}

/** Items grouped by module in the given module order. Empty modules are dropped; unknown modules go last. */
export function groupByModule<T extends { moduleId: string }>(
  items: T[],
  order: readonly string[],
): { moduleId: string; items: T[] }[] {
  const buckets = new Map<string, T[]>();
  for (const m of order) buckets.set(m, []);
  for (const it of items) {
    const list = buckets.get(it.moduleId);
    if (list) list.push(it);
    else buckets.set(it.moduleId, [it]);
  }
  return [...buckets]
    .filter(([, list]) => list.length > 0)
    .map(([moduleId, list]) => ({ moduleId, items: list }));
}
