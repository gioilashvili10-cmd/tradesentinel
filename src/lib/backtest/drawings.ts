/** Drawing tools of the replay chart: data model, geometry (hit-testing / moving) and canvas painting. */
import type { Bar } from "./core";

export type DrawKind =
  | "trend" | "ray" | "extended" | "arrow" | "hline" | "hray" | "vline" | "cross"
  | "rect" | "ellipse" | "circle" | "triangle" | "channel" | "brush" | "highlighter"
  | "fib" | "fibext" | "measure" | "pricerange" | "daterange" | "long" | "short" | "avwap" | "infoline"
  | "text" | "arrowup" | "arrowdown"
  | "pitchfork" | "schiff" | "modschiff" | "fibchannel" | "fibtz" | "fibfan" | "fibcircles"
  | "gannbox" | "gannfan" | "cycle" | "datepricerange" | "rotrect" | "arc" | "projection"
  | "pricelabel" | "flag" | "note"
  | "abcd" | "xabcd" | "threedrives" | "headshoulders" | "elliottimpulse" | "elliottcorrection";

export interface DPoint { t: number; p: number }
export interface Drawing {
  id: string;
  kind: DrawKind;
  a: DPoint;
  b?: DPoint;
  /** Third point (channel width, fib-extension anchor) or the stop level of a position tool. */
  c?: DPoint;
  /** All vertices of a multi-point pattern (XABCD, Elliott ...). */
  m?: DPoint[];
  /** Fill opacity 0..1 (shapes, bands). */
  fill?: number;
  /** Fib-style levels (value, on/off, own colour). */
  levels?: { v: number; on: boolean; c?: string }[];
  /** Fib label text: level+price (default), level only, price only, none. */
  lab?: "both" | "level" | "price" | "off";
  /** Extend fib lines across the whole chart. */
  ext?: boolean;
  /** Fib measured from the other end. */
  rev?: boolean;
  /** Freehand points. */
  pts?: DPoint[];
  text?: string;
  color?: string;
  /** inside colour of a shape (with its own opacity); without it the line colour is used, faintly */
  bg?: string;
  w?: number;
  dash?: boolean;
  /** Long / Short position tool settings (TradingView-style). */
  pos?: PosOpts;
}

export type PosStat = "tp" | "tpPrice" | "tpPct" | "rr" | "sl" | "slPrice" | "slPct" | "qty";
export interface PosOpts {
  stopColor?: string;
  targetColor?: string;
  fill?: number;
  labels?: boolean;
  stats?: PosStat[];
  compact?: boolean;
  always?: boolean;
  qty?: number;
}
export const POS_STATS: { k: PosStat; name: string }[] = [
  { k: "tp", name: "TP amount" },
  { k: "tpPrice", name: "TP price" },
  { k: "tpPct", name: "TP percent offset" },
  { k: "rr", name: "Risk/reward ratio" },
  { k: "sl", name: "SL amount" },
  { k: "slPrice", name: "SL price" },
  { k: "slPct", name: "SL percent offset" },
  { k: "qty", name: "Qty" },
];
export function posOpts(d: Drawing): Required<Omit<PosOpts, "stopColor" | "targetColor">> & Pick<PosOpts, "stopColor" | "targetColor"> {
  const o = d.pos ?? {};
  return { stopColor: o.stopColor, targetColor: o.targetColor, fill: o.fill ?? 0.18, labels: o.labels ?? false, stats: o.stats ?? ["tp", "rr", "sl"], compact: o.compact ?? false, always: o.always ?? true, qty: o.qty ?? 1 };
}

/** 1 = a click, 2 = a drag, 3 = a drag then a click, "free" = freehand. */
export const TOOL_META: Record<DrawKind, { name: string; points: 1 | 2 | 3 | "free" | "multi"; n?: number }> = {
  trend: { name: "Trend line", points: 2 },
  ray: { name: "Ray", points: 2 },
  extended: { name: "Extended line", points: 2 },
  arrow: { name: "Arrow", points: 2 },
  hline: { name: "Horizontal line", points: 1 },
  hray: { name: "Horizontal ray", points: 1 },
  vline: { name: "Vertical line", points: 1 },
  cross: { name: "Cross line", points: 1 },
  rect: { name: "Rectangle", points: 2 },
  ellipse: { name: "Ellipse", points: 2 },
  circle: { name: "Circle", points: 2 },
  triangle: { name: "Triangle", points: 3 },
  highlighter: { name: "Highlighter", points: "free" },
  infoline: { name: "Info line", points: 2 },
  pricerange: { name: "Price range", points: 2 },
  daterange: { name: "Date range", points: 2 },
  avwap: { name: "Anchored VWAP", points: 1 },
  channel: { name: "Parallel channel", points: 3 },
  brush: { name: "Brush", points: "free" },
  fib: { name: "Fib retracement", points: 2 },
  fibext: { name: "Trend-based fib extension", points: 3 },
  measure: { name: "Measure", points: 2 },
  long: { name: "Long position", points: 2 },
  short: { name: "Short position", points: 2 },
  text: { name: "Text", points: 1 },
  arrowup: { name: "Arrow up", points: 1 },
  arrowdown: { name: "Arrow down", points: 1 },
  pitchfork: { name: "Pitchfork", points: 3 },
  schiff: { name: "Schiff pitchfork", points: 3 },
  modschiff: { name: "Modified Schiff pitchfork", points: 3 },
  fibchannel: { name: "Fib channel", points: 3 },
  fibtz: { name: "Fib time zones", points: 2 },
  fibfan: { name: "Fib speed resistance fan", points: 2 },
  fibcircles: { name: "Fib circles", points: 2 },
  gannbox: { name: "Gann box", points: 2 },
  gannfan: { name: "Gann fan", points: 2 },
  cycle: { name: "Cyclic lines", points: 2 },
  datepricerange: { name: "Date and price range", points: 2 },
  rotrect: { name: "Rotated rectangle", points: 3 },
  arc: { name: "Arc", points: 3 },
  projection: { name: "Projection", points: 3 },
  pricelabel: { name: "Price label", points: 1 },
  flag: { name: "Flag mark", points: 1 },
  note: { name: "Note", points: 1 },
  abcd: { name: "ABCD pattern", points: "multi", n: 4 },
  xabcd: { name: "XABCD pattern", points: "multi", n: 5 },
  threedrives: { name: "Three drives pattern", points: "multi", n: 7 },
  headshoulders: { name: "Head and shoulders", points: "multi", n: 7 },
  elliottimpulse: { name: "Elliott impulse wave (12345)", points: "multi", n: 6 },
  elliottcorrection: { name: "Elliott correction wave (ABC)", points: "multi", n: 4 },
};

export interface ToolGroup { id: string; name: string; sections: { title: string; tools: DrawKind[] }[] }
/** The left toolbar: one button per group, its menu lists the sections (like TradingView). */
export const TOOL_GROUPS: ToolGroup[] = [
  { id: "lines", name: "Lines", sections: [
    { title: "Lines", tools: ["trend", "ray", "infoline", "extended", "arrow", "hline", "hray", "vline", "cross"] },
    { title: "Channels", tools: ["channel", "fibchannel"] },
    { title: "Pitchforks", tools: ["pitchfork", "schiff", "modschiff"] },
  ] },
  { id: "fib", name: "Fibonacci", sections: [
    { title: "Fibonacci", tools: ["fib", "fibext", "fibchannel", "fibtz", "fibfan", "fibcircles"] },
    { title: "Gann", tools: ["gannbox", "gannfan"] },
  ] },
  { id: "patterns", name: "Patterns", sections: [
    { title: "Chart patterns", tools: ["xabcd", "abcd", "headshoulders", "threedrives"] },
    { title: "Elliott waves", tools: ["elliottimpulse", "elliottcorrection"] },
    { title: "Cycles", tools: ["cycle"] },
  ] },
  { id: "forecast", name: "Forecasting & measuring", sections: [
    { title: "Forecasting", tools: ["long", "short", "projection"] },
    { title: "Volume-based", tools: ["avwap"] },
    { title: "Measurers", tools: ["measure", "pricerange", "daterange", "datepricerange"] },
  ] },
  { id: "shapes", name: "Brushes & shapes", sections: [
    { title: "Brushes", tools: ["brush", "highlighter"] },
    { title: "Arrows", tools: ["arrowup", "arrowdown"] },
    { title: "Shapes", tools: ["rect", "rotrect", "circle", "ellipse", "triangle", "arc"] },
  ] },
  { id: "text", name: "Text & marks", sections: [{ title: "Text", tools: ["text", "note", "pricelabel", "flag"] }] },
];
export const TOOL_HOTKEY: Partial<Record<DrawKind, { key: string; shift?: boolean; label: string }>> = {
  trend: { key: "t", label: "Alt + T" },
  hline: { key: "h", label: "Alt + H" },
  hray: { key: "j", label: "Alt + J" },
  vline: { key: "v", label: "Alt + V" },
  cross: { key: "c", label: "Alt + C" },
  fib: { key: "f", label: "Alt + F" },
  rect: { key: "r", shift: true, label: "Alt + Shift + R" },
};

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
export const FIB_EXT = [0, 0.618, 1, 1.272, 1.618, 2.618];

