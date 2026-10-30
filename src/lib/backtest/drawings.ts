/** Drawing tools of the replay chart: data model, geometry (hit-testing / moving) and canvas painting. */
import type { Bar } from "./core";

export type DrawKind =
  | "trend" | "ray" | "extended" | "arrow" | "hline" | "hray" | "vline" | "cross"
  | "rect" | "ellipse" | "circle" | "triangle" | "channel" | "brush" | "highlighter"
  | "fib" | "fibext" | "measure" | "pricerange" | "daterange" | "long" | "short" | "avwap" | "infoline"
  | "text" | "arrowup" | "arrowdown";

export interface DPoint { t: number; p: number }
export interface Drawing {
  id: string;
  kind: DrawKind;
  a: DPoint;
  b?: DPoint;
  /** Third point (channel width, fib-extension anchor) or the stop level of a position tool. */
  c?: DPoint;
  /** Freehand points. */
  pts?: DPoint[];
  text?: string;
  color?: string;
  w?: number;
  dash?: boolean;
}

/** 1 = a click, 2 = a drag, 3 = a drag then a click, "free" = freehand. */
export const TOOL_META: Record<DrawKind, { name: string; points: 1 | 2 | 3 | "free" }> = {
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
};

export interface ToolGroup { id: string; name: string; sections: { title: string; tools: DrawKind[] }[] }
/** The left toolbar: one button per group, its menu lists the sections (like TradingView). */
export const TOOL_GROUPS: ToolGroup[] = [
  { id: "lines", name: "Lines", sections: [
    { title: "Lines", tools: ["trend", "ray", "infoline", "extended", "arrow", "hline", "hray", "vline", "cross"] },
    { title: "Channels", tools: ["channel"] },
  ] },
  { id: "fib", name: "Fibonacci", sections: [{ title: "Fibonacci", tools: ["fib", "fibext"] }] },
  { id: "forecast", name: "Forecasting & measuring", sections: [
    { title: "Forecasting", tools: ["long", "short"] },
    { title: "Volume-based", tools: ["avwap"] },
    { title: "Measurers", tools: ["measure", "pricerange", "daterange"] },
  ] },
  { id: "shapes", name: "Brushes & shapes", sections: [
    { title: "Brushes", tools: ["brush", "highlighter"] },
    { title: "Arrows", tools: ["arrowup", "arrowdown"] },
    { title: "Shapes", tools: ["rect", "circle", "ellipse", "triangle"] },
  ] },
  { id: "text", name: "Text", sections: [{ title: "Text", tools: ["text"] }] },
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

export const DRAW_COLORS = ["#f2f2ee", "#ffd34d", "#ff9f43", "#ff6b6b", "#51e08a", "#4dd8ff", "#4f8dff", "#b46eff", "#ff7ad9"];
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

export type Handle = "a" | "b" | "c";

/** Where the draggable handles of a drawing are on screen. */
export function handlesOf(d: Drawing, g: Geo): { key: Handle; x: number; y: number }[] {
  const A = g.toPx(d.a);
  if (d.kind === "long" || d.kind === "short") {
    if (!d.b || !d.c) return [];
    const B = g.toPx(d.b);
    return [{ key: "a", x: A.x, y: A.y }, { key: "b", x: B.x, y: B.y }, { key: "c", x: B.x, y: g.yOf(d.c.p) }];
  }
  if (d.kind === "hline" || d.kind === "vline" || d.kind === "cross" || d.kind === "hray" || d.kind === "text" || d.kind === "arrowup" || d.kind === "arrowdown" || d.kind === "avwap") return [{ key: "a", x: A.x, y: A.y }];
  if (d.kind === "brush" || d.kind === "highlighter") return [];
  if (!d.b) return [];
  const out = [{ key: "a" as Handle, x: A.x, y: A.y }, { key: "b" as Handle, ...g.toPx(d.b) }];
  if (d.c && (d.kind === "channel" || d.kind === "fibext" || d.kind === "triangle")) out.push({ key: "c", ...g.toPx(d.c) });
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
  for (const h of handlesOf(d, g)) if (Math.hypot(x - h.x, y - h.y) <= 8 && d.kind !== "text" && !(d.kind === "hline")) return h.key;
  const A = g.toPx(d.a);
  const near = 6;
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
      const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x, x1 + 30);
      return x >= x1 - 4 && x <= x2 + 4 && FIB_LEVELS.some((lv) => Math.abs(g.yOf(d.b!.p + (d.a.p - d.b!.p) * lv) - y) <= 5) ? "move" : null;
    }
    case "fibext": {
      if (!d.c) return segDist(x, y, A.x, A.y, B.x, B.y) <= near ? "move" : null;
      const C = g.toPx(d.c);
      if (segDist(x, y, A.x, A.y, B.x, B.y) <= near) return "move";
      return x >= C.x - 4 && FIB_EXT.some((lv) => Math.abs(g.yOf(d.c!.p + (d.b!.p - d.a.p) * lv) - y) <= 5) ? "move" : null;
    }
    case "long":
    case "short": {
      if (!d.c) return null;
      const yc = g.yOf(d.c.p);
      const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x);
      const y1 = Math.min(A.y, B.y, yc), y2 = Math.max(A.y, B.y, yc);
      return x >= x1 && x <= x2 && y >= y1 && y <= y2 ? "move" : null;
    }
  }
  return null;
}

