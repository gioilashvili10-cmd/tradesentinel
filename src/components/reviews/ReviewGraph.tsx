import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Maximize2, Minus, Plus, RotateCcw, Search, X } from "lucide-react";
import { buildGraph, layoutGraph, type GNode, type NodeKind } from "@/lib/review-graph";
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
}

interface Cam {
  x: number;
  y: number;
  k: number;
}

const POS_KEY = "ts-review-graph-pos-v1";
const KIND_LABEL: Record<NodeKind, string> = { review: "Reviews", trade: "Trades", analysis: "Analyses", shot: "Screenshots" };
const KIND_ONE: Record<NodeKind, string> = { review: "Review", trade: "Trade", analysis: "Analysis", shot: "Screenshot" };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const reduced = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};
const dateText = (key: string) => fromKey(key).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const TINT = "rgba(var(--tint-rgb),";
const hz = (id: string) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 2000) / 1000 - 1;
};
/** A fixed field of distant stars; they drift a little as the camera turns, which is what makes the space feel deep. */
const STARS = (() => {
  let a = 1234567;
  const rnd = () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
  return Array.from({ length: 140 }, () => ({ u: rnd(), v: rnd(), r: 0.4 + rnd() * 1.1, o: 0.15 + rnd() * 0.5, par: 0.2 + rnd() * 1.2, tw: rnd() < 0.18 }));
})();
const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function hay(n: GNode): string {
  const parts: string[] = [n.label, n.date, KIND_ONE[n.kind]];
  if (n.review) parts.push(n.review.mood ?? "", n.review.wentWell, n.review.mistakes, n.review.lessons, n.review.plan);
  if (n.trade) parts.push(n.trade.direction, n.trade.session ?? "", n.trade.notes ?? "", ...(n.trade.psychTags ?? []));
  if (n.analysis) parts.push(n.analysis.notes, n.analysis.bias ?? "", n.analysis.result);
  return parts.join(" ").toLowerCase();
}

