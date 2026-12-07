import { fromKey, isBlank, toKey, weekStart, type PeriodReview } from "./reviews";
import type { Trade } from "./trades";
import type { Analysis } from "./analyses";

/**
 * The review graph is built only from records that already exist: written reviews, logged trades,
 * chart analyses and their screenshots. A line is drawn only when a real relationship backs it:
 *  - explicit: the record contains the other one (an analysis owns its screenshots);
 *  - inferred: both belong to the same day / week. These are drawn dashed so they are never mistaken for a link
 *    the user made on purpose.
 * Records with no relationship are kept as unlinked nodes instead of being tied to something invented.
 */

export type NodeKind = "review" | "trade" | "analysis" | "shot";
export type EdgeKind = "explicit" | "inferred";

export interface GNode {
  id: string;
  kind: NodeKind;
  label: string;
  /** YYYY-MM-DD */
  date: string;
  r: number;
  x: number;
  y: number;
  weekly?: boolean;
  tone?: "pos" | "neg" | "flat";
  review?: PeriodReview;
  trade?: Trade;
  analysis?: Analysis;
  /** For screenshot nodes */
  parent?: string;
  shotId?: string;
  caption?: string;
  createdAt?: string;
}

export interface GEdge {
  a: string;
  b: string;
  kind: EdgeKind;
}

export interface Graph {
  nodes: GNode[];
  edges: GEdge[];
  adj: Map<string, Set<string>>;
  byId: Map<string, GNode>;
  unlinked: number;
}

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const short = (key: string) => fromKey(key).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function buildGraph(reviews: PeriodReview[], trades: Trade[], analyses: Analysis[]): Graph {
  const nodes: GNode[] = [];
  const edges: GEdge[] = [];
  const byId = new Map<string, GNode>();
  const add = (n: GNode) => {
    nodes.push(n);
    byId.set(n.id, n);
  };

  const dailyByDay = new Map<string, string>();
  const weeklyByStart = new Map<string, string>();
  for (const r of reviews) {
    if (isBlank(r)) continue;
    const id = `r:${r.type}:${r.start}`;
    const weekly = r.type === "weekly";
    add({ id, kind: "review", label: weekly ? `Wk ${short(r.start)}` : short(r.start), date: r.start, r: weekly ? 13 : 9, x: 0, y: 0, weekly, review: r });
    if (weekly) weeklyByStart.set(r.start, id);
    else dailyByDay.set(r.start, id);
  }
  for (const [day, id] of dailyByDay) {
    const w = weeklyByStart.get(toKey(weekStart(fromKey(day))));
    if (w) edges.push({ a: w, b: id, kind: "inferred" });
  }

  for (const t of trades) {
    const d = new Date(t.datetime);
    if (Number.isNaN(d.getTime())) continue;
    const day = toKey(d);
    const id = `t:${t.id}`;
    add({ id, kind: "trade", label: t.ticker, date: day, r: 5, x: 0, y: 0, tone: t.returned > 0 ? "pos" : t.returned < 0 ? "neg" : "flat", trade: t });
    const rid = dailyByDay.get(day);
    if (rid) edges.push({ a: rid, b: id, kind: "inferred" });
  }

  for (const a of analyses) {
    const id = `a:${a.id}`;
    add({ id, kind: "analysis", label: a.name, date: a.day, r: 7, x: 0, y: 0, analysis: a });
    const rid = dailyByDay.get(a.day);
    if (rid) edges.push({ a: rid, b: id, kind: "inferred" });
    for (const s of a.shots) {
      const sid = `s:${a.id}:${s.id}`;
      add({ id: sid, kind: "shot", label: s.caption || "Screenshot", date: a.day, r: 3, x: 0, y: 0, parent: id, shotId: s.id, caption: s.caption, createdAt: s.createdAt, analysis: a });
      edges.push({ a: id, b: sid, kind: "explicit" });
    }
  }

  const adj = new Map<string, Set<string>>();
  for (const n of nodes) adj.set(n.id, new Set());
  for (const e of edges) {
    adj.get(e.a)?.add(e.b);
    adj.get(e.b)?.add(e.a);
  }
  let unlinked = 0;
  for (const n of nodes) if ((adj.get(n.id)?.size ?? 0) === 0) unlinked += 1;
  return { nodes, edges, adj, byId, unlinked };
}

/* ---------- deterministic layout (no simulation: the same data always gives the same picture) ---------- */

const byDateThenId = (a: GNode, b: GNode) => (a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? 1 : -1);