/** New drawing after a handle (or the body) is dragged by `now`; `from` is where the drag started. */
export function dragDrawing(o: Drawing, mode: Handle | "move", from: DPoint, now: DPoint): Drawing {
  const dt = now.t - from.t, dp = now.p - from.p;
  const sh = (q: DPoint): DPoint => ({ t: q.t + dt, p: q.p + dp });
  if (mode === "move") return { ...o, a: sh(o.a), b: o.b && sh(o.b), c: o.c && sh(o.c), pts: o.pts?.map(sh) };
  if (o.kind === "long" || o.kind === "short") {
    if (mode === "a") return { ...o, a: now, c: o.c && { t: now.t, p: o.c.p } };
    if (mode === "b") return { ...o, b: now };
    return { ...o, c: { t: o.a.t, p: now.p } };
  }
  return { ...o, [mode]: now } as Drawing;
}

/** Stop level of a position tool when it is first drawn: mirrors the target (1:1). */
export const defaultStop = (entry: number, target: number) => entry - (target - entry);

/** Anchored VWAP from the candle at `d.a`: one point per candle (volume-weighted; equal weights if the feed has no volume). */
export function avwapPoints(cs: Bar[], d: Drawing): DPoint[] {
  if (!cs.length) return [];
  const start = Math.max(0, Math.ceil(idxOfT(cs, d.a.t) - 1e-9));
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

export interface PaintEnv {
  ctx: CanvasRenderingContext2D;
  g: Geo;
  cs: Bar[];
  dec: number;
  UP: string;
  DOWN: string;
  ACC: string;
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
  const lw = (d.w || 1.4) + (selected ? 0.6 : 0);
  ctx.lineWidth = lw;
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.globalAlpha = preview ? 0.7 : 1;
  ctx.setLineDash(d.dash ? [6, 4] : []);
  ctx.textBaseline = "middle";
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

  switch (d.kind) {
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
        ctx.globalAlpha = preview ? 0.12 : 0.1;
        ctx.fill();
        ctx.globalAlpha = preview ? 0.7 : 1;
        ctx.stroke();
      } else if (d.kind === "triangle") {
        const C = d.c ? g.toPx(d.c) : null;
        ctx.beginPath();
        ctx.moveTo(A.x, A.y);
        ctx.lineTo(B.x, B.y);
        if (C) {
          ctx.lineTo(C.x, C.y);
          ctx.closePath();
          ctx.globalAlpha = preview ? 0.12 : 0.1;
          ctx.fill();
          ctx.globalAlpha = preview ? 0.7 : 1;
        }
        ctx.stroke();
      } else if (d.kind === "pricerange") {
        const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x, x1 + 2), y1 = Math.min(A.y, B.y), y2 = Math.max(A.y, B.y);
        const dp = d.b.p - d.a.p;
        const c2 = dp >= 0 ? UP : DOWN;
        ctx.fillStyle = c2;
        ctx.globalAlpha = preview ? 0.1 : 0.14;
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
        ctx.globalAlpha = preview ? 0.08 : 0.11;
        ctx.fillRect(x1, y1, Math.max(x2 - x1, 2), Math.max(y2 - y1, 2));
        ctx.globalAlpha = preview ? 0.7 : 1;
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
        ctx.globalAlpha = preview ? 0.12 : 0.1;
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = preview ? 0.7 : 1;
        ctx.strokeRect(x, y, w, h);
      } else if (d.kind === "ellipse") {
        const cx = (A.x + B.x) / 2, cy = (A.y + B.y) / 2, rx = Math.abs(B.x - A.x) / 2, ry = Math.abs(B.y - A.y) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(rx, 0.5), Math.max(ry, 0.5), 0, 0, Math.PI * 2);
        ctx.globalAlpha = preview ? 0.12 : 0.1;
        ctx.fill();
        ctx.globalAlpha = preview ? 0.7 : 1;
        ctx.stroke();
      } else if (d.kind === "channel") {
        line(A.x, A.y, B.x, B.y);
        if (d.c) {
          const C = g.toPx(d.c);
          const base = A.y + ((B.y - A.y) * (C.x - A.x)) / (B.x - A.x || 1);
          const off = C.y - base;
          line(A.x, A.y + off, B.x, B.y + off);
          ctx.globalAlpha = 0.07;
          ctx.beginPath();
          ctx.moveTo(A.x, A.y);
          ctx.lineTo(B.x, B.y);
          ctx.lineTo(B.x, B.y + off);
          ctx.lineTo(A.x, A.y + off);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = preview ? 0.5 : 0.6;
          ctx.setLineDash([3, 4]);
          line(A.x, A.y + off / 2, B.x, B.y + off / 2);
        }
      } else if (d.kind === "fib") {
        const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x, x1 + 30);
        ctx.setLineDash([2, 3]);
        line(A.x, A.y, B.x, B.y);
        ctx.setLineDash(d.dash ? [6, 4] : []);
        ctx.textAlign = "left";
        FIB_LEVELS.forEach((lv, k) => {
          const price = d.b!.p + (d.a.p - d.b!.p) * lv;
          const y = Math.round(g.yOf(price)) + 0.5;
          ctx.globalAlpha = (preview ? 0.7 : 1) * (k === 0 || k === FIB_LEVELS.length - 1 ? 0.9 : 0.55);
          line(x1, y, x2, y);
          ctx.globalAlpha = 0.9;
          ctx.fillText(`${lv} (${price.toFixed(dec)})`, x2 + 6, y);
          if (k < FIB_LEVELS.length - 1) {
            const nextY = g.yOf(d.b!.p + (d.a.p - d.b!.p) * FIB_LEVELS[k + 1]);
            ctx.globalAlpha = k % 2 === 0 ? 0.05 : 0.025;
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
          const x1 = C.x, x2 = Math.max(plotW - 90, C.x + 60);
          ctx.textAlign = "left";
          FIB_EXT.forEach((lv, k) => {
            const price = d.c!.p + (d.b!.p - d.a.p) * lv;
            const y = Math.round(g.yOf(price)) + 0.5;
            ctx.globalAlpha = (preview ? 0.7 : 1) * (k === 0 ? 0.9 : 0.65);
            line(x1, y, x2, y);
            ctx.globalAlpha = 0.9;
            ctx.fillText(`${lv} (${price.toFixed(dec)})`, x2 + 6, y);
          });
        }
      } else if (d.kind === "long" || d.kind === "short") {
        const stopP = d.c?.p ?? defaultStop(d.a.p, d.b.p);
        const yS = g.yOf(stopP);
        const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x, x1 + 40);
        ctx.setLineDash([]);
        const zone = (ya: number, yb: number, color: string) => {
          ctx.fillStyle = color;
          ctx.globalAlpha = preview ? 0.14 : 0.2;
          ctx.fillRect(x1, Math.min(ya, yb), x2 - x1, Math.abs(yb - ya));
          ctx.globalAlpha = preview ? 0.7 : 1;
          ctx.strokeStyle = color;
          ctx.strokeRect(x1, Math.min(ya, yb), x2 - x1, Math.abs(yb - ya));
        };
        zone(A.y, B.y, UP);
        zone(A.y, yS, DOWN);
        ctx.strokeStyle = col;
        line(x1, A.y, x2, A.y);
        // profit is up for a long and down for a short
        const sg = d.kind === "long" ? 1 : -1;
        const gain = sg * (d.b.p - d.a.p), risk = -sg * (stopP - d.a.p);
        const rr = risk !== 0 ? Math.abs(gain / risk) : 0;
        const mid = (x1 + x2) / 2;
        chip(ctx, `Target ${gain >= 0 ? "+" : ""}${gain.toFixed(dec)} (${((gain / d.a.p) * 100).toFixed(2)}%)`, mid, B.y + (B.y < A.y ? -14 : 14), UP, plotW);
        chip(ctx, `Stop ${(-risk >= 0 ? "+" : "") + (-risk).toFixed(dec)} (${((-risk / d.a.p) * 100).toFixed(2)}%)`, mid, yS + (yS < A.y ? -14 : 14), DOWN, plotW);
        chip(ctx, `${d.kind === "long" ? "LONG" : "SHORT"} · R:R ${rr.toFixed(2)}`, mid, A.y, col, plotW);
      }
      break;
    }
  }
  ctx.setLineDash([]);
  if (selected) {
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = col;
    for (const h of handlesOf(d, g)) {
      ctx.fillStyle = "#050505";
      ctx.beginPath();
      ctx.arc(h.x, h.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
}