/** Fractional candle index for a timestamp (extrapolates before/after the data). */
export function idxOfT(cs: Bar[], t: number): number {
  const n = cs.length;
  if (n === 0) return 0;
  const stepMs = n > 1 ? Math.max(1, cs[n - 1].t - cs[n - 2].t) : 60_000;
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cs[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return (t - cs[0].t) / stepMs;
  if (lo >= n) return n - 1 + (t - cs[n - 1].t) / stepMs;
  if (cs[lo].t === t) return lo;
  return lo - 1 + (t - cs[lo - 1].t) / (cs[lo].t - cs[lo - 1].t);
}
export function tOfIdx(cs: Bar[], idx: number): number {
  const n = cs.length;
  const stepMs = n > 1 ? Math.max(1, cs[n - 1].t - cs[n - 2].t) : 60_000;
  if (idx <= 0) return cs[0].t + idx * stepMs;
  if (idx >= n - 1) return cs[n - 1].t + (idx - (n - 1)) * stepMs;
  const i = Math.floor(idx);
  return cs[i].t + (idx - i) * (cs[i + 1].t - cs[i].t);
}

export interface Geo {
  cs: Bar[];
  toPx: (pt: DPoint) => { x: number; y: number };
  yOf: (price: number) => number;
  plotW: number;
  top: number;
  plotH: number;
}

const THREE = new Set<DrawKind>(["channel", "fibext", "triangle", "pitchfork", "schiff", "modschiff", "fibchannel", "rotrect", "arc", "projection"]);

/**
 * a = whole tool (entry end), b = target, c = stop, w = width (long / short tools).
 * A rectangle also has its other two corners (c1 = a's time and b's price, c2 = the reverse) and the middle of each side,
 * named after the point the side belongs to: at / bt move that point in time, ap / bp move it in price.
 */
export type Handle = "a" | "b" | "c" | "w" | "c1" | "c2" | "at" | "bt" | "ap" | "bp" | `m${number}`;

/** Where the draggable handles of a drawing are on screen. */
export function handlesOf(d: Drawing, g: Geo): { key: Handle; x: number; y: number; square?: boolean }[] {
  const A = g.toPx(d.a);
  if (d.m) return d.m.map((q, i) => ({ key: `m${i}` as Handle, ...g.toPx(q) }));
  if (d.kind === "pricelabel" || d.kind === "flag" || d.kind === "note") return [{ key: "a", x: A.x, y: A.y }];
  if (d.kind === "long" || d.kind === "short") {
    if (!d.b || !d.c) return [];
    const B = g.toPx(d.b);
    const x1 = A.x, x2 = Math.max(B.x, A.x + 40), xm = (x1 + x2) / 2;
    // entry (move the whole tool), target, stop, and the right edge (width)
    return [{ key: "a", x: x1, y: A.y }, { key: "b", x: xm, y: B.y }, { key: "c", x: xm, y: g.yOf(d.c.p) }, { key: "w", x: x2, y: A.y }];
  }
  if (d.kind === "hline" || d.kind === "vline" || d.kind === "cross" || d.kind === "hray" || d.kind === "text" || d.kind === "arrowup" || d.kind === "arrowdown" || d.kind === "avwap") return [{ key: "a", x: A.x, y: A.y }];
  if (d.kind === "brush" || d.kind === "highlighter") return [];
  if (!d.b) return [];
  if (d.kind === "rect") {
    const B = g.toPx(d.b), mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    // corners first: on a tiny rectangle they win over the side handles
    return [
      { key: "a", x: A.x, y: A.y }, { key: "b", x: B.x, y: B.y }, { key: "c1", x: A.x, y: B.y }, { key: "c2", x: B.x, y: A.y },
      { key: "at", x: A.x, y: my, square: true }, { key: "bt", x: B.x, y: my, square: true },
      { key: "ap", x: mx, y: A.y, square: true }, { key: "bp", x: mx, y: B.y, square: true },
    ];
  }
  const out: { key: Handle; x: number; y: number }[] = [{ key: "a", x: A.x, y: A.y }, { key: "b", ...g.toPx(d.b) }];
  if (d.c && THREE.has(d.kind)) out.push({ key: "c", ...g.toPx(d.c) });
  return out;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number, mode: "seg" | "ray" | "line" = "seg") {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  if (mode === "seg") t = Math.max(0, Math.min(1, t));
  else if (mode === "ray") t = Math.max(0, t);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Is the pointer on this drawing? Returns the handle being grabbed, or "move" for the body. */
export function hitDrawing(d: Drawing, g: Geo, x: number, y: number): Handle | "move" | null {
  for (const h of handlesOf(d, g)) if (Math.hypot(x - h.x, y - h.y) <= 10 && d.kind !== "text" && !(d.kind === "hline")) return h.key;
  const A = g.toPx(d.a);
  const near = 6;
  if (EXTRA.has(d.kind)) return hitExtra(d, g, x, y);
  switch (d.kind) {
    case "hline": return Math.abs(A.y - y) <= near ? "move" : null;
    case "hray": return Math.abs(A.y - y) <= near && x >= A.x - near ? "move" : null;
    case "vline": return Math.abs(A.x - x) <= near ? "move" : null;
    case "cross": return Math.abs(A.x - x) <= near || Math.abs(A.y - y) <= near ? "move" : null;
    case "text": {
      const w = (d.text || "Text").length * 7.5 + 16;
      return x >= A.x - 4 && x <= A.x + w && Math.abs(y - A.y) <= 12 ? "move" : null;
    }
    case "arrowup":
    case "arrowdown": return Math.abs(x - A.x) <= 12 && Math.abs(y - (A.y + (d.kind === "arrowup" ? 14 : -14))) <= 16 ? "move" : null;
    case "avwap": {
      const pts = avwapPoints(g.cs, d);
      for (let i = 1; i < pts.length; i++) {
        const P = g.toPx(pts[i - 1]), Q = g.toPx(pts[i]);
        if (segDist(x, y, P.x, P.y, Q.x, Q.y) <= near) return "move";
      }
      return null;
    }
    case "brush":
    case "highlighter": {
      const p = d.pts ?? [];
      for (let i = 1; i < p.length; i++) {
        const P = g.toPx(p[i - 1]), Q = g.toPx(p[i]);
        if (segDist(x, y, P.x, P.y, Q.x, Q.y) <= near) return "move";
      }
      return null;
    }
  }
  if (!d.b) return null;
  const B = g.toPx(d.b);
  switch (d.kind) {
    case "trend":
    case "arrow":
    case "infoline":
    case "measure": return segDist(x, y, A.x, A.y, B.x, B.y) <= near ? "move" : null;
    case "ray": return segDist(x, y, A.x, A.y, B.x, B.y, "ray") <= near ? "move" : null;
    case "extended": return segDist(x, y, A.x, A.y, B.x, B.y, "line") <= near ? "move" : null;
    case "rect": {
      const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x), y1 = Math.min(A.y, B.y), y2 = Math.max(A.y, B.y);
      return x >= x1 - 4 && x <= x2 + 4 && y >= y1 - 4 && y <= y2 + 4 ? "move" : null;
    }
    case "circle": {
      const r = Math.hypot(B.x - A.x, B.y - A.y);
      return Math.hypot(x - A.x, y - A.y) <= r + 4 ? "move" : null;
    }
    case "pricerange":
    case "daterange":
    case "triangle": {
      if (d.kind === "triangle") {
        if (!d.c) return segDist(x, y, A.x, A.y, B.x, B.y) <= near ? "move" : null;
        const C = g.toPx(d.c);
        if (segDist(x, y, A.x, A.y, B.x, B.y) <= near || segDist(x, y, B.x, B.y, C.x, C.y) <= near || segDist(x, y, C.x, C.y, A.x, A.y) <= near) return "move";
        const sgn = (p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number) => (p1x - p3x) * (p2y - p3y) - (p2x - p3x) * (p1y - p3y);
        const d1 = sgn(x, y, A.x, A.y, B.x, B.y), d2 = sgn(x, y, B.x, B.y, C.x, C.y), d3 = sgn(x, y, C.x, C.y, A.x, A.y);
        return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)) ? "move" : null;
      }
      const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x), y1 = Math.min(A.y, B.y), y2 = Math.max(A.y, B.y);
      return x >= x1 - 4 && x <= x2 + 4 && y >= y1 - 4 && y <= y2 + 4 ? "move" : null;
    }
    case "ellipse": {
      const cx = (A.x + B.x) / 2, cy = (A.y + B.y) / 2, rx = Math.abs(B.x - A.x) / 2 + 4, ry = Math.abs(B.y - A.y) / 2 + 4;
      return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 ? "move" : null;
    }
    case "channel": {
      if (segDist(x, y, A.x, A.y, B.x, B.y) <= near) return "move";
      if (d.c) {
        const off = g.toPx(d.c).y - (A.y + ((B.y - A.y) * (g.toPx(d.c).x - A.x)) / (B.x - A.x || 1));
        if (segDist(x, y, A.x, A.y + off, B.x, B.y + off) <= near) return "move";
      }
      return null;
    }
    case "fib": {
      const x1 = d.ext ? 0 : Math.min(A.x, B.x), x2 = d.ext ? g.plotW : Math.max(A.x, B.x, x1 + 30);
      return x >= x1 - 4 && x <= x2 + 4 && activeLv(d).some((l) => Math.abs(g.yOf(fibPrice(d, l.v)) - y) <= 5) ? "move" : null;
    }
    case "fibext": {
      if (!d.c) return segDist(x, y, A.x, A.y, B.x, B.y) <= near ? "move" : null;
      const C = g.toPx(d.c);
      if (segDist(x, y, A.x, A.y, B.x, B.y) <= near) return "move";
      return x >= (d.ext ? 0 : C.x) - 4 && activeLv(d).some((l) => Math.abs(g.yOf(d.c!.p + (d.b!.p - d.a.p) * l.v) - y) <= 5) ? "move" : null;
    }
    case "long":
    case "short": {
      if (!d.c) return null;
      const yc = g.yOf(d.c.p);
      const x1 = A.x, x2 = Math.max(B.x, A.x + 40);
      const y1 = Math.min(A.y, B.y, yc), y2 = Math.max(A.y, B.y, yc);
      return x >= x1 - 3 && x <= x2 + 3 && y >= y1 - 3 && y <= y2 + 3 ? "move" : null;
    }
  }
  return null;
}