interface Comp {
  ids: string[];
  radius: number;
  local: Map<string, { x: number; y: number }>;
}

function layoutComponent(g: Graph, ids: string[]): Comp {
  const deg = (id: string) => g.adj.get(id)?.size ?? 0;
  const prio = (id: string) => {
    const n = g.byId.get(id)!;
    return n.kind === "review" ? (n.weekly ? 0 : 1) : 2;
  };
  const sorted = [...ids].sort((a, b) => prio(a) - prio(b) || deg(b) - deg(a) || (a < b ? -1 : 1));
  const root = sorted[0];

  const children = new Map<string, string[]>();
  const depthOf = new Map<string, number>([[root, 0]]);
  const queue = [root];
  while (queue.length) {
    const cur = queue.shift()!;
    const kids = [...(g.adj.get(cur) ?? [])]
      .filter((x) => !depthOf.has(x))
      .sort((a, b) => byDateThenId(g.byId.get(a)!, g.byId.get(b)!));
    children.set(cur, kids);
    for (const k of kids) {
      depthOf.set(k, depthOf.get(cur)! + 1);
      queue.push(k);
    }
  }

  const leaves = new Map<string, number>();
  const countLeaves = (id: string): number => {
    const kids = children.get(id) ?? [];
    const n = kids.length ? kids.reduce((t, k) => t + countLeaves(k), 0) : 1;
    leaves.set(id, n);
    return n;
  };
  countLeaves(root);

  // Ring radius grows with how many nodes share a ring, so crowded rings never overlap.
  const perDepth: number[] = [];
  for (const [, d] of depthOf) perDepth[d] = (perDepth[d] ?? 0) + 1;
  const ring: number[] = [0];
  for (let d = 1; d < perDepth.length; d++) ring[d] = Math.max(ring[d - 1] + 74, (perDepth[d] * 15) / (2 * Math.PI));

  const local = new Map<string, { x: number; y: number }>();
  const place = (id: string, a0: number, a1: number, depth: number) => {
    const mid = (a0 + a1) / 2;
    local.set(id, depth === 0 ? { x: 0, y: 0 } : { x: Math.cos(mid) * ring[depth], y: Math.sin(mid) * ring[depth] });
    const kids = children.get(id) ?? [];
    const total = kids.reduce((t, k) => t + leaves.get(k)!, 0);
    let cur = a0;
    for (const k of kids) {
      const span = ((a1 - a0) * leaves.get(k)!) / total;
      place(k, cur, cur + span, depth + 1);
      cur += span;
    }
  };
  place(root, -Math.PI / 2, (3 * Math.PI) / 2, 0);

  return { ids, radius: (ring[ring.length - 1] ?? 0) + 26, local };
}

export function layoutGraph(g: Graph): Bounds {
  const seen = new Set<string>();
  const comps: Comp[] = [];
  const singles: GNode[] = [];
  const ordered = [...g.nodes].sort(byDateThenId);
  for (const n of ordered) {
    if (seen.has(n.id)) continue;
    if ((g.adj.get(n.id)?.size ?? 0) === 0) {
      seen.add(n.id);
      singles.push(n);
      continue;
    }
    const ids: string[] = [];
    const stack = [n.id];
    seen.add(n.id);
    while (stack.length) {
      const cur = stack.pop()!;
      ids.push(cur);
      for (const nb of g.adj.get(cur) ?? []) {
        if (!seen.has(nb)) {
          seen.add(nb);
          stack.push(nb);
        }
      }
    }
    comps.push(layoutComponent(g, ids));
  }
  comps.sort((a, b) => b.radius - a.radius || (a.ids[0] < b.ids[0] ? -1 : 1));

  // Shelf packing: biggest clusters first, rows wrap at a width that keeps the picture roughly landscape.
  const area = comps.reduce((t, c) => t + (2 * c.radius + 50) ** 2, 0);
  const rowW = Math.max(900, Math.sqrt(area) * 1.5);
  let x = 0, y = 0, rowH = 0, maxX = 0;
  for (const c of comps) {
    const w = 2 * c.radius + 50;
    if (x > 0 && x + w > rowW) {
      x = 0;
      y += rowH;
      rowH = 0;
    }
    const cx = x + w / 2, cy = y + w / 2;
    for (const [id, p] of c.local) {
      const node = g.byId.get(id)!;
      node.x = cx + p.x;
      node.y = cy + p.y;
    }
    x += w;
    rowH = Math.max(rowH, w);
    maxX = Math.max(maxX, x);
  }
  let bottom = y + rowH;

  if (singles.length) {
    const gap = comps.length ? 90 : 0;
    const cols = Math.max(1, Math.ceil(Math.sqrt(singles.length * 2)));
    singles.forEach((n, i) => {
      n.x = (i % cols) * 44 + 20;
      n.y = bottom + gap + Math.floor(i / cols) * 44;
    });
    maxX = Math.max(maxX, cols * 44 + 40);
    bottom = bottom + gap + Math.ceil(singles.length / cols) * 44;
  }

  const ox = maxX / 2, oy = bottom / 2;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of g.nodes) {
    n.x -= ox;
    n.y -= oy;
    x0 = Math.min(x0, n.x);
    y0 = Math.min(y0, n.y);
    x1 = Math.max(x1, n.x);
    y1 = Math.max(y1, n.y);
  }
  return g.nodes.length ? { x0, y0, x1, y1 } : { x0: -100, y0: -100, x1: 100, y1: 100 };
}

