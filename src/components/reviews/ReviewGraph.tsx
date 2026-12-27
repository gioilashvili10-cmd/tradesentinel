import { syncedSet, syncedRemove } from "@/lib/storage";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Maximize2, Minus, Plus, RotateCcw, Search, X } from "lucide-react";
import { buildGraph, forceLayout, stepForces, type Body, type GNode, type NodeKind } from "@/lib/review-graph";
import { loadTrades, type Trade } from "@/lib/trades";
import { fetchShotImage, loadAnalyses, onAnalysesChange, STATUS_META, type Analysis } from "@/lib/analyses";
import { fromKey, type PeriodReview, type ReviewType } from "@/lib/reviews";
import { fmtMoney } from "@/lib/format";
import { OrbitMark } from "@/components/OrbitMark";

interface Props {
  reviews: PeriodReview[];
  /** Controls shown first in the toolbar (the view switch). */
  lead: ReactNode;
  onOpenReview: (type: ReviewType, start: string) => void;
  onOpenAnalysis: (id: string) => void;
  onWrite?: () => void;
  /** Limit the graph to these record types (default: all). Trades are only loaded when included. */
  kinds?: NodeKind[];
  /** Controlled selection (the file explorer shares it). */
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  /** Ask the graph to select and centre a node (for example from the explorer). */
  focusId?: string | null;
  focusNonce?: number;
  emptyTitle?: string;
  emptyText?: string;
  emptyAction?: string;
  /** Fill the height of the parent instead of using a fixed height (large screens). */
  fill?: boolean;
}

interface Cam {
  x: number;
  y: number;
  k: number;
}

const POS_KEY = "ts-review-graph-pos-v2";
const KIND_LABEL: Record<NodeKind, string> = { review: "Reviews", trade: "Trades", analysis: "Analyses", shot: "Screenshots" };
const KIND_ONE: Record<NodeKind, string> = { review: "Review", trade: "Trade", analysis: "Analysis", shot: "Screenshot" };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const reduced = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};
const dateText = (key: string) => fromKey(key).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const TINT = "rgba(var(--tint-rgb),";
/** Greys only: a call that came true is bright, one still open is mid, one without a call is dim, a wrong one is hollow. */
const TONE: Record<string, number> = { correct: 0.96, partial: 0.72, in_progress: 0.52, no_prediction: 0.32, incorrect: 0.3 };
const toneOf = (status: string) => `${TINT}${TONE[status] ?? 0.4})`;
const hashPhase = (id: string) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  const f = (k: number) => (((h >>> 0) >> k) % 1000) / 1000;
  return { a: f(0), b: f(3), p: f(5) * Math.PI * 2, q: f(7) * Math.PI * 2 };
};
const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function hay(n: GNode): string {
  const parts: string[] = [n.label, n.date, KIND_ONE[n.kind]];
  if (n.review) parts.push(n.review.mood ?? "", n.review.wentWell, n.review.mistakes, n.review.lessons, n.review.plan);
  if (n.trade) parts.push(n.trade.direction, n.trade.session ?? "", n.trade.notes ?? "", ...(n.trade.psychTags ?? []));
  if (n.analysis) parts.push(n.analysis.notes, n.analysis.bias ?? "", n.analysis.result);
  return parts.join(" ").toLowerCase();
}