/** New drawing after a handle (or the body) is dragged by `now`; `from` is where the drag started. */
export function dragDrawing(o: Drawing, mode: Handle | "move", from: DPoint, now: DPoint): Drawing {
  const dt = now.t - from.t, dp = now.p - from.p;
  const sh = (q: DPoint): DPoint => ({ t: q.t + dt, p: q.p + dp });
  if (mode === "move") return { ...o, a: sh(o.a), b: o.b && sh(o.b), c: o.c && sh(o.c), pts: o.pts?.map(sh), m: o.m?.map(sh) };
  if (mode.startsWith("m") && o.m) {
    const m = o.m.slice();
    m[Number(mode.slice(1))] = now;
    return { ...o, m, a: m[0], b: m[1] };
  }
  if (o.kind === "long" || o.kind === "short") {
    // the entry end carries the whole tool; target and stop only move their own price; "w" stretches the width in time
    if (mode === "a") return { ...o, a: sh(o.a), b: o.b && sh(o.b), c: o.c && sh(o.c) };
    if (mode === "b") return { ...o, b: { t: o.b?.t ?? o.a.t, p: now.p } };
    if (mode === "w") return { ...o, b: { t: Math.max(now.t, o.a.t + 1), p: o.b?.p ?? o.a.p } };
    return { ...o, c: { t: o.a.t, p: now.p } };
  }
  if (o.kind === "rect" && o.b && mode !== "a" && mode !== "b") {
    const a = { ...o.a }, b = { ...o.b };
    if (mode === "c1") { a.t = now.t; b.p = now.p; }
    else if (mode === "c2") { b.t = now.t; a.p = now.p; }
    else if (mode === "at") a.t = now.t;
    else if (mode === "bt") b.t = now.t;
    else if (mode === "ap") a.p = now.p;
    else if (mode === "bp") b.p = now.p;
    return { ...o, a, b };
  }
  return { ...o, [mode]: now } as Drawing;
}

/** The pointer shown over a handle, the way it will move. */
export function handleCursor(d: Drawing, mode: Handle | "move", g: Geo): string {
  if (mode === "move") return "move";
  if (d.kind === "long" || d.kind === "short") return mode === "w" ? "ew-resize" : mode === "b" || mode === "c" ? "ns-resize" : "pointer";
  if (d.kind !== "rect" || !d.b) return "pointer";
  if (mode === "at" || mode === "bt") return "ew-resize";
  if (mode === "ap" || mode === "bp") return "ns-resize";
  const h = handlesOf(d, g).find((x) => x.key === mode);
  const A = g.toPx(d.a), B = g.toPx(d.b);
  if (!h) return "pointer";
  return h.x < (A.x + B.x) / 2 === h.y < (A.y + B.y) / 2 ? "nwse-resize" : "nesw-resize";
}

/** Stop level of a position tool when it is first drawn: mirrors the target (1:1). */
export const defaultStop = (entry: number, target: number) => entry - (target - entry);

/** Anchored VWAP from the candle at `d.a`: one point per candle (volume-weighted; equal weights if the feed has no volume). */
export function avwapPoints(cs: Bar[], d: Drawing): DPoint[] {
  if (!cs.length) return [];
  const start = Math.max(0, Math.floor(idxOfT(cs, d.a.t) + 1e-9));
  const hasVol = cs.some((c) => (c.v ?? 0) > 0);
  let pv = 0, vv = 0;
  const out: DPoint[] = [];
  for (let i = start; i < cs.length; i++) {
    const c = cs[i];
    const v = hasVol ? c.v ?? 0 : 1;
    pv += ((c.h + c.l + c.c) / 3) * v;
    vv += v;
    if (vv > 0) out.push({ t: c.t, p: pv / vv });
  }
  return out;
}

const HANDLE_BLUE = "#2962ff";

/** Tools whose inside takes its own colour. */
export const BG_KINDS: DrawKind[] = ["rect", "ellipse", "circle", "triangle", "channel", "daterange", "datepricerange", "rotrect", "arc", "projection", "pitchfork", "schiff", "modschiff", "xabcd"];

export interface PaintEnv {
  ctx: CanvasRenderingContext2D;
  g: Geo;
  cs: Bar[];
  dec: number;
  UP: string;
  DOWN: string;
  ACC: string;
  /** chart background: the inside of the handles */
  bg?: string;
  /** the drawing / handle the pointer is over (or dragging) */
  hover?: { id: string; mode: Handle | "move" } | null;
}

const MONO = "11px ui-monospace, SFMono-Regular, Menlo, monospace";

function chip(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, color: string, plotW: number) {
  ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
  const w = ctx.measureText(text).width + 16;
  const x = Math.min(Math.max(cx, w / 2 + 4), plotW - w / 2 - 4);
  ctx.fillStyle = "rgba(8,8,10,0.92)";
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, cy - 10, w, 20, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, cy);
  ctx.font = MONO;
}