export function ReviewGraph({ reviews, lead, onOpenReview, onOpenAnalysis, onWrite, kinds, selected: selectedProp, onSelect, focusId, focusNonce, emptyTitle, emptyText, emptyAction }: Props) {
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
    layoutGraph(g);
    return g;
  }, [reviews, trades, analyses, kinds]);

  // Positions the user dragged, remembered on this device. Everything else comes from the stable layout.
  const [pos, setPos] = useState<Record<string, { x: number; y: number }>>(() => {
    try { return JSON.parse(localStorage.getItem(POS_KEY) || "{}"); } catch { return {}; }
  });
  const place = useCallback((n: GNode) => pos[n.id] ?? n, [pos]);

  // 3D camera: the same 2D layout, given depth and turned around a centre point with perspective.
  const [rot, setRot] = useState({ yaw: 0.55, pitch: 0.38 });
  const rotRef = useRef(rot);
  rotRef.current = rot;
  const [spin, setSpin] = useState(true);
  const world = useMemo(() => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of built.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
    if (!Number.isFinite(x0)) return { cx: 0, cy: 0, ext: 600, d0: 0, d1: 1 };
    let d0 = Infinity, d1 = -Infinity;
    for (const n of built.nodes) { const t = Date.parse(n.date); if (Number.isFinite(t)) { d0 = Math.min(d0, t); d1 = Math.max(d1, t); } }
    if (!Number.isFinite(d0)) { d0 = 0; d1 = 1; }
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, ext: Math.max(600, x1 - x0, y1 - y0), d0, d1 };
  }, [built]);
  const zOf = useCallback((n: GNode) => {
    // Depth is time: the oldest records sit at the back, the newest at the front.
    const t = Date.parse(n.date);
    const f = Number.isFinite(t) ? (t - world.d0) / Math.max(1, world.d1 - world.d0) : 0.5;
    return (f - 0.5) * world.ext * 0.8 + (n.kind === "shot" ? hz(n.id) * world.ext * 0.02 : 0);
  }, [world]);
  const projPt = useCallback((X: number, Y: number, Z: number) => {
    const { yaw, pitch } = rot;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = X * cy + Z * sy, z1 = -X * sy + Z * cy;
    const y2 = Y * cp - z1 * sp, z2 = Y * sp + z1 * cp;
    const F = world.ext * 1.7;
    const s = clamp(F / (F - z2), 0.45, 2.4);
    return { x: world.cx + x1 * s, y: world.cy + y2 * s, s, z: z2, t: clamp(0.5 + z2 / (world.ext * 1.1), 0, 1) };
  }, [world, rot]);
  const pj = useCallback((n: GNode) => {
    const p = pos[n.id] ?? n;
    return projPt(p.x - world.cx, p.y - world.cy, zOf(n));
  }, [pos, projPt, world, zOf]);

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
  const hoverRef = useRef<string | null>(null);
  hoverRef.current = hover;
  const selRef = useRef<string | null>(null);
  selRef.current = selected;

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
      const p = pj(n);
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    }
    const pad = 64;
    const k = clamp(Math.min((size.w - pad * 2) / Math.max(1, x1 - x0), (size.h - pad * 2) / Math.max(1, y1 - y0)), 0.15, 1.3);
    animateTo({ k, x: size.w / 2 - ((x0 + x1) / 2) * k, y: size.h / 2 - ((y0 + y1) / 2) * k }, animate);
  }, [size, visible, built, pj, animateTo]);

  const fitted = useRef(false);
  useEffect(() => {
    if (!fitted.current && size.w > 0 && built.nodes.length > 0) {
      fitted.current = true;
      fit(false);
    }
  }, [size, built, fit]);

  const zoomBy = (f: number) => {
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
  const drag = useRef<null | { type: "pan" | "orbit" | "node"; id?: string; sx: number; sy: number; ox: number; oy: number; moved: boolean; k3?: number; yaw?: number; pitch?: number }>(null);
  const onDownBg = (e: React.PointerEvent<SVGSVGElement>) => {
    cancelAnimationFrame(raf.current);
    svgRef.current?.setPointerCapture(e.pointerId);
    drag.current = e.shiftKey || e.button === 1 || e.button === 2
      ? { type: "pan", sx: e.clientX, sy: e.clientY, ox: camRef.current.x, oy: camRef.current.y, moved: false }
      : { type: "orbit", sx: e.clientX, sy: e.clientY, ox: 0, oy: 0, moved: false, yaw: rotRef.current.yaw, pitch: rotRef.current.pitch };
  };
  const onDownNode = (e: React.PointerEvent, n: GNode) => {
    e.stopPropagation();
    cancelAnimationFrame(raf.current);
    svgRef.current?.setPointerCapture(e.pointerId);
    const p = place(n);
    drag.current = { type: "node", id: n.id, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, moved: false, k3: pj(n).s, yaw: rotRef.current.yaw, pitch: rotRef.current.pitch };
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    d.moved = true;
    if (d.type === "pan") setCam({ ...camRef.current, x: d.ox + dx, y: d.oy + dy });
    else if (d.type === "orbit") setRot({ yaw: (d.yaw ?? 0) + dx * 0.006, pitch: clamp((d.pitch ?? 0) + dy * 0.006, -1.25, 1.25) });
    else if (d.id) {
      const sc = camRef.current.k * (d.k3 ?? 1);
      const cx = Math.max(0.35, Math.abs(Math.cos(d.yaw ?? 0))), cp = Math.max(0.4, Math.abs(Math.cos(d.pitch ?? 0)));
      setPos((p) => ({ ...p, [d.id as string]: { x: d.ox + dx / sc / cx, y: d.oy + dy / sc / cp } }));
    }
  };
  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    try { svgRef.current?.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    if (!d) return;
    if (d.type === "node" && d.id) {
      if (!d.moved) setSelected((s) => (s === d.id ? null : (d.id as string)));
      else {
        try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch { /* storage blocked */ }
      }
    } else if ((d.type === "pan" || d.type === "orbit") && !d.moved) setSelected(null);
  };
  // persist after the last drag state has landed
  useEffect(() => {
    try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch { /* storage blocked */ }
  }, [pos]);

  useEffect(() => {
    if (!spin || reduced()) return;
    let id = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (!drag.current && !hoverRef.current && !selRef.current) setRot((r) => ({ ...r, yaw: r.yaw + dt * 0.00012 }));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [spin]);

  const resetLayout = () => {
    setPos({});
    try { localStorage.removeItem(POS_KEY); } catch { /* storage blocked */ }
    window.setTimeout(() => fit(), 0);
  };

  const centerOn = useCallback((id: string) => {
    const n = built.byId.get(id);
    if (!n) return;
    const p = pj(n);
    const k = Math.max(camRef.current.k, 1);
    animateTo({ k, x: size.w / 2 - p.x * k, y: size.h / 2 - p.y * k });
  }, [built, pj, animateTo, size]);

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
  const neigh = focus ? built.adj.get(focus) ?? new Set<string>() : null;

  const edgePaths = useMemo(() => {
    const strong: string[] = [], solid: string[] = [], dashed: string[] = [];
    for (const e of built.edges) {
      if (!visibleIds.has(e.a) || !visibleIds.has(e.b)) continue;
      const a = built.byId.get(e.a)!, b = built.byId.get(e.b)!;
      const pa = pj(a), pb = pj(b);
      const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
      if (focus && (e.a === focus || e.b === focus)) strong.push(seg);
      else (e.kind === "explicit" ? solid : dashed).push(seg);
    }
    return { strong: strong.join(""), solid: solid.join(""), dashed: dashed.join("") };
  }, [built, visibleIds, pj, focus]);

  const rings = useMemo(() => {
    const out: string[] = [];
    for (const f of [0.28, 0.5]) {
      const R = world.ext * f;
      let d = "";
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const q = projPt(Math.cos(a) * R, 0, Math.sin(a) * R);
        d += `${i ? "L" : "M"}${q.x.toFixed(1)},${q.y.toFixed(1)}`;
      }
      out.push(d);
    }
    return out;
  }, [world, projPt]);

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
  const hp = hov ? pj(hov) : null;

  const nodeFill = (n: GNode) =>
    n.kind === "trade"
      ? n.tone === "pos" ? "var(--theme-metric-accent)" : n.tone === "neg" ? "var(--theme-neg-accent)" : `${TINT}0.5)`
      : `${TINT}0.92)`;

  const empty = built.nodes.length === 0;

  return (
    <div className="space-y-3" onKeyDown={onKey}>
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-b border-[rgba(var(--tint-rgb),0.08)] pb-3">
        {lead}
        <div className="relative min-w-[180px] flex-1 sm:max-w-[280px]">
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
            className="h-8 w-full rounded-md border border-[rgba(var(--tint-rgb),0.1)] bg-transparent pl-8 pr-2 text-[12.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-[rgba(var(--tint-rgb),0.35)]"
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
                className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] transition-colors ${off ? "text-muted-foreground/60 line-through hover:text-muted-foreground" : "text-foreground/85 hover:bg-[rgba(var(--tint-rgb),0.06)]"}`}
              >
                {KIND_LABEL[k]}
                <span className="metric-num text-[10.5px] text-muted-foreground no-underline">{counts[k]}</span>
              </button>
            );
          })}
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          <button onClick={() => setSpin((v) => !v)} aria-pressed={spin} title="Slow orbit" className={`mr-1 rounded-md px-2 py-1 text-[11px] transition-colors ${spin ? "bg-[rgba(var(--tint-rgb),0.09)] text-foreground" : "text-muted-foreground hover:text-foreground"}`} style={{ fontFamily: MONO }}>Orbit</button>
          <button onClick={() => { setSpin(false); setRot({ yaw: 0, pitch: 0 }); }} title="Flat view" className="mr-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground" style={{ fontFamily: MONO }}>Flat</button>
          {([
            [Minus, "Zoom out", () => zoomBy(1 / 1.3)],
            [Plus, "Zoom in", () => zoomBy(1.3)],
            [Maximize2, "Fit to screen (0)", () => fit()],
            [RotateCcw, "Reset layout", () => { setRot({ yaw: 0.55, pitch: 0.38 }); resetLayout(); }],
          ] as const).map(([Icon, label, fn]) => (
            <button key={label} onClick={fn} title={label} aria-label={label} className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)] hover:text-foreground">
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row">
        {/* canvas */}
        <div
          ref={boxRef}
          tabIndex={0}
          aria-label="Review graph"
          className="relative h-[66vh] min-h-[420px] min-w-0 flex-1 overflow-hidden rounded-xl border border-[rgba(var(--tint-rgb),0.08)] outline-none focus-visible:border-[rgba(var(--tint-rgb),0.3)]"
          style={{
            background: "rgb(var(--bg-rgb))",
            backgroundImage: `radial-gradient(ellipse 70% 60% at 50% 42%, ${TINT}0.085), transparent 70%), radial-gradient(ellipse 40% 35% at 78% 20%, ${TINT}0.035), transparent 70%)`,
          }}
        >
          {empty ? (
            <div className="absolute inset-0 grid place-items-center px-6 text-center">
              <div className="max-w-sm">
                <OrbitMark size={120} className="mx-auto mb-6" />
                <div className="jd-label">{emptyTitle ?? "No connections yet"}</div>
                <p className="mt-3 text-[14px] leading-relaxed text-muted-foreground">
                  {emptyText ?? "Your trading knowledge will begin to take shape as you write reviews, log trades and save chart analyses."}
                </p>
                {onWrite && (
                  <button onClick={onWrite} className="mt-5 rounded-md border border-[rgba(var(--tint-rgb),0.18)] px-3.5 py-1.5 text-[13px] text-foreground transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)]">
                    {emptyAction ?? "Write a review"}
                  </button>
                )}
              </div>
            </div>
          ) : (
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
                <radialGradient id="rg-halo"><stop offset="0" style={{ stopColor: `${TINT}0.5)` }} /><stop offset="1" style={{ stopColor: `${TINT}0)` }} /></radialGradient>
                <radialGradient id="rg-pos"><stop offset="0" style={{ stopColor: "var(--theme-metric-accent)", stopOpacity: 0.55 }} /><stop offset="1" style={{ stopColor: "var(--theme-metric-accent)", stopOpacity: 0 }} /></radialGradient>
                <radialGradient id="rg-neg"><stop offset="0" style={{ stopColor: "var(--theme-neg-accent)", stopOpacity: 0.55 }} /><stop offset="1" style={{ stopColor: "var(--theme-neg-accent)", stopOpacity: 0 }} /></radialGradient>
              </defs>
              <g aria-hidden>
                {STARS.map((st, i) => {
                  const x = (((st.u * size.w + rot.yaw * st.par * size.w * 0.35) % size.w) + size.w) % size.w;
                  const y = clamp(st.v * size.h + rot.pitch * st.par * size.h * 0.12, 0, size.h);
                  return <circle key={i} cx={x} cy={y} r={st.r} className={st.tw ? "rg-twinkle" : undefined} style={{ fill: `${TINT}${st.o})`, animationDelay: `${(i % 7) * 0.6}s` }} />;
                })}
              </g>
              <g transform={`translate(${cam.x} ${cam.y}) scale(${cam.k})`}>
                {rings.map((d, i) => (
                  <path key={i} d={d} fill="none" strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ stroke: `${TINT}${i ? 0.05 : 0.08})` }} />
                ))}
                <path d={edgePaths.dashed} fill="none" strokeWidth={1} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" style={{ stroke: `${TINT}0.16)`, opacity: focus || matches ? 0.5 : 1 }} />
                <path d={edgePaths.solid} fill="none" strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ stroke: `${TINT}0.26)`, opacity: focus || matches ? 0.5 : 1 }} />
                <path d={edgePaths.strong} fill="none" strokeWidth={1.4} vectorEffect="non-scaling-stroke" style={{ stroke: `${TINT}0.75)` }} />
                {visible
                  .map((n) => ({ n, q: pj(n) }))
                  .sort((u, v) => u.q.z - v.q.z)
                  .map(({ n, q }) => {
                  const isSel = n.id === focus;
                  const isNb = !!neigh && neigh.has(n.id);
                  const isHov = n.id === hover;
                  const dim = (matches && !matches.has(n.id)) || (focus && !isSel && !isNb);
                  const showLabel =
                    isSel || isHov || isNb || (matches?.has(n.id) ?? false) ||
                    (q.t > 0.3 && (n.kind === "review" ? cam.k >= 0.45 : n.kind === "shot" ? cam.k >= 1.6 : cam.k >= 0.9));
                  const r = n.r + (isHov ? 1.5 : 0);
                  const halo = n.kind === "trade" ? (n.tone === "pos" ? "url(#rg-pos)" : n.tone === "neg" ? "url(#rg-neg)" : "url(#rg-halo)") : "url(#rg-halo)";
                  return (
                    <g
                      key={n.id}
                      transform={`translate(${q.x} ${q.y}) scale(${q.s})`}
                      style={{ opacity: dim ? 0.14 : 0.42 + 0.58 * q.t, cursor: "pointer" }}
                      onPointerDown={(e) => onDownNode(e, n)}
                      onPointerEnter={() => setHover(n.id)}
                      onPointerLeave={() => setHover((h) => (h === n.id ? null : h))}
                    >
                      <circle r={n.r + 9} style={{ fill: "transparent" }} />
                      {(n.kind === "review" || n.kind === "trade" || n.kind === "analysis" || isSel || isHov) && (
                        <circle r={r * (n.kind === "review" ? 5 : isSel || isHov ? 5 : 3.4)} style={{ fill: halo, opacity: isSel || isHov ? 1 : 0.55 * q.t + 0.2, pointerEvents: "none" }} />
                      )}
                      {isSel && <circle r={r + 7} fill="none" strokeWidth={1.2} vectorEffect="non-scaling-stroke" style={{ stroke: "var(--theme-metric-accent)" }} />}
                      {n.kind === "review" && (
                        <>
                          <circle r={r + 4} fill="none" strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ stroke: `${TINT}${n.weekly ? 0.4 : 0.22})` }} />
                          {n.weekly && <circle r={r + 8} fill="none" strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ stroke: `${TINT}0.14)` }} />}
                          <circle r={r} style={{ fill: nodeFill(n) }} />
                        </>
                      )}
                      {n.kind === "trade" && <circle r={r} style={{ fill: nodeFill(n) }} />}
                      {n.kind === "analysis" && (
                        <rect x={-r * 0.85} y={-r * 0.85} width={r * 1.7} height={r * 1.7} rx={1.5} transform="rotate(45)" style={{ fill: "rgb(var(--bg-rgb))", stroke: `${TINT}0.85)`, strokeWidth: 1.4 }} />
                      )}
                      {n.kind === "shot" && <circle r={r * 0.9} style={{ fill: `${TINT}0.5)` }} />}
                      {n.kind !== "shot" && <circle r={r * 0.38} cx={-r * 0.28} cy={-r * 0.3} style={{ fill: "rgba(255,255,255,0.35)", pointerEvents: "none" }} />}
                      {showLabel && (
                        <text y={r + (n.kind === "review" ? 17 : 13)} textAnchor="middle" fontSize={10} style={{ fill: `${TINT}${isSel || isHov ? 0.95 : 0.6})`, fontFamily: MONO, pointerEvents: "none" }}>
                          {n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
          )}

          {/* hover tooltip: small, never a card */}
          {hov && hp && (
            <div
              className="pointer-events-none absolute z-10 max-w-[220px] rounded-md border border-[rgba(var(--tint-rgb),0.14)] bg-[rgb(var(--bg-elev-rgb))] px-2.5 py-1.5 text-[11.5px] leading-snug shadow-lg"
              style={{ left: clamp(hp.x * cam.k + cam.x + 14, 8, Math.max(8, size.w - 230)), top: clamp(hp.y * cam.k + cam.y - 12, 8, Math.max(8, size.h - 70)) }}
            >
              <div className="jd-label !text-[9.5px]">{hov.weekly ? "Weekly review" : KIND_ONE[hov.kind]}</div>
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
              <div className="pointer-events-none absolute bottom-2.5 left-3 flex items-center gap-3 text-[10px] text-muted-foreground" style={{ fontFamily: MONO }}>
                <span className="flex items-center gap-1.5"><i className="inline-block h-px w-4 bg-[rgba(var(--tint-rgb),0.4)]" />contains</span>
                <span className="flex items-center gap-1.5"><i className="inline-block w-4 border-t border-dashed border-[rgba(var(--tint-rgb),0.4)]" />same day</span>
                <span className="hidden sm:inline opacity-70">drag to orbit · shift+drag to pan · depth = time (newest in front)</span>
              </div>
              <div className="pointer-events-none absolute bottom-2.5 right-3 text-[10px] text-muted-foreground" style={{ fontFamily: MONO }}>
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
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-[12.5px]">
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
    <aside className="w-full shrink-0 overflow-y-auto rounded-xl border border-[rgba(var(--tint-rgb),0.08)] p-4 lg:h-[66vh] lg:min-h-[420px] lg:w-[300px]" aria-label="Details">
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

      {summary && <p className="mt-4 line-clamp-5 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/80">{summary.length > 220 ? `${summary.slice(0, 220)}…` : summary}</p>}
      {a && node.kind === "analysis" && a.notes.trim() && <p className="mt-4 line-clamp-5 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/80">{a.notes.trim()}</p>}

      {groups.map((g) => (
        <div key={g.kind} className="mt-5">
          <div className="jd-label mb-1.5">{KIND_LABEL[g.kind]} · {g.items.length}</div>
          <ul>
            {g.items.slice(0, 10).map((n) => (
              <li key={n.id}>
                <button onClick={() => onPick(n.id)} className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-[12.5px] text-muted-foreground transition-colors hover:bg-[rgba(var(--tint-rgb),0.06)] hover:text-foreground">
                  <span className="min-w-0 truncate">{n.kind === "review" ? dateText(n.date) : n.label}</span>
                  {n.trade && <span className="metric-num shrink-0 text-[11.5px]">{fmtMoney(n.trade.returned)}</span>}
                </button>
              </li>
            ))}
            {g.items.length > 10 && <li className="px-2 py-1 text-[11.5px] text-muted-foreground">+{g.items.length - 10} more</li>}
          </ul>
        </div>
      ))}
      {linked.length === 0 && <p className="mt-5 text-[12.5px] leading-relaxed text-muted-foreground">Not connected to anything yet. A review links to the trades and analyses from the same day.</p>}

      <div className="mt-6">
        {rv && (
          <button onClick={() => onOpenReview(rv.type, rv.start)} className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[rgba(var(--tint-rgb),0.18)] py-2 text-[13px] transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)]">
            Open review <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
        {t && (
          <button onClick={() => onOpenTrade(t.id)} className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[rgba(var(--tint-rgb),0.18)] py-2 text-[13px] transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)]">
            Open trade <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
        {a && (
          <button onClick={() => onOpenAnalysis(a.id)} className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[rgba(var(--tint-rgb),0.18)] py-2 text-[13px] transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)]">
            Open analysis <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </aside>
  );
}