export function ReviewGraph({ reviews, lead, onOpenReview, onOpenAnalysis, onWrite, kinds, selected: selectedProp, onSelect, focusId, focusNonce, emptyTitle, emptyText, emptyAction, fill }: Props) {
  const navigate = useNavigate();
  const [trades, setTrades] = useState<Trade[]>([]);
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  useEffect(() => {
    const t = () => setTrades(loadTrades(false));
    const a = () => setAnalyses(loadAnalyses());
    t();
    a();
    window.addEventListener("ts-trades-change", t);
    const off = onAnalysesChange(a);
    return () => {
      window.removeEventListener("ts-trades-change", t);
      off();
    };
  }, []);

  const built = useMemo(() => {
    const g = buildGraph(reviews, kinds && !kinds.includes("trade") ? [] : trades, analyses);
    forceLayout(g);
    return g;
  }, [reviews, trades, analyses, kinds]);

  // Positions the user dragged, remembered on this device. Everything else comes from the stable layout.
  const [pos, setPos] = useState<Record<string, { x: number; y: number }>>(() => {
    try { return JSON.parse(localStorage.getItem(POS_KEY) || "{}"); } catch { return {}; }
  });
  // At rest the whole web breathes: every node drifts a few pixels on its own slow path.
  const [drift, setDrift] = useState(0);
  const driftOn = useRef(true);
  const place = useCallback((n: GNode) => {
    const p = pos[n.id] ?? n;
    if (!drift) return p;
    const h = hashPhase(n.id);
    return { x: p.x + Math.sin(drift * (0.00055 + h.a * 0.0003) + h.p) * 7, y: p.y + Math.cos(drift * (0.00047 + h.b * 0.0003) + h.q) * 7 };
  }, [pos, drift]);
  const posRef = useRef(pos);
  posRef.current = pos;
  // Live physics while a node is dragged: the nodes it is linked to follow, like a web being pulled.
  const sim = useRef<{ raf: number; alpha: number; fixed: string | null; vel: Map<string, { vx: number; vy: number }> }>({ raf: 0, alpha: 0, fixed: null, vel: new Map() });
  const builtRef = useRef(built);
  builtRef.current = built;
  const runSim = useCallback(() => {
    const st = sim.current;
    if (st.raf) return;
    const frame = () => {
      const g = builtRef.current;
      const idx = new Map<string, number>();
      const bodies: Body[] = g.nodes.map((nd, i) => {
        idx.set(nd.id, i);
        const p = posRef.current[nd.id] ?? nd;
        const v = st.vel.get(nd.id);
        return { id: nd.id, x: p.x, y: p.y, vx: v?.vx ?? 0, vy: v?.vy ?? 0, fixed: nd.id === st.fixed, deg: g.adj.get(nd.id)?.size ?? 0 };
      });
      const links: [number, number][] = [];
      for (const e of g.edges) { const a = idx.get(e.a), b = idx.get(e.b); if (a != null && b != null) links.push([a, b]); }
      stepForces(bodies, links, st.alpha);
      const next: Record<string, { x: number; y: number }> = { ...posRef.current };
      for (const b of bodies) {
        st.vel.set(b.id, { vx: b.vx, vy: b.vy });
        if (!b.fixed) next[b.id] = { x: b.x, y: b.y };
      }
      posRef.current = next;
      setPos(next);
      st.alpha = st.fixed ? 0.3 : st.alpha * 0.95;
      if (!st.fixed && st.alpha < 0.03) { st.raf = 0; st.vel.clear(); return; }
      st.raf = requestAnimationFrame(frame);
    };
    st.raf = requestAnimationFrame(frame);
  }, []);
  useEffect(() => () => cancelAnimationFrame(sim.current.raf), []);
  useEffect(() => {
    if (reduced()) return;
    let id = 0, last = 0;
    const tick = (now: number) => {
      if (now - last > 33 && driftOn.current && !document.hidden && !drag.current && !sim.current.raf) {
        last = now;
        setDrift(now);
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);

  const [hidden, setHidden] = useState<Set<NodeKind>>(new Set());
  const [query, setQuery] = useState("");
  const [selInner, setSelInner] = useState<string | null>(null);
  const controlled = selectedProp !== undefined;
  const selected = controlled ? selectedProp : selInner;
  const setSelected = (v: string | null | ((s: string | null) => string | null)) => {
    const next = typeof v === "function" ? v(selected) : v;
    if (!controlled) setSelInner(next);
    onSelect?.(next);
  };
  const [hover, setHover] = useState<string | null>(null);

  const boxRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cam, setCam] = useState<Cam>({ x: 0, y: 0, k: 1 });
  const camRef = useRef(cam);
  camRef.current = cam;
  const raf = useRef(0);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const animateTo = useCallback((t: Cam, animate = true) => {
    cancelAnimationFrame(raf.current);
    if (!animate || reduced()) {
      setCam(t);
      return;
    }
    const f = camRef.current;
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 240);
      const e = 1 - Math.pow(1 - p, 3);
      setCam({ x: f.x + (t.x - f.x) * e, y: f.y + (t.y - f.y) * e, k: f.k + (t.k - f.k) * e });
      if (p < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const visible = useMemo(() => built.nodes.filter((n) => !hidden.has(n.kind)), [built, hidden]);
  const visibleIds = useMemo(() => new Set(visible.map((n) => n.id)), [visible]);

  const fit = useCallback((animate = true) => {
    if (!size.w || !size.h) return;
    const list = visible.length ? visible : built.nodes;
    if (!list.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of list) {
      const p = place(n);
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    }
    const pad = 64;
    const k = clamp(Math.min((size.w - pad * 2) / Math.max(1, x1 - x0), (size.h - pad * 2) / Math.max(1, y1 - y0)), 0.15, 4);
    animateTo({ k, x: size.w / 2 - ((x0 + x1) / 2) * k, y: size.h / 2 - ((y0 + y1) / 2) * k }, animate);
  }, [size, visible, built, place, animateTo]);

  const touched = useRef(false);
  const fitted = useRef(false);
  useEffect(() => {
    if (!fitted.current && size.w > 0 && built.nodes.length > 0) {
      fitted.current = true;
      fit(false);
    }
  }, [size, built, fit]);

  useEffect(() => {
    if (fitted.current && !touched.current && size.w > 0 && size.h > 0) fit(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, size.h]);

  const zoomBy = (f: number) => {
    touched.current = true;
    const c = camRef.current;
    const k = clamp(c.k * f, 0.12, 3);
    const r = k / c.k;
    const mx = size.w / 2, my = size.h / 2;
    animateTo({ k, x: mx - (mx - c.x) * r, y: my - (my - c.y) * r });
  };

  // Wheel zoom needs a non-passive listener to stop the page from scrolling underneath.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      touched.current = true;
      cancelAnimationFrame(raf.current);
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      const c = camRef.current;
      const k = clamp(c.k * Math.exp(-e.deltaY * 0.0015), 0.12, 3);
      const r = k / c.k;
      setCam({ k, x: mx - (mx - c.x) * r, y: my - (my - c.y) * r });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [built.nodes.length]);

  /* ---------- pointer: pan the canvas, drag nodes, click to select ---------- */
  const drag = useRef<null | { type: "pan" | "node"; id?: string; sx: number; sy: number; ox: number; oy: number; moved: boolean }>(null);
  const onDownBg = (e: React.PointerEvent<SVGSVGElement>) => {
    touched.current = true;
    cancelAnimationFrame(raf.current);
    svgRef.current?.setPointerCapture(e.pointerId);
    drag.current = { type: "pan", sx: e.clientX, sy: e.clientY, ox: camRef.current.x, oy: camRef.current.y, moved: false };
  };
  const onDownNode = (e: React.PointerEvent, n: GNode) => {
    e.stopPropagation();
    cancelAnimationFrame(raf.current);
    svgRef.current?.setPointerCapture(e.pointerId);
    const p = posRef.current[n.id] ?? n;
    drag.current = { type: "node", id: n.id, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, moved: false };
    sim.current.fixed = n.id;
    sim.current.alpha = 0.3;
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    d.moved = true;
    if (d.type === "pan") setCam({ ...camRef.current, x: d.ox + dx, y: d.oy + dy });
    else if (d.id) {
      const np = { x: d.ox + dx / camRef.current.k, y: d.oy + dy / camRef.current.k };
      posRef.current = { ...posRef.current, [d.id]: np };
      setPos(posRef.current);
      sim.current.fixed = d.id;
      runSim();
    }
  };
  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    sim.current.fixed = null;
    try { svgRef.current?.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    if (!d) return;
    if (d.type === "node" && d.id) {
      if (!d.moved) setSelected((s) => (s === d.id ? null : (d.id as string)));
      else {
        try { syncedSet(POS_KEY, JSON.stringify(posRef.current)); } catch { /* storage blocked */ }
      }
    } else if (d.type === "pan" && !d.moved) setSelected(null);
  };
  // persist after the last drag state has landed
  useEffect(() => {
    const t = window.setTimeout(() => {
      try { syncedSet(POS_KEY, JSON.stringify(pos)); } catch { /* storage blocked */ }
    }, 400);
    return () => window.clearTimeout(t);
  }, [pos]);

  const resetLayout = () => {
    setPos({});
    try { syncedRemove(POS_KEY); } catch { /* storage blocked */ }
    window.setTimeout(() => fit(), 0);
  };

  const centerOn = useCallback((id: string) => {
    const n = built.byId.get(id);
    if (!n) return;
    const p = place(n);
    const k = Math.max(camRef.current.k, 1);
    animateTo({ k, x: size.w / 2 - p.x * k, y: size.h / 2 - p.y * k });
  }, [built, place, animateTo, size]);

  useEffect(() => {
    if (focusId && size.w > 0) centerOn(focusId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, focusNonce]);

  /* ---------- search + focus ---------- */
  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return null;
    const s = new Set<string>();
    for (const n of visible) if (hay(n).includes(q)) s.add(n.id);
    return s;
  }, [q, visible]);

  const focus = selected && visibleIds.has(selected) ? selected : null;
  // What is lit: the selected node, or whichever node the pointer rests on. Its links and neighbours glow; the rest steps back.
  const lit = focus ?? (hover && visibleIds.has(hover) ? hover : null);
  const neigh = lit ? built.adj.get(lit) ?? new Set<string>() : null;

  const edgePaths = useMemo(() => {
    const strong: string[] = [], solid: string[] = [], dashed: string[] = [];
    const pulses: { x: number; y: number; o: number; hot: boolean }[] = [];
    const calm = reduced() || !!matches;
    let n = 0;
    for (const e of built.edges) {
      if (!visibleIds.has(e.a) || !visibleIds.has(e.b)) continue;
      const a = built.byId.get(e.a)!, b = built.byId.get(e.b)!;
      const pa = place(a), pb = place(b);
      // a gentle bow on every link, side picked by the ids so it stays put
      const h = hashPhase(e.a + e.b);
      const dx = pb.x - pa.x, dy = pb.y - pa.y;
      const len = Math.hypot(dx, dy) || 1;
      const bow = (h.a > 0.5 ? 1 : -1) * Math.min(26, len * 0.14);
      const cx = (pa.x + pb.x) / 2 - (dy / len) * bow, cy = (pa.y + pb.y) / 2 + (dx / len) * bow;
      const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}Q${cx.toFixed(1)},${cy.toFixed(1)} ${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
      const hot = !!lit && (e.a === lit || e.b === lit);
      if (hot) strong.push(seg);
      else (e.kind === "explicit" ? solid : dashed).push(seg);
      // tiny lights travelling along some links: all of them on the focused node, a sparse few elsewhere
      if (!calm && drift && (hot || (!lit && e.kind === "explicit" && n++ % 4 === 0 && pulses.length < 60))) {
        const t = (drift * (hot ? 0.00028 : 0.00011) + h.b + h.a) % 1;
        const u = 1 - t;
        pulses.push({ x: u * u * pa.x + 2 * u * t * cx + t * t * pb.x, y: u * u * pa.y + 2 * u * t * cy + t * t * pb.y, o: Math.sin(Math.PI * t), hot });
      }
    }
    return { strong: strong.join(""), solid: solid.join(""), dashed: dashed.join(""), pulses };
  }, [built, visibleIds, place, lit, drift, matches]);

  const counts = useMemo(() => {
    const c: Record<NodeKind, number> = { review: 0, trade: 0, analysis: 0, shot: 0 };
    for (const n of built.nodes) c[n.kind] += 1;
    return c;
  }, [built]);

  const toggleKind = (k: NodeKind) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setSelected(null);
    else if (e.target instanceof HTMLInputElement) return;
    else if (e.key === "0") fit();
    else if (e.key === "+" || e.key === "=") zoomBy(1.3);
    else if (e.key === "-") zoomBy(1 / 1.3);
  };

  const sel = selected ? built.byId.get(selected) ?? null : null;
  const hov = hover ? built.byId.get(hover) ?? null : null;
  const hp = hov ? place(hov) : null;

  /** Sphere lighting on top of the flat fill: terminator shade, bounced light underneath, soft specular. Light comes from the upper left. */
  const orbLight = (r: number, dark = false) => (
    <g style={{ pointerEvents: "none" }}>
      <circle r={r} style={{ fill: dark ? "url(#rg-onyx)" : "url(#rg-orb)" }} />
      {r >= 3.5 && <circle r={r} style={{ fill: "url(#rg-bounce)" }} />}
      {r >= 4 && <ellipse cx={-r * 0.34} cy={-r * 0.4} rx={r * 0.38} ry={r * 0.24} transform={`rotate(-38 ${-r * 0.34} ${-r * 0.4})`} style={{ fill: "url(#rg-spec)", opacity: 0.95 }} />}
    </g>
  );

  const nodeFill = (n: GNode) =>
    n.kind === "analysis" && n.analysis
      ? toneOf(n.analysis.status)
      : n.kind === "trade"
      ? n.tone === "pos" ? `${TINT}0.9)` : n.tone === "neg" ? `${TINT}0.3)` : `${TINT}0.5)`
      : `${TINT}0.92)`;

  // Labels: hubs first, never on top of each other. The focused node and its neighbours always win a place.
  const labelIds = useMemo(() => {
    const out = new Set<string>();
    const cand: { id: string; pri: number; x: number; y: number; w: number }[] = [];
    for (const n of visible) {
      const isSel = n.id === focus, isNb = !!neigh && neigh.has(n.id), isHov = n.id === hover, isMatch = matches?.has(n.id) ?? false;
      const hub = n.kind === "analysis" || n.kind === "review";
      const want = isSel || isHov || isNb || isMatch || (hub ? cam.k >= 0.5 : cam.k >= 1.7);
      if (!want) continue;
      const p = place(n);
      const label = n.label.length > 22 ? 22 : n.label.length;
      cand.push({ id: n.id, pri: (isSel || isHov ? 1e6 : 0) + (isNb || isMatch ? 1e4 : 0) + n.r * 10 + (built.adj.get(n.id)?.size ?? 0), x: p.x * cam.k + cam.x, y: p.y * cam.k + cam.y + (n.r + 13) * cam.k, w: label * 5.9 * cam.k });
    }
    cand.sort((a, b) => b.pri - a.pri);
    const placed: { x: number; y: number; w: number }[] = [];
    for (const c of cand) {
      const h = 13 * cam.k;
      const clash = c.pri < 1e6 && placed.some((q) => Math.abs(q.x - c.x) < (q.w + c.w) / 2 + 4 && Math.abs(q.y - c.y) < h + 2);
      if (clash) continue;
      placed.push(c);
      out.add(c.id);
    }
    return out;
  }, [visible, focus, neigh, hover, matches, cam, place, built]);

  const empty = built.nodes.length === 0;

  return (
    <div className={fill ? "space-y-3 lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:space-y-0 lg:gap-3" : "space-y-3"} onKeyDown={onKey}>
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-b border-[rgba(var(--tint-rgb),0.08)] pb-3">
        {lead}
        <div className="relative min-w-[11.25rem] flex-1 sm:max-w-[17.5rem]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches && matches.size) {
                const first = visible.find((n) => matches.has(n.id));
                if (first) {
                  setSelected(first.id);
                  centerOn(first.id);
                }
              }
              if (e.key === "Escape") setQuery("");
            }}
            placeholder="Search records…"
            aria-label="Search the graph"
            className="h-8 w-full rounded-md border border-[rgba(var(--tint-rgb),0.1)] bg-transparent pl-8 pr-2 text-[0.78125rem] text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-[rgba(var(--tint-rgb),0.35)]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Show">
          {(Object.keys(KIND_LABEL) as NodeKind[]).filter((k) => counts[k] > 0).map((k) => {
            const off = hidden.has(k);
            return (
              <button
                key={k}
                onClick={() => toggleKind(k)}
                aria-pressed={!off}
                className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-[0.75rem] transition-colors ${off ? "text-muted-foreground/60 line-through hover:text-muted-foreground" : "text-foreground/85 hover:bg-[rgba(var(--tint-rgb),0.06)]"}`}
              >
                {KIND_LABEL[k]}
                <span className="metric-num text-[0.65625rem] text-muted-foreground no-underline">{counts[k]}</span>
              </button>
            );
          })}
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          {([
            [Minus, "Zoom out", () => zoomBy(1 / 1.3)],
            [Plus, "Zoom in", () => zoomBy(1.3)],
            [Maximize2, "Fit to screen (0)", () => fit()],
            [RotateCcw, "Reset layout", resetLayout],
          ] as const).map(([Icon, label, fn]) => (
            <button key={label} onClick={fn} title={label} aria-label={label} className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)] hover:text-foreground">
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      </div>

      <div className={`flex flex-col gap-3 lg:flex-row ${fill ? "lg:min-h-0 lg:flex-1 lg:[&>aside]:!h-auto lg:[&>aside]:min-h-0" : ""}`}>
        {/* canvas */}
        <div
          ref={boxRef}
          tabIndex={0}
          aria-label="Review graph"
          className={`relative min-w-0 flex-1 overflow-hidden ${fill ? "h-[60vh] min-h-[22.5rem] lg:h-auto lg:min-h-0" : "h-[66vh] min-h-[26.25rem]"} rounded-xl border border-[rgba(var(--tint-rgb),0.08)] outline-none focus-visible:border-[rgba(var(--tint-rgb),0.3)]`}
          style={{
            background: "radial-gradient(ellipse 65% 60% at 50% 45%, rgba(var(--tint-rgb),0.06), transparent 72%), rgb(var(--bg-rgb))",
          }}
        >
          {empty ? (
            <div className="absolute inset-0 grid place-items-center px-6 text-center">
              <div className="max-w-sm">
                <OrbitMark size={120} className="mx-auto mb-6" />
                <div className="jd-label">{emptyTitle ?? "No connections yet"}</div>
                <p className="mt-3 text-[0.875rem] leading-relaxed text-muted-foreground">
                  {emptyText ?? "Your trading knowledge will begin to take shape as you write reviews, log trades and save chart analyses."}
                </p>
                {onWrite && (
                  <button onClick={onWrite} className="mt-5 rounded-md border border-[rgba(var(--tint-rgb),0.18)] px-3.5 py-1.5 text-[0.8125rem] text-foreground transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)]">
                    {emptyAction ?? "Write a review"}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage: "radial-gradient(rgba(var(--tint-rgb),0.16) 1px, transparent 1.3px)",
                backgroundSize: "1.75rem 1.75rem",
                backgroundPosition: `${cam.x * 0.35}px ${cam.y * 0.35}px`,
                WebkitMaskImage: "radial-gradient(ellipse 72% 66% at 50% 48%, black, transparent 82%)",
                maskImage: "radial-gradient(ellipse 72% 66% at 50% 48%, black, transparent 82%)",
              }}
              aria-hidden
            />
            <svg
              ref={svgRef}
              className="absolute inset-0 h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
              onPointerDown={onDownBg}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              role="img"
              aria-label={`Graph of ${built.nodes.length} records`}
            >
              <defs>
                <radialGradient id="rg-halo">
                  <stop offset="0%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 0.85 }} />
                  <stop offset="45%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 0.22 }} />
                  <stop offset="100%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 0 }} />
                </radialGradient>
                <radialGradient id="rg-orb" cx="34%" cy="28%" r="80%">
                  <stop offset="0%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 0.32 }} />
                  <stop offset="26%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 0 }} />
                  <stop offset="62%" style={{ stopColor: "rgb(var(--bg-rgb))", stopOpacity: 0.42 }} />
                  <stop offset="100%" style={{ stopColor: "rgb(var(--bg-rgb))", stopOpacity: 0.9 }} />
                </radialGradient>
                <radialGradient id="rg-onyx" cx="34%" cy="28%" r="85%">
                  <stop offset="0%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 0.42 }} />
                  <stop offset="45%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 0.07 }} />
                  <stop offset="100%" style={{ stopColor: "rgb(var(--bg-rgb))", stopOpacity: 0.7 }} />
                </radialGradient>
                <radialGradient id="rg-bounce" cx="68%" cy="84%" r="46%">
                  <stop offset="0%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 0.34 }} />
                  <stop offset="100%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 0 }} />
                </radialGradient>
                <radialGradient id="rg-spec">
                  <stop offset="0%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 1 }} />
                  <stop offset="55%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 0.35 }} />
                  <stop offset="100%" style={{ stopColor: "rgb(var(--tint-rgb))", stopOpacity: 0 }} />
                </radialGradient>
              </defs>
              <g transform={`translate(${cam.x} ${cam.y}) scale(${cam.k})`}>
                <path d={edgePaths.dashed} fill="none" strokeWidth={1} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" style={{ stroke: `${TINT}0.16)`, opacity: lit || matches ? 0.4 : 1 }} />
                <path d={edgePaths.solid} fill="none" strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ stroke: `${TINT}0.3)`, opacity: lit || matches ? 0.3 : 1 }} />
                <path d={edgePaths.strong} fill="none" strokeWidth={1.6} strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ stroke: "rgb(var(--theme-text-rgb))", opacity: 0.9 }} />
                {edgePaths.pulses.map((q, i) => (
                  <circle key={i} cx={q.x} cy={q.y} r={q.hot ? 2 : 1.5} style={{ fill: "rgb(var(--theme-text-rgb))", opacity: q.o * (q.hot ? 0.95 : 0.55), pointerEvents: "none" }} />
                ))}
                {visible.map((n) => {
                  const p = place(n);
                  const isSel = n.id === focus;
                  const isNb = !!neigh && neigh.has(n.id);
                  const isHov = n.id === hover;
                  const dim = (matches && !matches.has(n.id)) || (lit && n.id !== lit && !isNb);
                  const showLabel = labelIds.has(n.id);
                  const r = n.r + (isHov ? 1.5 : 0);
                  return (
                    <g
                      key={n.id}
                      transform={`translate(${p.x} ${p.y})`}
                      style={{ opacity: dim ? 0.16 : 1, transition: "opacity 160ms ease", cursor: "pointer" }}
                      onPointerDown={(e) => onDownNode(e, n)}
                      onPointerEnter={() => setHover(n.id)}
                      onPointerLeave={() => setHover((h) => (h === n.id ? null : h))}
                    >
                      <circle r={n.r + 9} style={{ fill: "transparent" }} />
                      {(n.kind === "analysis" || n.kind === "review") && (
                        <circle r={r * (n.id === lit ? 7 : 5)} style={{ fill: "url(#rg-halo)", opacity: (n.id === lit ? 0.7 : isNb ? 0.5 : 0.34) * (n.kind === "analysis" && n.analysis ? (TONE[n.analysis.status] ?? 0.4) : 0.9), pointerEvents: "none", transition: "opacity 200ms ease" }} />
                      )}
                      {isSel && <circle r={r + 7} fill="none" strokeWidth={1.2} vectorEffect="non-scaling-stroke" style={{ stroke: "rgb(var(--theme-text-rgb))" }} />}
                      {n.kind === "review" && (
                        <>
                          <circle r={r + 4} fill="none" strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ stroke: `${TINT}${n.weekly ? 0.4 : 0.22})` }} />
                          {n.weekly && <circle r={r + 8} fill="none" strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ stroke: `${TINT}0.14)` }} />}
                          <circle r={r} style={{ fill: nodeFill(n) }} />
                          {orbLight(r)}
                        </>
                      )}
                      {n.kind === "trade" && (
                        <>
                          <circle r={r} style={{ fill: nodeFill(n) }} />
                          {orbLight(r)}
                        </>
                      )}
                      {n.kind === "analysis" && (
                        <>
                          <circle r={r} style={n.analysis?.status === "incorrect" ? { fill: "rgb(var(--bg-rgb))", stroke: `${TINT}0.8)`, strokeWidth: 1.6 } : { fill: nodeFill(n) }} />
                          {orbLight(r, n.analysis?.status === "incorrect")}
                        </>
                      )}
                      {n.kind === "shot" && <circle r={r} style={{ fill: n.analysis ? toneOf(n.analysis.status) : `${TINT}0.4)`, opacity: 0.75 }} />}
                      {showLabel && (
                        <text y={r + 13} textAnchor="middle" fontSize={10.5} style={{ fill: `${TINT}${isSel || isHov ? 1 : 0.7})`, fontFamily: "Inter, system-ui, sans-serif", fontWeight: isSel || isHov ? 600 : 500, letterSpacing: "0.01em", stroke: "rgb(var(--bg-rgb))", strokeWidth: 3.2, paintOrder: "stroke", strokeLinejoin: "round", pointerEvents: "none" }}>
                          {n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
            </>
          )}

          {/* hover tooltip: small, never a card */}
          {hov && hp && (
            <div
              className="pointer-events-none absolute z-10 max-w-[13.75rem] rounded-md border border-[rgba(var(--tint-rgb),0.14)] bg-[rgb(var(--bg-elev-rgb))] px-2.5 py-1.5 text-[0.71875rem] leading-snug shadow-lg"
              style={{ left: clamp(hp.x * cam.k + cam.x + 14, 8, Math.max(8, size.w - 230)), top: clamp(hp.y * cam.k + cam.y - 12, 8, Math.max(8, size.h - 70)) }}
            >
              <div className="jd-label !text-[0.59375rem]">{hov.weekly ? "Weekly review" : KIND_ONE[hov.kind]}</div>
              <div className="mt-0.5 truncate font-medium text-foreground">{hov.kind === "review" ? dateText(hov.date) : hov.label}</div>
              <div className="text-muted-foreground">
                {hov.kind === "trade" && hov.trade && <>{hov.trade.direction} · {fmtMoney(hov.trade.returned)} · {dateText(hov.date)}</>}
                {hov.kind === "review" && <>{built.adj.get(hov.id)?.size ?? 0} linked</>}
                {hov.kind === "analysis" && hov.analysis && <>{STATUS_META[hov.analysis.status].label} · {hov.analysis.shots.length} screenshots</>}
                {hov.kind === "shot" && <>{dateText(hov.date)}</>}
              </div>
            </div>
          )}

          {!empty && (
            <>
              <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-3 rounded-full border border-[rgba(var(--tint-rgb),0.1)] bg-[rgba(var(--bg-rgb),0.6)] px-3 py-1.5 text-[0.625rem] text-muted-foreground backdrop-blur" style={{ fontFamily: MONO }}>
                <span className="flex items-center gap-1.5"><i className="inline-block h-px w-4 bg-[rgba(var(--tint-rgb),0.4)]" />contains</span>
                <span className="flex items-center gap-1.5"><i className="inline-block w-4 border-t border-dashed border-[rgba(var(--tint-rgb),0.4)]" />same day</span>
              </div>
              <div className="pointer-events-none absolute bottom-3 right-3 rounded-full border border-[rgba(var(--tint-rgb),0.1)] bg-[rgba(var(--bg-rgb),0.6)] px-3 py-1.5 text-[0.625rem] text-muted-foreground backdrop-blur" style={{ fontFamily: MONO }}>
                {built.nodes.length} records{built.unlinked ? ` · ${built.unlinked} unlinked` : ""}
              </div>
            </>
          )}
        </div>

        {/* inspector */}
        {sel && (
          <Inspector
            node={sel}
            graph={built}
            onClose={() => setSelected(null)}
            onPick={(id) => {
              setSelected(id);
              centerOn(id);
            }}
            onOpenReview={onOpenReview}
            onOpenAnalysis={onOpenAnalysis}
            onOpenTrade={(id) => void navigate({ to: "/trade/$id", params: { id } })}
          />
        )}
      </div>
    </div>
  );
}

/** Loads the image only when the inspector is showing it (images live in storage, not in the list data). */
function Preview({ analysis, shotId }: { analysis: Analysis; shotId: string }) {
  const shot = analysis.shots.find((s) => s.id === shotId) ?? analysis.shots[0];
  const [img, setImg] = useState<string | undefined>(shot?.image);
  useEffect(() => {
    let alive = true;
    setImg(shot?.image);
    if (shot && !shot.image) {
      void fetchShotImage(analysis.id, shot.id).then((r) => {
        if (alive && r) setImg(r);
      });
    }
    return () => {
      alive = false;
    };
  }, [analysis.id, shot?.id, shot?.image]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shot) return null;
  return img ? (
    <img src={img} alt={shot.caption || "Screenshot"} className="mt-4 max-h-44 w-full rounded-md border border-[rgba(var(--tint-rgb),0.1)] object-cover" />
  ) : (
    <div className="mt-4 h-24 w-full animate-pulse rounded-md bg-[rgba(var(--tint-rgb),0.06)]" />
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-[0.78125rem]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right text-foreground/90">{value}</dd>
    </div>
  );
}

function Inspector({
  node, graph, onClose, onPick, onOpenReview, onOpenAnalysis, onOpenTrade,
}: {
  node: GNode;
  graph: ReturnType<typeof buildGraph>;
  onClose: () => void;
  onPick: (id: string) => void;
  onOpenReview: (type: ReviewType, start: string) => void;
  onOpenAnalysis: (id: string) => void;
  onOpenTrade: (id: string) => void;
}) {
  const linked = [...(graph.adj.get(node.id) ?? [])].map((i) => graph.byId.get(i)).filter((x): x is GNode => !!x);
  const group = (k: NodeKind) => linked.filter((n) => n.kind === k).sort((a, b) => (a.date < b.date ? 1 : -1));
  const groups: { kind: NodeKind; items: GNode[] }[] = (["review", "trade", "analysis", "shot"] as NodeKind[])
    .map((k) => ({ kind: k, items: group(k) }))
    .filter((g) => g.items.length > 0 && !(node.kind === "analysis" && g.kind === "shot"));
  const shots = group("shot").length;

  const rv = node.review;
  const summary = rv ? [rv.lessons, rv.wentWell, rv.mistakes, rv.plan].map((s) => s.trim()).find(Boolean) ?? "" : "";
  const t = node.trade;
  const a = node.analysis;
  const edited = rv && new Date(rv.updatedAt).getFullYear() > 1970 ? new Date(rv.updatedAt).toLocaleString() : null;

  return (
    <aside className="w-full shrink-0 overflow-y-auto rounded-xl border border-[rgba(var(--tint-rgb),0.08)] p-4 lg:h-[66vh] lg:min-h-[26.25rem] lg:w-[18.75rem]" aria-label="Details">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="jd-label">{node.weekly ? "Weekly review" : rv ? "Daily review" : KIND_ONE[node.kind]}</div>
          <h3 className="mt-2 text-[1.5rem] font-normal leading-tight tracking-[-0.02em]" style={{ fontFamily: '"Instrument Serif", ui-serif, Georgia, serif' }}>
            {rv ? (node.weekly ? `Week of ${dateText(node.date)}` : dateText(node.date)) : node.label}
          </h3>
        </div>
        <button onClick={onClose} aria-label="Close details" className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)] hover:text-foreground">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <dl className="mt-4 divide-y divide-[rgba(var(--tint-rgb),0.07)] border-y border-[rgba(var(--tint-rgb),0.07)]">
        {rv && (
          <>
            <Row label="Rating" value={rv.rating ? `${rv.rating} / 5` : "—"} />
            <Row label="Mindset" value={rv.mood ?? "—"} />
            {edited && <Row label="Last edited" value={edited} />}
          </>
        )}
        {t && (
          <>
            <Row label="Date" value={new Date(t.datetime).toLocaleString()} />
            <Row label="Direction" value={t.direction} />
            <Row label="Result" value={<span className="metric-num">{fmtMoney(t.returned)}</span>} />
            {t.session && <Row label="Session" value={t.session} />}
            {t.entryPrice != null && <Row label="Entry" value={<span className="metric-num">{t.entryPrice}</span>} />}
            {t.exitPrice != null && <Row label="Exit" value={<span className="metric-num">{t.exitPrice}</span>} />}
          </>
        )}
        {a && node.kind === "analysis" && (
          <>
            <Row label="Day" value={dateText(a.day)} />
            <Row label="Status" value={STATUS_META[a.status].label} />
            {a.bias && <Row label="Bias" value={a.bias} />}
            <Row label="Screenshots" value={<span className="metric-num">{shots}</span>} />
          </>
        )}
        {node.kind === "shot" && (
          <>
            <Row label="Day" value={dateText(node.date)} />
            {node.createdAt && <Row label="Added" value={new Date(node.createdAt).toLocaleString()} />}
          </>
        )}
      </dl>

      {(node.kind === "analysis" || node.kind === "shot") && a && a.shots.length > 0 && (
        <Preview analysis={a} shotId={node.shotId ?? a.shots[0].id} />
      )}

      {summary && <p className="mt-4 line-clamp-5 whitespace-pre-wrap text-[0.8125rem] leading-relaxed text-foreground/80">{summary.length > 220 ? `${summary.slice(0, 220)}…` : summary}</p>}
      {a && node.kind === "analysis" && a.notes.trim() && <p className="mt-4 line-clamp-5 whitespace-pre-wrap text-[0.8125rem] leading-relaxed text-foreground/80">{a.notes.trim()}</p>}

      {groups.map((g) => (
        <div key={g.kind} className="mt-5">
          <div className="jd-label mb-1.5">{KIND_LABEL[g.kind]} · {g.items.length}</div>
          <ul>
            {g.items.slice(0, 10).map((n) => (
              <li key={n.id}>
                <button onClick={() => onPick(n.id)} className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-[0.78125rem] text-muted-foreground transition-colors hover:bg-[rgba(var(--tint-rgb),0.06)] hover:text-foreground">
                  <span className="min-w-0 truncate">{n.kind === "review" ? dateText(n.date) : n.label}</span>
                  {n.trade && <span className="metric-num shrink-0 text-[0.71875rem]">{fmtMoney(n.trade.returned)}</span>}
                </button>
              </li>
            ))}
            {g.items.length > 10 && <li className="px-2 py-1 text-[0.71875rem] text-muted-foreground">+{g.items.length - 10} more</li>}
          </ul>
        </div>
      ))}
      {linked.length === 0 && <p className="mt-5 text-[0.78125rem] leading-relaxed text-muted-foreground">Not connected to anything yet. A review links to the trades and analyses from the same day.</p>}

      <div className="mt-6">
        {rv && (
          <button onClick={() => onOpenReview(rv.type, rv.start)} className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[rgba(var(--tint-rgb),0.18)] py-2 text-[0.8125rem] transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)]">
            Open review <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
        {t && (
          <button onClick={() => onOpenTrade(t.id)} className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[rgba(var(--tint-rgb),0.18)] py-2 text-[0.8125rem] transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)]">
            Open trade <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
        {a && (
          <button onClick={() => onOpenAnalysis(a.id)} className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[rgba(var(--tint-rgb),0.18)] py-2 text-[0.8125rem] transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)]">
            Open analysis <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </aside>
  );
}