export function paintDrawing(env: PaintEnv, d: Drawing, preview: boolean, selected: boolean) {
  const { ctx, g, cs, dec, UP, DOWN } = env;
  const { plotW, top, plotH } = g;
  const col = d.color || env.ACC;
  const A = g.toPx(d.a);
  const lw = d.w || 1.4;
  const fa = (def: number) => (d.fill ?? def) * (preview ? 1.2 : 1);
  ctx.lineWidth = lw;
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.globalAlpha = preview ? 0.7 : 1;
  ctx.setLineDash(d.dash ? [6, 4] : []);
  ctx.textBaseline = "middle";
  /** Fill the inside of a shape: its own colour as chosen, otherwise the line colour at a light `def` opacity. */
  const area = (def: number, paint: () => void) => {
    ctx.save();
    if (d.bg) ctx.fillStyle = d.bg;
    ctx.globalAlpha = d.bg ? (preview ? 0.7 : 1) : fa(def);
    paint();
    ctx.restore();
  };
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  /** Extend the line through (A,B) to the plot edges. */
  const extend = (P: { x: number; y: number }, Q: { x: number; y: number }, both: boolean) => {
    if (Q.x === P.x) return line(P.x, both ? top : P.y, P.x, Q.y > P.y ? top + plotH : top);
    const k = (Q.y - P.y) / (Q.x - P.x);
    const x1 = both ? 0 : Q.x > P.x ? P.x : 0, x2 = Q.x > P.x ? plotW : both ? plotW : P.x;
    line(x1, P.y + k * (x1 - P.x), x2, P.y + k * (x2 - P.x));
  };

  if (EXTRA.has(d.kind)) {
    paintExtra(env, d, preview, col);
  } else switch (d.kind) {
    case "hline": {
      const y = Math.round(A.y) + 0.5;
      line(0, y, plotW, y);
      ctx.setLineDash([]);
      ctx.fillRect(plotW, y - 9, 74, 18);
      ctx.fillStyle = "#050505";
      ctx.textAlign = "left";
      ctx.fillText(d.a.p.toFixed(dec), plotW + 8, y);
      break;
    }
    case "hray": {
      const y = Math.round(A.y) + 0.5;
      line(A.x, y, plotW, y);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(A.x, y, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "vline": {
      const x = Math.round(A.x) + 0.5;
      line(x, top, x, top + plotH);
      break;
    }
    case "cross": {
      line(0, Math.round(A.y) + 0.5, plotW, Math.round(A.y) + 0.5);
      line(Math.round(A.x) + 0.5, top, Math.round(A.x) + 0.5, top + plotH);
      break;
    }
    case "text": {
      ctx.setLineDash([]);
      ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
      const txt = d.text || "Text";
      const w = ctx.measureText(txt).width + 16;
      ctx.fillStyle = "rgba(8,8,10,0.9)";
      ctx.beginPath();
      ctx.roundRect(A.x - 2, A.y - 11, w, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.textAlign = "left";
      ctx.fillText(txt, A.x + 6, A.y);
      ctx.font = MONO;
      break;
    }
    case "arrowup":
    case "arrowdown": {
      ctx.setLineDash([]);
      const up = d.kind === "arrowup";
      const s = up ? 1 : -1;
      const y0 = A.y + s * 4; // tip sits just past the price
      ctx.fillStyle = d.color || (up ? UP : DOWN);
      ctx.beginPath();
      ctx.moveTo(A.x, y0);
      ctx.lineTo(A.x - 9, y0 + s * 11);
      ctx.lineTo(A.x - 3.5, y0 + s * 11);
      ctx.lineTo(A.x - 3.5, y0 + s * 22);
      ctx.lineTo(A.x + 3.5, y0 + s * 22);
      ctx.lineTo(A.x + 3.5, y0 + s * 11);
      ctx.lineTo(A.x + 9, y0 + s * 11);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "avwap": {
      const pts = avwapPoints(cs, d);
      ctx.setLineDash([]);
      ctx.lineWidth = d.w || 1.8;
      ctx.beginPath();
      pts.forEach((pt, i) => {
        const P = g.toPx(pt);
        if (i === 0) ctx.moveTo(P.x, P.y);
        else ctx.lineTo(P.x, P.y);
      });
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(A.x, A.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (pts.length) {
        const L = g.toPx(pts[pts.length - 1]);
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "left";
        ctx.fillText("AVWAP", Math.min(L.x + 6, plotW - 44), L.y - 9);
        ctx.font = MONO;
      }
      break;
    }
    case "brush":
    case "highlighter": {
      const p = d.pts ?? [];
      if (p.length < 2) break;
      if (d.kind === "highlighter") {
        ctx.lineWidth = (d.w || 1.4) * 8 + 4;
        ctx.globalAlpha = preview ? 0.18 : 0.28;
      }
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      p.forEach((pt, i) => {
        const P = g.toPx(pt);
        if (i === 0) ctx.moveTo(P.x, P.y);
        else ctx.lineTo(P.x, P.y);
      });
      ctx.stroke();
      ctx.lineJoin = "miter";
      ctx.lineCap = "butt";
      break;
    }
    default: {
      if (!d.b) break;
      const B = g.toPx(d.b);
      if (d.kind === "trend") line(A.x, A.y, B.x, B.y);
      else if (d.kind === "infoline") {
        line(A.x, A.y, B.x, B.y);
        const dp = d.b.p - d.a.p;
        const bars = Math.round(idxOfT(cs, d.b.t) - idxOfT(cs, d.a.t));
        const ang = (Math.atan2(-(B.y - A.y), B.x - A.x) * 180) / Math.PI;
        chip(ctx, `${dp >= 0 ? "+" : ""}${dp.toFixed(dec)} (${((dp / d.a.p) * 100).toFixed(2)}%) · ${bars} bars · ${ang.toFixed(0)}°`, (A.x + B.x) / 2, (A.y + B.y) / 2 + (B.y < A.y ? 18 : -18), col, plotW);
      } else if (d.kind === "circle") {
        const r = Math.hypot(B.x - A.x, B.y - A.y);
        ctx.beginPath();
        ctx.arc(A.x, A.y, Math.max(r, 0.5), 0, Math.PI * 2);
        area(0.1, () => ctx.fill());
        ctx.stroke();
      } else if (d.kind === "triangle") {
        const C = d.c ? g.toPx(d.c) : null;
        ctx.beginPath();
        ctx.moveTo(A.x, A.y);
        ctx.lineTo(B.x, B.y);
        if (C) {
          ctx.lineTo(C.x, C.y);
          ctx.closePath();
          area(0.1, () => ctx.fill());
        }
        ctx.stroke();
      } else if (d.kind === "pricerange") {
        const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x, x1 + 2), y1 = Math.min(A.y, B.y), y2 = Math.max(A.y, B.y);
        const dp = d.b.p - d.a.p;
        const c2 = dp >= 0 ? UP : DOWN;
        ctx.fillStyle = c2;
        ctx.globalAlpha = fa(0.14);
        ctx.fillRect(x1, y1, Math.max(x2 - x1, 2), y2 - y1);
        ctx.globalAlpha = preview ? 0.7 : 1;
        ctx.strokeStyle = c2;
        const mx = (x1 + x2) / 2;
        line(mx, A.y, mx, B.y);
        const up = B.y < A.y;
        ctx.beginPath();
        ctx.moveTo(mx, B.y);
        ctx.lineTo(mx - 4, B.y + (up ? 8 : -8));
        ctx.lineTo(mx + 4, B.y + (up ? 8 : -8));
        ctx.closePath();
        ctx.fill();
        chip(ctx, `${dp >= 0 ? "+" : ""}${dp.toFixed(dec)} (${((dp / d.a.p) * 100).toFixed(2)}%)`, mx, up ? y1 - 14 : y2 + 14, c2, plotW);
      } else if (d.kind === "daterange") {
        const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x), y1 = Math.min(A.y, B.y), y2 = Math.max(A.y, B.y);
        const bars = Math.abs(Math.round(idxOfT(cs, d.b.t) - idxOfT(cs, d.a.t)));
        const mins = Math.round(Math.abs(d.b.t - d.a.t) / 60000);
        const dur = mins >= 1440 ? `${Math.floor(mins / 1440)}d ${Math.floor((mins % 1440) / 60)}h` : mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
        area(0.11, () => ctx.fillRect(x1, y1, Math.max(x2 - x1, 2), Math.max(y2 - y1, 2)));
        line(x1, A.y, x2, A.y);
        line(x1, y1, x1, y2);
        line(x2, y1, x2, y2);
        chip(ctx, `${bars} bars · ${dur}`, (x1 + x2) / 2, A.y - 14, col, plotW);
      }
      else if (d.kind === "ray") extend(A, B, false);
      else if (d.kind === "extended") extend(A, B, true);
      else if (d.kind === "arrow") {
        line(A.x, A.y, B.x, B.y);
        ctx.setLineDash([]);
        const ang = Math.atan2(B.y - A.y, B.x - A.x);
        ctx.beginPath();
        ctx.moveTo(B.x, B.y);
        ctx.lineTo(B.x - 12 * Math.cos(ang - 0.4), B.y - 12 * Math.sin(ang - 0.4));
        ctx.lineTo(B.x - 12 * Math.cos(ang + 0.4), B.y - 12 * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fill();
      } else if (d.kind === "measure") {
        ctx.setLineDash([5, 4]);
        line(A.x, A.y, B.x, B.y);
        ctx.setLineDash([]);
        const dp = d.b.p - d.a.p;
        const bars = Math.round(idxOfT(cs, d.b.t) - idxOfT(cs, d.a.t));
        chip(ctx, `${dp >= 0 ? "+" : ""}${dp.toFixed(dec)} (${((dp / d.a.p) * 100).toFixed(2)}%) · ${bars} bars`, (A.x + B.x) / 2, (A.y + B.y) / 2 - 18, dp >= 0 ? UP : DOWN, plotW);
      } else if (d.kind === "rect") {
        const x = Math.min(A.x, B.x), y = Math.min(A.y, B.y), w = Math.abs(B.x - A.x), h = Math.abs(B.y - A.y);
        area(0.1, () => ctx.fillRect(x, y, w, h));
        ctx.strokeRect(x, y, w, h);
      } else if (d.kind === "ellipse") {
        const cx = (A.x + B.x) / 2, cy = (A.y + B.y) / 2, rx = Math.abs(B.x - A.x) / 2, ry = Math.abs(B.y - A.y) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(rx, 0.5), Math.max(ry, 0.5), 0, 0, Math.PI * 2);
        area(0.1, () => ctx.fill());
        ctx.stroke();
      } else if (d.kind === "channel") {
        line(A.x, A.y, B.x, B.y);
        if (d.c) {
          const C = g.toPx(d.c);
          const base = A.y + ((B.y - A.y) * (C.x - A.x)) / (B.x - A.x || 1);
          const off = C.y - base;
          line(A.x, A.y + off, B.x, B.y + off);
          ctx.beginPath();
          ctx.moveTo(A.x, A.y);
          ctx.lineTo(B.x, B.y);
          ctx.lineTo(B.x, B.y + off);
          ctx.lineTo(A.x, A.y + off);
          ctx.closePath();
          area(0.07, () => ctx.fill());
          ctx.globalAlpha = preview ? 0.5 : 0.6;
          ctx.setLineDash([3, 4]);
          line(A.x, A.y + off / 2, B.x, B.y + off / 2);
        }
      } else if (d.kind === "fib") {
        const lvs = activeLv(d).slice().sort((p, q) => p.v - q.v);
        const x1 = d.ext ? 0 : Math.min(A.x, B.x), x2 = d.ext ? plotW - 70 : Math.max(A.x, B.x, x1 + 30);
        ctx.setLineDash([2, 3]);
        line(A.x, A.y, B.x, B.y);
        ctx.setLineDash(d.dash ? [6, 4] : []);
        ctx.textAlign = "left";
        lvs.forEach((l, k) => {
          const price = fibPrice(d, l.v);
          const y = Math.round(g.yOf(price)) + 0.5;
          const c2 = levelColor(d, l, col);
          ctx.strokeStyle = c2;
          ctx.fillStyle = c2;
          ctx.globalAlpha = preview ? 0.7 : 1;
          line(x1, y, x2, y);
          if (d.lab !== "off") {
            ctx.globalAlpha = 0.9;
            levelText(ctx, lvText(l.v, price, d.lab, dec), x1, y);
          }
          if (k < lvs.length - 1) {
            const nextY = g.yOf(fibPrice(d, lvs[k + 1].v));
            ctx.globalAlpha = d.fill ?? 0.1;
            ctx.fillRect(x1, Math.min(y, nextY), x2 - x1, Math.abs(nextY - y));
          }
        });
      } else if (d.kind === "fibext") {
        ctx.setLineDash([2, 3]);
        line(A.x, A.y, B.x, B.y);
        if (d.c) {
          const C = g.toPx(d.c);
          line(B.x, B.y, C.x, C.y);
          ctx.setLineDash(d.dash ? [6, 4] : []);
          const x1 = d.ext ? 0 : C.x, x2 = Math.max(plotW - 90, C.x + 60);
          ctx.textAlign = "left";
          activeLv(d).forEach((l, k) => {
            const price = d.c!.p + (d.b!.p - d.a.p) * l.v;
            const y = Math.round(g.yOf(price)) + 0.5;
            const c2 = levelColor(d, l, col);
            ctx.strokeStyle = c2;
            ctx.fillStyle = c2;
            ctx.globalAlpha = preview ? 0.7 : 1;
            line(x1, y, x2, y);
            if (d.lab !== "off") {
              ctx.globalAlpha = 0.9;
              levelText(ctx, lvText(l.v, price, d.lab, dec), x1, y);
            }
          });
        }
      } else if (d.kind === "long" || d.kind === "short") {
        const isLong = d.kind === "long";
        const stopP = d.c?.p ?? defaultStop(d.a.p, d.b.p);
        const yS = g.yOf(stopP);
        const x1 = A.x, x2 = Math.max(B.x, A.x + 40);
        const yT = B.y;
        const alpha = preview ? 0.7 : 1;
        const po = posOpts(d);
        const UPc = po.targetColor || "#22ab94", DOWNc = po.stopColor || "#f23645";
        ctx.setLineDash([]);
        const zone = (ya: number, yb: number, color: string) => {
          const top = Math.min(ya, yb), h = Math.abs(yb - ya);
          ctx.globalAlpha = (preview ? 0.7 : 1) * po.fill;
          ctx.fillStyle = color;
          ctx.fillRect(x1, top, x2 - x1, h);
        };
        zone(A.y, yT, UPc);
        zone(A.y, yS, DOWNc);
        // the zone between the entry and the LIVE price (the close of the current candle, i.e. the candle body, not its wick) gets darker
        {
          const sgn0 = isLong ? 1 : -1;
          const iS = Math.max(0, Math.floor(idxOfT(cs, d.a.t) + 1e-9));
          const iE = Math.min(cs.length - 1, Math.floor(idxOfT(cs, d.b.t) + 1e-9));
          if (cs.length && iE >= iS && iS <= cs.length - 1) {
            const live = cs[iE].c;
            const dark = (ya: number, yb: number, color: string) => {
              if (Math.abs(yb - ya) < 0.5) return;
              ctx.globalAlpha = (preview ? 0.7 : 1) * Math.min(0.5, po.fill * 1.3);
              ctx.fillStyle = color;
              ctx.fillRect(x1, Math.min(ya, yb), x2 - x1, Math.abs(yb - ya));
            };
            if (sgn0 * (live - d.a.p) > 0) {
              const lim = sgn0 * (live - d.b.p) > 0 ? d.b.p : live; // never past the target
              dark(A.y, g.yOf(lim), UPc);
            } else if (sgn0 * (live - d.a.p) < 0) {
              const lim = sgn0 === 1 ? Math.max(live, stopP) : Math.min(live, stopP); // never past the stop
              dark(A.y, g.yOf(lim), DOWNc);
            }
          }
        }
        // entry line
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.lineWidth = 1.2;
        line(x1, Math.round(A.y) + 0.5, x2, Math.round(A.y) + 0.5);
        ctx.lineWidth = 1;
        // profit is up for a long and down for a short
        const sg = isLong ? 1 : -1;
        const gain = sg * (d.b.p - d.a.p), risk = -sg * (stopP - d.a.p);
        const rr = risk !== 0 ? Math.abs(gain / risk) : 0;
        const pct = (v: number) => ((v / d.a.p) * 100).toFixed(2);
        const mid = (x1 + x2) / 2;
        const showStats = po.always || selected || preview;
        const has = (k: PosStat) => po.stats.includes(k);
        const FONT = "600 11.5px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif";
        // labels sit inside their zone on solid chips (like TradingView's position tool)
        const tag = (text: string, cy: number, color: string, bold = false, dark = false) => {
          ctx.font = bold ? FONT.replace("600", "700") : FONT;
          const w = ctx.measureText(text).width + 16;
          const cx = Math.min(Math.max(mid, w / 2 + 2), plotW - w / 2 - 2);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = dark ? "rgba(24,24,28,0.96)" : color;
          ctx.beginPath();
          ctx.roundRect(cx - w / 2, cy - 10, w, 20, 5);
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(text, cx, cy);
          ctx.font = MONO;
        };
        const placeIn = (yEdge: number) => (yEdge < A.y ? Math.min(A.y - 16, Math.max(yEdge + 16, yEdge + 14)) : Math.max(A.y + 16, Math.min(yEdge - 16, yEdge - 14)));
        const zoneTall = (ye: number) => Math.abs(ye - A.y) >= 38;
        const sgn = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(dec)}`;
        const sideText = (word: string, val: number, price: number, amt: PosStat, pr: PosStat, pc: PosStat) => {
          const parts: string[] = [];
          if (has(amt)) parts.push(`${sgn(val)} (${pct(val)}%)`);
          else if (has(pc)) parts.push(`${pct(val)}%`);
          if (has(pr)) parts.push(`@ ${price.toFixed(dec)}`);
          if (!parts.length) return "";
          return (po.compact ? "" : `${word}  `) + parts.join("  ");
        };
        if (showStats) {
          const tt = sideText("Target", gain, d.b.p, "tp", "tpPrice", "tpPct");
          const st = sideText("Stop", -risk, stopP, "sl", "slPrice", "slPct");
          if (tt && zoneTall(yT)) tag(tt, placeIn(yT), UPc);
          if (st && zoneTall(yS)) tag(st, placeIn(yS), DOWNc);
          const mp: string[] = [];
          if (!po.compact) mp.push(isLong ? "LONG" : "SHORT");
          if (has("rr")) mp.push(`R:R ${rr.toFixed(2)}`);
          if (has("qty")) mp.push(`Qty ${po.qty}`);
          if (mp.length) tag(mp.join("  ·  "), A.y, "", true, true);
        }
        // price labels on the right edge (entry / target / stop levels)
        if (po.labels) {
          const lab = (price: number, y: number, color: string) => {
            ctx.font = MONO;
            const text = price.toFixed(dec);
            const w = ctx.measureText(text).width + 10;
            const lx = Math.min(x2, plotW - 2) - w;
            ctx.globalAlpha = alpha;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.roundRect(lx, y - 8, w, 16, 3);
            ctx.fill();
            ctx.fillStyle = "#fff";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(text, lx + w / 2, y);
          };
          lab(d.a.p, A.y, "rgba(24,24,28,0.96)");
          lab(d.b.p, yT, UPc);
          lab(stopP, yS, DOWNc);
        }
        ctx.globalAlpha = 1;
      }
      break;
    }
  }
  ctx.setLineDash([]);
  const hov = env.hover && env.hover.id === d.id ? env.hover.mode : null;
  if (selected || hov) {
    // TradingView-style handles: hollow blue rings at the points, small squares on the sides
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2;
    ctx.strokeStyle = HANDLE_BLUE;
    for (const h of handlesOf(d, g)) {
      const r = hov === h.key ? 7 : 6;
      ctx.fillStyle = env.bg || "#0f1014";
      ctx.beginPath();
      if (h.square) ctx.roundRect(h.x - r + 0.5, h.y - r + 0.5, r * 2 - 1, r * 2 - 1, 3);
      else ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
}


// ───────────────────────── extra tools (pitchforks, Gann, patterns, labels ...) ─────────────────────────
const EXTRA = new Set<DrawKind>([
  "pitchfork", "schiff", "modschiff", "fibchannel", "fibtz", "fibfan", "fibcircles", "gannbox", "gannfan", "cycle",
  "datepricerange", "rotrect", "arc", "projection", "pricelabel", "flag", "note",
  "abcd", "xabcd", "threedrives", "headshoulders", "elliottimpulse", "elliottcorrection",
]);

interface XSeg { x1: number; y1: number; x2: number; y2: number; k?: 0 | 1 | 2; c?: string }
interface XFill { pts: [number, number][]; a: number; c?: string; hit?: boolean }
interface XLabel { x: number; y: number; text: string; chip?: boolean; c?: string; align?: CanvasTextAlign; bold?: boolean }
interface XBuilt { segs: XSeg[]; fills: XFill[]; labels: XLabel[] }
type XP = { x: number; y: number };

const LV_DEFAULTS: Partial<Record<DrawKind, { on: number[]; off: number[] }>> = {
  fib: { on: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1], off: [0.705, 0.886, 1.272, 1.618, 2.618, 3.618, 4.236] },
  fibext: { on: [0, 0.618, 1, 1.272, 1.618, 2.618], off: [0.236, 0.382, 0.5, 0.786, 2, 3.618, 4.236] },
  fibchannel: { on: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618], off: [2, 2.618] },
};
export const hasLevels = (k: DrawKind) => !!LV_DEFAULTS[k];
export function defaultLevels(k: DrawKind): { v: number; on: boolean; c?: string }[] {
  const x = LV_DEFAULTS[k];
  return x ? [...x.on.map((v) => ({ v, on: true })), ...x.off.map((v) => ({ v, on: false }))] : [];
}
export const levelsOf = (d: Drawing) => d.levels ?? defaultLevels(d.kind);
export const activeLv = (d: Drawing) => levelsOf(d).filter((l) => l.on);
/** TradingView's colour for each Fibonacci level, used until the drawing is given one colour of its own. */
const LEVEL_COLORS: Record<string, string> = {
  "0": "#787b86", "0.236": "#f23645", "0.382": "#ff9800", "0.5": "#4caf50", "0.618": "#089981", "0.705": "#00bcd4",
  "0.786": "#00bcd4", "0.886": "#64b5f6", "1": "#787b86", "1.272": "#ff9800", "1.618": "#2962ff", "2": "#4caf50",
  "2.618": "#f23645", "3.618": "#9c27b0", "4.236": "#e91e63",
};
/** A level's own colour, else the drawing's, else TradingView's. */
export const levelColor = (d: Drawing, l: { v: number; c?: string }, col: string) => l.c || (d.color ? col : LEVEL_COLORS[String(l.v)] || col);
/** Level text sits left of the lines, as in TradingView; inside them when there is no room on the left. */
function levelText(ctx: CanvasRenderingContext2D, text: string, x1: number, y: number) {
  const left = x1 - 10 - ctx.measureText(text).width >= 4;
  ctx.textAlign = left ? "right" : "left";
  ctx.fillText(text, left ? x1 - 10 : x1 + 10, y);
  ctx.textAlign = "left";
}
function lvText(lv: number, price: number, mode: Drawing["lab"], dec: number) {
  return mode === "price" ? price.toFixed(dec) : mode === "level" ? String(lv) : `${lv} (${price.toFixed(dec)})`;
}
/** Fib retracement price at a level (0 = B end, 1 = A end; swapped when reversed). */
const fibPrice = (d: Drawing, lv: number) => (d.rev ? d.a.p + (d.b!.p - d.a.p) * lv : d.b!.p + (d.a.p - d.b!.p) * lv);

const FIB_CH = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];
const FIB_TZ = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];
const FAN_LV = [0.25, 0.382, 0.5, 0.618, 0.75, 1];
const GANN_R: [number, string][] = [[1 / 8, "1×8"], [1 / 5, "1×5"], [1 / 4, "1×4"], [1 / 3, "1×3"], [1 / 2, "1×2"], [1, "1×1"], [2, "2×1"], [3, "3×1"], [4, "4×1"], [5, "5×1"], [8, "8×1"]];
const FIB_CIRC = [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];

function buildExtra(d: Drawing, g: Geo, dec: number, cs: Bar[]): XBuilt {
  const segs: XSeg[] = [], fills: XFill[] = [], labels: XLabel[] = [];
  const { plotW, top, plotH } = g;
  const seg = (a: XP, b: XP, k: 0 | 1 | 2 = 0) => segs.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, k });
  /** From P along v to the left/right plot edge. */
  const rayEnd = (P: XP, v: XP): XP => {
    if (Math.abs(v.x) < 1e-6) return { x: P.x, y: v.y >= 0 ? top + plotH : top };
    const X = v.x > 0 ? plotW : 0;
    return { x: X, y: P.y + ((X - P.x) / v.x) * v.y };
  };
  const ray = (P: XP, v: XP, k: 0 | 1 | 2 = 0) => { const E = rayEnd(P, v); seg(P, E, k); return E; };
  const A = g.toPx(d.a);
  const B = d.b ? g.toPx(d.b) : null;
  const C = d.c ? g.toPx(d.c) : null;
  const mid = (p: XP, q: XP): XP => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const pct = (dp: number) => `${dp >= 0 ? "+" : ""}${dp.toFixed(dec)} (${((dp / d.a.p) * 100).toFixed(2)}%)`;

  switch (d.kind) {
    case "pitchfork":
    case "schiff":
    case "modschiff": {
      if (!B) break;
      seg(A, B, 2);
      if (!C) break;
      const O: XP = d.kind === "pitchfork" ? A : d.kind === "schiff" ? { x: A.x, y: (A.y + B.y) / 2 } : mid(A, B);
      const M = mid(B, C);
      const v = { x: M.x - O.x, y: M.y - O.y };
      if (Math.hypot(v.x, v.y) < 1) break;
      ray(O, v);
      const eb = ray(B, v), ec = ray(C, v);
      seg(B, C, 1);
      fills.push({ pts: [[B.x, B.y], [eb.x, eb.y], [ec.x, ec.y], [C.x, C.y]], a: 0.07 });
      break;
    }
    case "fibchannel": {
      if (!B) break;
      if (!C) { seg(A, B); break; }
      const off = C.y - (A.y + ((B.y - A.y) * (C.x - A.x)) / (B.x - A.x || 1));
      activeLv(d).forEach((l) => {
        const lv = l.v;
        segs.push({ x1: A.x, y1: A.y + off * lv, x2: B.x, y2: B.y + off * lv, k: 0, c: levelColor(d, l, "") || undefined });
        if (d.lab !== "off") labels.push({ x: B.x + 6, y: B.y + off * lv, text: String(lv), align: "left", c: levelColor(d, l, "") || undefined });
      });
      break;
    }
    case "fibtz": {
      if (!B) break;
      const dx = B.x - A.x;
      if (Math.abs(dx) < 2) break;
      seg(A, { x: B.x, y: A.y }, 1);
      FIB_TZ.forEach((f) => {
        const x = A.x + f * dx;
        if (x < -20 || x > plotW + 20) return;
        seg({ x, y: top }, { x, y: top + plotH }, f === 0 || f === 1 ? 0 : 2);
        labels.push({ x: x + 3, y: top + 10, text: String(f), align: "left" });
      });
      break;
    }
    case "fibfan": {
      if (!B) break;
      seg({ x: B.x, y: A.y }, B, 1);
      FAN_LV.forEach((lv) => {
        const T = { x: B.x, y: A.y + (B.y - A.y) * lv };
        ray(A, { x: T.x - A.x, y: T.y - A.y }, lv === 1 ? 0 : 2);
        labels.push({ x: T.x + 4, y: T.y, text: String(lv), align: "left" });
      });
      break;
    }
    case "fibcircles": {
      if (!B) break;
      const c = mid(A, B), R0 = Math.hypot(B.x - A.x, B.y - A.y) / 2;
      seg(A, B, 1);
      FIB_CIRC.forEach((lv, k) => {
        const r = R0 * lv;
        for (let i = 0; i < 48; i++) {
          const t1 = (i / 48) * Math.PI * 2, t2 = ((i + 1) / 48) * Math.PI * 2;
          seg({ x: c.x + r * Math.cos(t1), y: c.y + r * Math.sin(t1) }, { x: c.x + r * Math.cos(t2), y: c.y + r * Math.sin(t2) }, k % 2 ? 2 : 0);
        }
        labels.push({ x: c.x + r + 3, y: c.y, text: String(lv), align: "left" });
      });
      break;
    }
    case "gannbox": {
      if (!B) break;
      const P1 = { x: A.x, y: A.y }, P2 = { x: B.x, y: A.y }, P3 = { x: B.x, y: B.y }, P4 = { x: A.x, y: B.y };
      seg(P1, P2); seg(P2, P3); seg(P3, P4); seg(P4, P1);
      seg(P1, P3, 1); seg(P2, P4, 1);
      [0.25, 0.5, 0.75].forEach((f) => {
        seg({ x: A.x + (B.x - A.x) * f, y: A.y }, { x: A.x + (B.x - A.x) * f, y: B.y }, 2);
        seg({ x: A.x, y: A.y + (B.y - A.y) * f }, { x: B.x, y: A.y + (B.y - A.y) * f }, 2);
      });
      fills.push({ pts: [[P1.x, P1.y], [P2.x, P2.y], [P3.x, P3.y], [P4.x, P4.y]], a: 0.06, hit: true });
      break;
    }
    case "gannfan": {
      if (!B) break;
      const dx = B.x - A.x, dy = B.y - A.y;
      if (Math.abs(dx) < 2) break;
      GANN_R.forEach(([r, name]) => {
        const E = ray(A, { x: dx, y: dy * r }, r === 1 ? 0 : 2);
        const lx = Math.max(10, Math.min(plotW - 24, E.x - 4));
        labels.push({ x: lx, y: A.y + ((lx - A.x) / dx) * dy * r - 7, text: name, align: "right" });
      });
      break;
    }
    case "cycle": {
      if (!B) break;
      const dx = B.x - A.x;
      if (Math.abs(dx) < 3) break;
      for (let i = 0; i < 300; i++) {
        const x = A.x + i * dx;
        if (x < -4 || x > plotW + 4) { if (i > 0) break; else continue; }
        seg({ x, y: top }, { x, y: top + plotH }, i === 0 ? 0 : 2);
      }
      break;
    }
    case "datepricerange": {
      if (!B) break;
      const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x), y1 = Math.min(A.y, B.y), y2 = Math.max(A.y, B.y);
      seg({ x: x1, y: y1 }, { x: x2, y: y1 }); seg({ x: x2, y: y1 }, { x: x2, y: y2 }); seg({ x: x2, y: y2 }, { x: x1, y: y2 }); seg({ x: x1, y: y2 }, { x: x1, y: y1 });
      seg(A, B, 1);
      fills.push({ pts: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], a: 0.1, hit: true });
      const bars = Math.abs(Math.round(idxOfT(cs, d.b!.t) - idxOfT(cs, d.a.t)));
      const dp = d.b!.p - d.a.p;
      labels.push({ x: (x1 + x2) / 2, y: B.y < A.y ? y1 - 14 : y2 + 14, text: `${pct(dp)} · ${bars} bars`, chip: true });
      break;
    }
    case "rotrect": {
      if (!B) break;
      if (!C) { seg(A, B); break; }
      const ux = B.x - A.x, uy = B.y - A.y, L = Math.hypot(ux, uy) || 1;
      const nx = -uy / L, ny = ux / L;
      const w = (C.x - A.x) * nx + (C.y - A.y) * ny;
      const P3 = { x: B.x + nx * w, y: B.y + ny * w }, P4 = { x: A.x + nx * w, y: A.y + ny * w };
      seg(A, B); seg(B, P3); seg(P3, P4); seg(P4, A);
      fills.push({ pts: [[A.x, A.y], [B.x, B.y], [P3.x, P3.y], [P4.x, P4.y]], a: 0.1, hit: true });
      break;
    }
    case "arc": {
      if (!B) break;
      if (!C) { seg(A, B); break; }
      const m = mid(A, B), ctl = { x: 2 * C.x - m.x, y: 2 * C.y - m.y };
      let prev = A;
      const poly: [number, number][] = [[A.x, A.y]];
      for (let i = 1; i <= 36; i++) {
        const t = i / 36, u = 1 - t;
        const P = { x: u * u * A.x + 2 * u * t * ctl.x + t * t * B.x, y: u * u * A.y + 2 * u * t * ctl.y + t * t * B.y };
        seg(prev, P);
        poly.push([P.x, P.y]);
        prev = P;
      }
      fills.push({ pts: poly, a: 0.08, hit: true });
      break;
    }
    case "projection": {
      if (!B) break;
      seg(A, B);
      if (!C) break;
      const D = { x: C.x + B.x - A.x, y: C.y + B.y - A.y };
      seg(C, D); seg(A, C, 1); seg(B, D, 1);
      fills.push({ pts: [[A.x, A.y], [B.x, B.y], [D.x, D.y], [C.x, C.y]], a: 0.08 });
      const dp = d.b!.p - d.a.p;
      labels.push({ x: D.x, y: D.y + (D.y <= C.y ? -14 : 14), text: `${dp >= 0 ? "+" : ""}${dp.toFixed(dec)}`, chip: true });
      break;
    }
    case "pricelabel": {
      const text = d.a.p.toFixed(dec);
      const w = text.length * 7 + 18;
      seg(A, { x: A.x + 10, y: A.y }, 0);
      fills.push({ pts: [[A.x + 10, A.y - 10], [A.x + 10 + w, A.y - 10], [A.x + 10 + w, A.y + 10], [A.x + 10, A.y + 10]], a: 1, c: "rgba(8,8,10,.92)", hit: true });
      seg({ x: A.x + 10, y: A.y - 10 }, { x: A.x + 10 + w, y: A.y - 10 }); seg({ x: A.x + 10 + w, y: A.y - 10 }, { x: A.x + 10 + w, y: A.y + 10 });
      seg({ x: A.x + 10 + w, y: A.y + 10 }, { x: A.x + 10, y: A.y + 10 }); seg({ x: A.x + 10, y: A.y + 10 }, { x: A.x + 10, y: A.y - 10 });
      labels.push({ x: A.x + 18, y: A.y, text, align: "left", bold: true });
      break;
    }
    case "flag": {
      seg(A, { x: A.x, y: A.y - 30 });
      fills.push({ pts: [[A.x, A.y - 30], [A.x + 20, A.y - 24], [A.x, A.y - 17]], a: 1, hit: true });
      break;
    }
    case "note": {
      const text = d.text || "Note";
      const w = Math.max(40, text.length * 7 + 18);
      const x1 = A.x, y1 = A.y - 12, x2 = A.x + w, y2 = A.y + 12;
      fills.push({ pts: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], a: 1, c: "rgba(8,8,10,.92)", hit: true });
      seg({ x: x1, y: y1 }, { x: x2, y: y1 }); seg({ x: x2, y: y1 }, { x: x2, y: y2 }); seg({ x: x2, y: y2 }, { x: x1, y: y2 }); seg({ x: x1, y: y2 }, { x: x1, y: y1 });
      labels.push({ x: x1 + 9, y: A.y, text, align: "left" });
      break;
    }
    default: {
      // multi-point patterns
      const m = (d.m ?? []).map((q) => g.toPx(q));
      const n = m.length;
      for (let i = 1; i < n; i++) seg(m[i - 1], m[i]);
      const names: Record<string, string[]> = {
        abcd: ["A", "B", "C", "D"],
        xabcd: ["X", "A", "B", "C", "D"],
        threedrives: ["0", "1", "2", "3", "4", "5", "6"],
        headshoulders: ["", "Left shoulder", "", "Head", "", "Right shoulder", ""],
        elliottimpulse: ["0", "1", "2", "3", "4", "5"],
        elliottcorrection: ["0", "A", "B", "C"],
      };
      const nm = names[d.kind] ?? [];
      m.forEach((P, i) => {
        if (!nm[i]) return;
        const pv = m[i - 1], nx = m[i + 1];
        const isHigh = (!pv || P.y <= pv.y) && (!nx || P.y <= nx.y);
        labels.push({ x: P.x, y: P.y + (isHigh ? -13 : 13), text: nm[i], bold: true });
      });
      const dp = (i: number, j: number) => Math.abs((d.m![j]?.p ?? 0) - (d.m![i]?.p ?? 0));
      const ratio = (a: number, b: number, c2: number, e: number, at: XP) => {
        const den = dp(a, b);
        if (den > 0) labels.push({ x: at.x, y: at.y, text: (dp(c2, e) / den).toFixed(3), chip: true });
      };
      if (d.kind === "abcd") {
        if (n >= 3) { seg(m[0], m[2], 1); ratio(0, 1, 1, 2, mid(m[0], m[2])); }
        if (n >= 4) { seg(m[1], m[3], 1); ratio(1, 2, 2, 3, mid(m[1], m[3])); }
      } else if (d.kind === "xabcd") {
        if (n >= 3) { seg(m[0], m[2], 1); ratio(0, 1, 1, 2, mid(m[0], m[2])); fills.push({ pts: [[m[0].x, m[0].y], [m[1].x, m[1].y], [m[2].x, m[2].y]], a: 0.08 }); }
        if (n >= 4) { seg(m[1], m[3], 1); ratio(1, 2, 2, 3, mid(m[1], m[3])); }
        if (n >= 5) { seg(m[2], m[4], 1); seg(m[0], m[4], 1); ratio(2, 3, 3, 4, mid(m[2], m[4])); ratio(0, 1, 1, 4, mid(m[0], m[4])); fills.push({ pts: [[m[2].x, m[2].y], [m[3].x, m[3].y], [m[4].x, m[4].y]], a: 0.08 }); }
      } else if (d.kind === "headshoulders" && n >= 5) {
        const v = { x: m[4].x - m[2].x, y: m[4].y - m[2].y };
        if (Math.hypot(v.x, v.y) > 1) { seg(m[2], m[4], 1); const e = rayEnd(m[4], v); seg(m[4], e, 1); }
      }
      break;
    }
  }
  return { segs, fills, labels };
}

function paintExtra(env: PaintEnv, d: Drawing, preview: boolean, col: string) {
  const { ctx, g, cs, dec } = env;
  if (!d.m && !d.b && d.kind !== "pricelabel" && d.kind !== "flag" && d.kind !== "note") return;
  const built = buildExtra(d, g, dec, cs);
  const base = preview ? 0.7 : 1;
  for (const f of built.fills) {
    if (f.pts.length < 3) continue;
    const own = f.a < 1 && !f.c && BG_KINDS.includes(d.kind) ? d.bg : undefined;
    ctx.globalAlpha = own || f.a >= 1 ? base : (d.fill ?? f.a) * (preview ? 1.2 : 1);
    ctx.fillStyle = own || f.c || col;
    ctx.beginPath();
    f.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }
  for (const s of built.segs) {
    ctx.strokeStyle = s.c || col;
    ctx.globalAlpha = base * (s.k === 2 ? 0.45 : 1);
    ctx.setLineDash(s.k === 1 ? [5, 4] : d.dash ? [6, 4] : []);
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = base;
  ctx.fillStyle = col;
  for (const l of built.labels) {
    if (l.chip) { chip(ctx, l.text, l.x, l.y, l.c || col, g.plotW); continue; }
    ctx.font = `${l.bold ? "600 " : ""}11px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = l.align || "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = l.c || col;
    ctx.fillText(l.text, l.x, l.y);
  }
  ctx.font = MONO;
  ctx.textAlign = "left";
}

function hitExtra(d: Drawing, g: Geo, x: number, y: number): Handle | "move" | null {
  if (!d.m && !d.b && d.kind !== "pricelabel" && d.kind !== "flag" && d.kind !== "note") return null;
  const built = buildExtra(d, g, 2, g.cs);
  for (const s of built.segs) if (segDist(x, y, s.x1, s.y1, s.x2, s.y2) <= 6) return "move";
  for (const f of built.fills) {
    if (!f.hit) continue;
    let inside = false;
    for (let i = 0, j = f.pts.length - 1; i < f.pts.length; j = i++) {
      const [xi, yi] = f.pts[i], [xj, yj] = f.pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1) + xi) inside = !inside;
    }
    if (inside) return "move";
  }
  return null;
}