/* ---------- force-directed layout (organic, like a knowledge graph) ---------- */

export interface Body { id: string; x: number; y: number; vx: number; vy: number; fixed?: boolean; deg: number }

const LINK_LEN = 64;
const hash01 = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
};

/** One physics step: nodes push apart, links pull together, everything is gently drawn to the centre. */
export function stepForces(bodies: Body[], links: [number, number][], alpha: number) {
  const n = bodies.length;
  for (let i = 0; i < n; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < n; j++) {
      const b = bodies[j];
      let dx = b.x - a.x, dy = b.y - a.y;
      let d2 = dx * dx + dy * dy;
      if (d2 > 160000) continue; // far apart: no push
      if (d2 < 1) { dx = (hash01(a.id + b.id) - 0.5) || 0.1; dy = 0.1; d2 = 1; }
      const d = Math.sqrt(d2);
      const f = (520 + (a.deg + b.deg) * 40) / d2;
      const fx = (dx / d) * f * alpha, fy = (dy / d) * f * alpha;
      if (!a.fixed) { a.vx -= fx; a.vy -= fy; }
      if (!b.fixed) { b.vx += fx; b.vy += fy; }
    }
  }
  for (const [ia, ib] of links) {
    const a = bodies[ia], b = bodies[ib];
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const len = LINK_LEN + Math.sqrt(Math.max(a.deg, b.deg)) * 8;
    const k = ((d - len) / d) * 0.07 * alpha * 2.2;
    const fx = dx * k, fy = dy * k;
    if (!a.fixed) { a.vx += fx; a.vy += fy; }
    if (!b.fixed) { b.vx -= fx; b.vy -= fy; }
  }
  for (const b of bodies) {
    if (b.fixed) { b.vx = 0; b.vy = 0; continue; }
    const g = (b.deg === 0 ? 0.012 : 0.0035) * alpha * 2;
    b.vx -= b.x * g;
    b.vy -= b.y * g;
    b.vx *= 0.82; b.vy *= 0.82;
    b.x += b.vx; b.y += b.vy;
  }
}

/** Lays the graph out with the same forces, run to rest. Deterministic: the same records always settle the same way. Sets x, y and r (hubs are larger). */
export function forceLayout(g: Graph): void {
  const idx = new Map<string, number>();
  const bodies: Body[] = g.nodes.map((nd, i) => {
    idx.set(nd.id, i);
    const deg = g.adj.get(nd.id)?.size ?? 0;
    const ang = hash01(nd.id) * Math.PI * 2;
    const rad = 40 + Math.sqrt(i + 1) * 26;
    return { id: nd.id, x: Math.cos(ang) * rad, y: Math.sin(ang) * rad, vx: 0, vy: 0, deg };
  });
  const links: [number, number][] = [];
  for (const e of g.edges) {
    const a = idx.get(e.a), b = idx.get(e.b);
    if (a != null && b != null) links.push([a, b]);
  }
  let alpha = 1;
  for (let t = 0; t < 320; t++) {
    stepForces(bodies, links, alpha);
    alpha = Math.max(0.02, alpha * 0.985);
  }
  g.nodes.forEach((nd, i) => {
    nd.x = bodies[i].x;
    nd.y = bodies[i].y;
    const deg = bodies[i].deg;
    nd.r = nd.kind === "shot" ? 3.4 : Math.min(13, 4.6 + Math.sqrt(deg) * 1.5);
  });
}
