import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from "react";
import type { Bar } from "@/lib/backtest/core";
import type { Pane } from "@/lib/backtest/indicators";

export interface ChartLine {
  id: string;
  price: number;
  tone: "up" | "down" | "muted" | "plain";
  label: string;
  draggable?: boolean;
  dashed?: boolean;
  /** TopStep-style tag on the line: [grip] text | size | ✕ */
  box?: { text: string; size: number; fill: "up" | "down" | "muted"; grip?: boolean; dragSide?: "long" | "short" };
}

export type DrawKind = "trend" | "ray" | "hline" | "rect" | "fib" | "measure" | "text";
export interface DPoint {
  t: number;
  p: number;
}
export interface Drawing {
  id: string;
  kind: DrawKind;
  a: DPoint;
  b?: DPoint;
  text?: string;
}
/** Empty string = follow the site theme. */
export interface ChartStyle {
  bg: string;
  grid: string;
  gridOn: boolean;
  crosshair: string;
  crossStyle: "dashed" | "solid" | "dotted";
  upBody: string;
  downBody: string;
  upWick: string;
  downWick: string;
  upBorder: string;
  downBorder: string;
  borders: boolean;
  priceLine: boolean;
}
export const DEFAULT_CHART_STYLE: ChartStyle = {
  bg: "", grid: "", gridOn: true, crosshair: "", crossStyle: "dashed",
  upBody: "", downBody: "", upWick: "", downWick: "", upBorder: "", downBorder: "", borders: false, priceLine: true,
};
export interface Overlay {
  id: string;
  color: string;
  /** One value per candle (null = not defined yet). */
  values: (number | null)[];
  dashed?: boolean;
  /** Second band line shares the colour but draws lighter (e.g. Bollinger bands). */
  faint?: boolean;
}

/** Fractional candle index for a timestamp (extrapolates before/after the data). */
function idxOfT(cs: Bar[], t: number): number {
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
function tOfIdx(cs: Bar[], idx: number): number {
  const n = cs.length;
  const stepMs = n > 1 ? Math.max(1, cs[n - 1].t - cs[n - 2].t) : 60_000;
  if (idx <= 0) return cs[0].t + idx * stepMs;
  if (idx >= n - 1) return cs[n - 1].t + (idx - (n - 1)) * stepMs;
  const i = Math.floor(idx);
  return cs[i].t + (idx - i) * (cs[i + 1].t - cs[i].t);
}
/** Shared crosshair time between synced charts (no React state: charts redraw themselves). */
const crossBus = { t: null as number | null, src: null as object | null, subs: new Set<() => void>() };
const notifyCross = () => crossBus.subs.forEach((f) => f());
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

interface Props {
  candles: Bar[];
  /** Active drawing tool (null = cursor). */
  tool?: DrawKind | null;
  drawings?: Drawing[];
  onDrawings?: (next: Drawing[]) => void;
  onToolDone?: () => void;
  onSelect?: (id: string | null) => void;
  overlays?: Overlay[];
  panes?: Pane[];
  chartStyle?: ChartStyle;
  syncCross?: boolean;
  /** Size the chart box to its parent with inline styles (no CSS classes needed). */
  fill?: boolean;
  onContext?: (clientX: number, clientY: number, price: number) => void;
  decimals: number;
  lines: ChartLine[];
  /** Live price while a line is being dragged. */
  onLineDrag?: (id: string, price: number) => void;
  /** Final price when the drag ends. */
  onLineDrop?: (id: string, price: number) => void;
  /** The ✕ on a tag was clicked. */
  onLineClose?: (id: string) => void;
  className?: string;
}
export interface ChartHandle {
  resetView: () => void;
  deleteSelected: () => void;
  hasSelection: () => boolean;
  selectById: (id: string | null) => void;
  snapshot: () => string | null;
}

const AXIS_W = 74;
const AXIS_H = 26;
const PAD_T = 12;
const PANE_H = 76;

function cssVar(el: Element, name: string, fallback: string) {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v || fallback;
}
const pad2 = (n: number) => String(n).padStart(2, "0");

function niceStep(range: number, target: number) {
  const raw = range / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}

export const ReplayChart = forwardRef<ChartHandle, Props>(function ReplayChart({ candles, decimals, lines, onLineDrag, onLineDrop, onLineClose, className, tool = null, drawings = [], onDrawings, onToolDone, onSelect, overlays = [], panes = [], chartStyle = DEFAULT_CHART_STYLE, onContext, syncCross = false, fill = false }, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const view = useRef({ visible: 90, offset: 0 });
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{ kind: "pan" | "line" | "draw" | "dmove" | "boxdrag"; id?: string; startX: number; startOffset: number; moved: boolean } | null>(null);
  const boxes = useRef<{ id: string; x: number; y: number; w: number; h: number; cx: number; grip: boolean }[]>([]);
  const geo = useRef({ top: PAD_T, plotH: 1, min: 0, max: 1, step: 1, first: 0, plotW: 1, panesH: 0 });
  const draft = useRef<{ kind: DrawKind; a: DPoint; b: DPoint } | null>(null);
  const selected = useRef<string | null>(null);
  const dDrag = useRef<{ id: string; mode: "move" | "a" | "b"; from: DPoint; orig: Drawing } | null>(null);
  const props = useRef({ candles, decimals, lines, onLineDrag, onLineDrop, onLineClose, tool, drawings, onDrawings, onToolDone, onSelect, overlays, panes, chartStyle, onContext, syncCross });
  props.current = { candles, decimals, lines, onLineDrag, onLineDrop, onLineClose, tool, drawings, onDrawings, onToolDone, onSelect, overlays, panes, chartStyle, onContext, syncCross };
  const raf = useRef(0);
  const token = useRef({}).current;

  const [diag, setDiag] = useState<string | null>(null);
  const drawMain = () => {
    raf.current = 0;
    const canvas = cv.current, box = wrap.current;
    if (!canvas || !box) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const W = box.clientWidth, H = box.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const { candles: cs, decimals: dec, lines: ls } = props.current;
    const UP = cssVar(box, "--theme-metric-accent", "#9be3b4");
    const DOWN = cssVar(box, "--theme-neg-accent", "#ee8b8b");
    const sty = props.current.chartStyle;
    const TEXT = getComputedStyle(box).color || "#ddd";
    const cs_ = props.current.chartStyle;
    const GRID = cs_.grid || "rgba(255,255,255,0.055)";
    if (cs_.bg) {
      ctx.fillStyle = cs_.bg;
      ctx.fillRect(0, 0, W, H);
    }
    const MUTED = "rgba(255,255,255,0.5)";

    const panesList = props.current.panes.slice(0, 2);
    const panesH = panesList.length * PANE_H;
    const plotW = W - AXIS_W, plotH = H - AXIS_H - PAD_T - panesH, top = PAD_T;
    const n = cs.length;
    if (n === 0 || plotW < 50 || plotH < 50) return;

    const v = view.current;
    v.visible = Math.max(12, Math.min(v.visible, Math.max(12, n + 40)));
    v.offset = Math.max(0, Math.min(v.offset, Math.max(0, n - 8)));
    const rightPad = Math.max(5, Math.round(v.visible * 0.2));
    const step = plotW / (v.visible + rightPad);
    const last = n - 1 - v.offset;
    const first = last - v.visible + 1;
    const i0 = Math.max(0, first), i1 = last;

    let min = Infinity, max = -Infinity;
    for (let i = i0; i <= i1; i++) {
      if (cs[i].l < min) min = cs[i].l;
      if (cs[i].h > max) max = cs[i].h;
    }
    // keep the position's own levels on screen, unless they'd flatten the candles (> 3x the candle range)
    const span0 = max - min || 1;
    for (const l of ls) {
      if (l.tone === "muted") continue;
      if (l.price > min - span0 * 1.5 && l.price < max + span0 * 1.5) {
        if (l.price < min) min = l.price;
        if (l.price > max) max = l.price;
      }
    }
    const span = max - min || 1;
    min -= span * 0.08;
    max += span * 0.08;
    const yOf = (p: number) => top + ((max - p) / (max - min)) * plotH;
    const pOf = (y: number) => max - ((y - top) / plotH) * (max - min);
    const xOf = (i: number) => (i - first) * step + step / 2;
    geo.current = { top, plotH, min, max, step, first, plotW, panesH };

    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textBaseline = "middle";

    // horizontal grid + price labels
    const ps = niceStep(max - min, 7);
    ctx.textAlign = "left";
    for (let p = Math.ceil(min / ps) * ps; p <= max; p += ps) {
      const y = Math.round(yOf(p)) + 0.5;
      if (sty.gridOn) {
        ctx.strokeStyle = GRID;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(plotW, y);
        ctx.stroke();
      }
      ctx.fillStyle = MUTED;
      ctx.fillText(p.toFixed(dec), plotW + 8, y);
    }

    // time labels (every ~95px) + day separators; day labels win when they would collide
    ctx.textAlign = "center";
    const every = Math.max(1, Math.round(95 / step));
    const dayLabels: { x: number; text: string }[] = [];
    const timeLabels: { x: number; text: string }[] = [];
    let prevDay = -1;
    for (let i = i0; i <= i1; i++) {
      const d = new Date(cs[i].t);
      const day = d.getDate();
      const isNewDay = prevDay !== -1 && day !== prevDay;
      prevDay = day;
      if (isNewDay) {
        const x = Math.round(xOf(i) - step / 2) + 0.5;
        ctx.strokeStyle = "rgba(255,255,255,0.08)";
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, top + plotH);
        ctx.stroke();
      }
      const dayText = `${d.toLocaleString(undefined, { month: "short" })} ${day}`;
      if (isNewDay || (i === i0 && every > 1)) dayLabels.push({ x: xOf(i), text: dayText });
      else if (i % every === 0) timeLabels.push({ x: xOf(i), text: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` });
    }
    const ly = top + plotH + panesH + AXIS_H / 2 + 2;
    ctx.fillStyle = TEXT;
    const clampX = (x: number, text: string) => {
      const half = ctx.measureText(text).width / 2 + 4;
      return Math.min(Math.max(x, half), plotW - half);
    };
    let prevDayX = -1e9;
    for (const l of dayLabels) {
      l.x = clampX(l.x, l.text);
      if (l.x - prevDayX < ctx.measureText(l.text).width + 14) {
        l.x = -1e9; // would overlap the previous day label
        continue;
      }
      prevDayX = l.x;
      ctx.fillText(l.text, l.x, ly);
    }
    ctx.fillStyle = MUTED;
    for (const l of timeLabels) {
      if (dayLabels.some((d) => Math.abs(d.x - l.x) < 62)) continue;
      ctx.fillText(l.text, clampX(l.x, l.text), ly);
    }

    // candles
    const bodyW = Math.max(1, Math.min(step * 0.72, 22));
    for (let i = i0; i <= i1; i++) {
      const c = cs[i];
      const up = c.c >= c.o;
      const body = (up ? sty.upBody : sty.downBody) || (up ? UP : DOWN);
      const wick = (up ? sty.upWick : sty.downWick) || body;
      const border = (up ? sty.upBorder : sty.downBorder) || body;
      const x = Math.round(xOf(i)) + 0.5;
      ctx.strokeStyle = wick;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, yOf(c.h));
      ctx.lineTo(x, yOf(c.l));
      ctx.stroke();
      const yo = yOf(c.o), yc = yOf(c.c);
      const y = Math.min(yo, yc), h = Math.max(1, Math.abs(yo - yc));
      const bx = Math.round(x - bodyW / 2), bw = Math.max(1, Math.round(bodyW));
      ctx.fillStyle = body;
      ctx.fillRect(bx, Math.round(y), bw, Math.round(h));
      if (sty.borders && bw > 3) {
        ctx.strokeStyle = border;
        ctx.strokeRect(bx + 0.5, Math.round(y) + 0.5, bw - 1, Math.max(1, Math.round(h) - 1));
      }
    }

    // current price
    const lastBar = cs[n - 1];
    if (sty.priceLine && (last === n - 1 || (n - 1 >= i0 && n - 1 <= i1))) {
      const y = Math.round(yOf(lastBar.c)) + 0.5;
      const lUp = lastBar.c >= lastBar.o;
      const col = (lUp ? sty.upBody : sty.downBody) || (lUp ? UP : DOWN);
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = col;
      ctx.fillRect(plotW, y - 9, AXIS_W, 18);
      ctx.fillStyle = "#050505";
      ctx.textAlign = "left";
      ctx.fillText(lastBar.c.toFixed(dec), plotW + 8, y);
    }

    // indicator overlays
    for (const ov of props.current.overlays) {
      ctx.strokeStyle = ov.color;
      ctx.lineWidth = ov.faint ? 1 : 1.4;
      ctx.globalAlpha = ov.faint ? 0.55 : 0.95;
      ctx.setLineDash(ov.dashed ? [5, 4] : []);
      ctx.beginPath();
      let pen = false;
      for (let i = Math.max(0, i0 - 1); i <= Math.min(i1 + 1, ov.values.length - 1); i++) {
        const val = ov.values[i];
        if (val == null) {
          pen = false;
          continue;
        }
        const x = xOf(i), y = yOf(val);
        if (!pen) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        pen = true;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
    }

    // drawings
    const ACC = cssVar(box, "--theme-ui-accent", "#f2f2ee");
    const px = (pt: DPoint) => ({ x: (idxOfT(cs, pt.t) - first) * step + step / 2, y: yOf(pt.p) });
    const paint = (d: { kind: DrawKind; a: DPoint; b?: DPoint; id?: string; text?: string }, preview: boolean) => {
      const sel = !preview && d.id === selected.current;
      const A = px(d.a);
      ctx.lineWidth = sel ? 2 : 1.4;
      ctx.strokeStyle = ACC;
      ctx.fillStyle = ACC;
      ctx.globalAlpha = preview ? 0.7 : 1;
      if (d.kind === "hline") {
        const y = Math.round(A.y) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(plotW, y);
        ctx.stroke();
        ctx.fillRect(plotW, y - 9, AXIS_W, 18);
        ctx.fillStyle = "#050505";
        ctx.textAlign = "left";
        ctx.fillText(d.a.p.toFixed(dec), plotW + 8, y);
      } else if (d.kind === "text") {
        ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
        const txt = d.text || "Text";
        const w = ctx.measureText(txt).width + 16;
        ctx.fillStyle = "rgba(8,8,10,0.9)";
        ctx.beginPath();
        ctx.roundRect(A.x - 2, A.y - 11, w, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ACC;
        ctx.textAlign = "left";
        ctx.fillText(txt, A.x + 6, A.y);
        ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
        if (sel) {
          ctx.beginPath();
          ctx.arc(A.x, A.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = "#050505";
          ctx.fill();
          ctx.stroke();
        }
      } else if (d.b) {
        const B = px(d.b);
        if (d.kind === "trend" || d.kind === "measure" || d.kind === "ray") {
          ctx.setLineDash(d.kind === "measure" ? [5, 4] : []);
          ctx.beginPath();
          ctx.moveTo(A.x, A.y);
          if (d.kind === "ray" && B.x !== A.x) {
            const dir = B.x > A.x ? 1 : -1;
            const farX = dir > 0 ? plotW : 0;
            ctx.lineTo(farX, A.y + ((B.y - A.y) / (B.x - A.x)) * (farX - A.x));
          } else ctx.lineTo(B.x, B.y);
          ctx.stroke();
          ctx.setLineDash([]);
          if (d.kind === "measure") {
            const dp = d.b.p - d.a.p;
            const bars = Math.round(idxOfT(cs, d.b.t) - idxOfT(cs, d.a.t));
            const text = `${dp >= 0 ? "+" : ""}${dp.toFixed(dec)} (${((dp / d.a.p) * 100).toFixed(2)}%) · ${bars} bars`;
            ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
            const w = ctx.measureText(text).width + 16;
            const mx = Math.min(Math.max((A.x + B.x) / 2, w / 2 + 4), plotW - w / 2 - 4), my = (A.y + B.y) / 2 - 18;
            ctx.fillStyle = "rgba(8,8,10,0.92)";
            ctx.beginPath();
            ctx.roundRect(mx - w / 2, my - 10, w, 20, 6);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = dp >= 0 ? UP : DOWN;
            ctx.textAlign = "center";
            ctx.fillText(text, mx, my);
            ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
          }
        } else if (d.kind === "rect") {
          const x = Math.min(A.x, B.x), y = Math.min(A.y, B.y), w = Math.abs(B.x - A.x), h = Math.abs(B.y - A.y);
          ctx.globalAlpha = preview ? 0.12 : 0.1;
          ctx.fillRect(x, y, w, h);
          ctx.globalAlpha = preview ? 0.7 : 1;
          ctx.strokeRect(x, y, w, h);
        } else if (d.kind === "fib") {
          const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x, x1 + 30);
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(A.x, A.y);
          ctx.lineTo(B.x, B.y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.textAlign = "left";
          FIB.forEach((lv, k) => {
            const price = d.b!.p + (d.a.p - d.b!.p) * lv;
            const y = Math.round(yOf(price)) + 0.5;
            ctx.globalAlpha = (preview ? 0.7 : 1) * (k === 0 || k === FIB.length - 1 ? 0.9 : 0.55);
            ctx.beginPath();
            ctx.moveTo(x1, y);
            ctx.lineTo(x2, y);
            ctx.stroke();
            ctx.globalAlpha = 0.9;
            ctx.fillStyle = ACC;
            ctx.fillText(`${lv} (${price.toFixed(dec)})`, x2 + 6, y);
            if (k < FIB.length - 1) {
              const nextY = yOf(d.b!.p + (d.a.p - d.b!.p) * FIB[k + 1]);
              ctx.globalAlpha = k % 2 === 0 ? 0.05 : 0.025;
              ctx.fillRect(x1, Math.min(y, nextY), x2 - x1, Math.abs(nextY - y));
            }
          });
        }
        if (sel) {
          ctx.globalAlpha = 1;
          for (const P of [A, B]) {
            ctx.fillStyle = "#050505";
            ctx.beginPath();
            ctx.arc(P.x, P.y, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, W, plotH);
    ctx.clip();
    for (const d of props.current.drawings) paint(d, false);
    if (draft.current) paint(draft.current, true);
    ctx.restore();

    // indicator panes (RSI / volume) under the main chart
    panesList.forEach((pn, k) => {
      const y0 = top + plotH + k * PANE_H + 6, h = PANE_H - 10;
      ctx.strokeStyle = "rgba(255,255,255,0.09)";
      ctx.beginPath();
      ctx.moveTo(0, y0 - 3.5);
      ctx.lineTo(W, y0 - 3.5);
      ctx.stroke();
      ctx.textAlign = "left";
      if (pn.type === "rsi") {
        const yr = (v: number) => y0 + ((100 - v) / 100) * h;
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = "rgba(255,255,255,0.14)";
        for (const lv of [30, 70]) {
          ctx.beginPath();
          ctx.moveTo(0, Math.round(yr(lv)) + 0.5);
          ctx.lineTo(plotW, Math.round(yr(lv)) + 0.5);
          ctx.stroke();
          ctx.fillStyle = MUTED;
          ctx.fillText(String(lv), plotW + 8, yr(lv));
        }
        ctx.setLineDash([]);
        ctx.strokeStyle = pn.color;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        let pen = false;
        for (let i = Math.max(0, i0 - 1); i <= Math.min(i1 + 1, pn.values.length - 1); i++) {
          const val = pn.values[i];
          if (val == null) { pen = false; continue; }
          if (!pen) ctx.moveTo(xOf(i), yr(val));
          else ctx.lineTo(xOf(i), yr(val));
          pen = true;
        }
        ctx.stroke();
        ctx.lineWidth = 1;
        const lv = pn.values[Math.min(i1, pn.values.length - 1)];
        ctx.fillStyle = pn.color;
        ctx.fillText(`${pn.label}${lv != null ? "  " + lv.toFixed(1) : ""}`, 8, y0 + 7);
      } else {
        let vmax = 0;
        for (let i = i0; i <= i1; i++) vmax = Math.max(vmax, pn.values[i] || 0);
        vmax = vmax || 1;
        const bw = Math.max(1, Math.min(step * 0.72, 22));
        ctx.globalAlpha = 0.55;
        for (let i = i0; i <= i1; i++) {
          const bh = ((pn.values[i] || 0) / vmax) * h;
          ctx.fillStyle = pn.up[i] ? UP : DOWN;
          ctx.fillRect(Math.round(xOf(i) - bw / 2), Math.round(y0 + h - bh), Math.max(1, Math.round(bw)), Math.max(0, Math.round(bh)));
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = "rgba(8,8,10,0.85)";
        ctx.fillRect(4, y0 - 1, ctx.measureText(pn.label).width + 10, 16);
        ctx.fillStyle = MUTED;
        ctx.fillText(pn.label, 8, y0 + 7);
        ctx.fillText(vmax >= 1000 ? `${(vmax / 1000).toFixed(1)}k` : vmax.toFixed(0), plotW + 8, y0 + 7);
      }
    });

    // order / position levels
    boxes.current = [];
    for (const l of ls) {
      if (l.price < min || l.price > max) continue;
      const col = l.tone === "up" ? UP : l.tone === "down" ? DOWN : l.tone === "plain" ? "#f2f2ee" : "rgba(255,255,255,0.55)";
      const y = Math.round(yOf(l.price)) + 0.5;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.setLineDash(l.dashed ? [6, 4] : []);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
      // chip on the left
      ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      const tw = ctx.measureText(l.label).width + 14;
      ctx.fillStyle = "rgba(8,8,10,0.92)";
      ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.roundRect(8, y - 10, tw, 20, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.textAlign = "left";
      ctx.fillText(l.label, 15, y);
      // price on axis
      ctx.fillStyle = col;
      ctx.fillRect(plotW, y - 9, AXIS_W, 18);
      ctx.fillStyle = "#050505";
      ctx.fillText(l.price.toFixed(dec), plotW + 8, y);
      ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
      if (l.box) {
        const bx = l.box;
        ctx.font = "700 12px ui-monospace, SFMono-Regular, Menlo, monospace";
        const h = 24, gripW = bx.grip ? 14 : 0;
        const tW = Math.ceil(ctx.measureText(bx.text).width) + 16 + gripW;
        const sW = Math.ceil(ctx.measureText(String(bx.size)).width) + 18;
        const xW = 26;
        const total = tW + sW + xW;
        const x0 = Math.round(Math.max(110, Math.min(plotW * 0.5 - total / 2, plotW - total - 12)));
        const y0 = Math.round(y - h / 2);
        const fill = bx.fill === "up" ? UP : bx.fill === "down" ? DOWN : "rgba(235,235,230,0.9)";
        ctx.fillStyle = fill;
        ctx.fillRect(x0, y0, tW, h);
        ctx.fillStyle = "#f4f4f0";
        ctx.fillRect(x0 + tW, y0, sW + xW, h);
        ctx.fillStyle = fill;
        ctx.fillRect(x0 + tW, y0, sW, h);
        ctx.strokeStyle = "#050505";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x0 + 0.5, y0 + 0.5, total - 1, h - 1);
        ctx.beginPath();
        ctx.moveTo(x0 + tW + 0.5, y0);
        ctx.lineTo(x0 + tW + 0.5, y0 + h);
        ctx.moveTo(x0 + tW + sW + 0.5, y0);
        ctx.lineTo(x0 + tW + sW + 0.5, y0 + h);
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.fillStyle = "#050505";
        ctx.textAlign = "left";
        if (bx.grip) {
          for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 2; gx++) ctx.fillRect(x0 + 5 + gx * 4, y0 + 6 + gy * 5, 2, 2);
        }
        ctx.fillText(bx.text, x0 + 8 + gripW, y);
        ctx.textAlign = "center";
        ctx.fillText(String(bx.size), x0 + tW + sW / 2, y);
        const cx = x0 + tW + sW + xW / 2;
        ctx.strokeStyle = "#050505";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 5, y - 5); ctx.lineTo(cx + 5, y + 5);
        ctx.moveTo(cx + 5, y - 5); ctx.lineTo(cx - 5, y + 5);
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.textAlign = "left";
        ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
        boxes.current.push({ id: l.id, x: x0, y: y0, w: total, h, cx: x0 + tW + sW, grip: !!bx.grip });
      }
    }

    // crosshair mirrored from another synced chart
    if (props.current.syncCross && crossBus.t != null && crossBus.src !== token) {
      const x = Math.round((idxOfT(cs, crossBus.t) - first) * step + step / 2) + 0.5;
      if (x >= 0 && x <= plotW) {
        ctx.strokeStyle = sty.crosshair || "rgba(255,255,255,0.28)";
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, top + plotH + panesH);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // crosshair
    const m = mouse.current;
    if (m && m.x >= 0 && m.x <= plotW && m.y >= top && m.y <= top + plotH && !drag.current?.moved) {
      ctx.strokeStyle = sty.crosshair || "rgba(255,255,255,0.28)";
      ctx.setLineDash(sty.crossStyle === "solid" ? [] : sty.crossStyle === "dotted" ? [1, 3] : [3, 4]);
      ctx.beginPath();
      ctx.moveTo(m.x + 0.5, top);
      ctx.lineTo(m.x + 0.5, top + plotH + panesH);
      ctx.moveTo(0, m.y + 0.5);
      ctx.lineTo(plotW, m.y + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillRect(plotW, m.y - 9, AXIS_W, 18);
      ctx.fillStyle = "#050505";
      ctx.textAlign = "left";
      ctx.fillText(pOf(m.y).toFixed(dec), plotW + 8, m.y);
      const idx = Math.round((m.x - step / 2) / step + first);
      if (idx >= 0 && idx < n) {
        const d = new Date(cs[idx].t);
        const tl = `${d.toLocaleString(undefined, { month: "short" })} ${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
        ctx.textAlign = "center";
        const w = ctx.measureText(tl).width + 14;
        const x = Math.min(Math.max(m.x, w / 2), plotW - w / 2);
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        ctx.fillRect(x - w / 2, top + plotH + panesH + 3, w, 18);
        ctx.fillStyle = "#050505";
        ctx.fillText(tl, x, top + plotH + panesH + 13);
      }
    }
  };
  // a drawing error must never leave a silently empty chart: show it on screen instead
  const draw = useCallback(() => {
    try {
      drawMain();
      setDiag((d) => (d === null ? d : null));
    } catch (e) {
      const m = e instanceof Error ? `${e.message}\n${(e.stack ?? "").split("\n").slice(1, 3).join("\n")}` : String(e);
      console.error("chart draw failed", e);
      setDiag(m.slice(0, 500));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const schedule = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(draw);
  }, [draw]);

  useEffect(schedule, [candles, lines, decimals, drawings, overlays, panes, tool, chartStyle, schedule]);

  useEffect(() => {
    const box = wrap.current;
    if (!box) return;
    const ro = new ResizeObserver(schedule);
    ro.observe(box);
    return () => {
      ro.disconnect();
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [schedule]);

  useEffect(() => {
    const f = () => schedule();
    crossBus.subs.add(f);
    return () => {
      crossBus.subs.delete(f);
      if (crossBus.src === token) {
        crossBus.src = null;
        crossBus.t = null;
        notifyCross();
      }
    };
  }, [schedule, token]);

  useImperativeHandle(ref, () => ({
    resetView: () => {
      view.current = { visible: 90, offset: 0 };
      schedule();
    },
    deleteSelected: () => {
      const id = selected.current;
      if (!id) return;
      selected.current = null;
      props.current.onDrawings?.(props.current.drawings.filter((d) => d.id !== id));
      schedule();
    },
    hasSelection: () => !!selected.current,
    selectById: (id) => {
      selected.current = id;
      props.current.onSelect?.(id);
      schedule();
    },
    snapshot: () => {
      const c = cv.current;
      if (!c) return null;
      const out = document.createElement("canvas");
      out.width = c.width;
      out.height = c.height;
      const x = out.getContext("2d")!;
      x.fillStyle = props.current.chartStyle.bg || "#08080a";
      x.fillRect(0, 0, out.width, out.height);
      x.drawImage(c, 0, 0);
      return out.toDataURL("image/png");
    },
  }), [schedule]);

  const local = (e: React.PointerEvent | React.MouseEvent) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const hitLine = (y: number, x: number) => {
    const g = geo.current;
    if (x > g.plotW) return null;
    const yOf = (p: number) => g.top + ((g.max - p) / (g.max - g.min)) * g.plotH;
    let best: { id: string; d: number } | null = null;
    for (const l of props.current.lines) {
      if (!l.draggable) continue;
      const d = Math.abs(yOf(l.price) - y);
      if (d <= 7 && (!best || d < best.d)) best = { id: l.id, d };
    }
    return best?.id ?? null;
  };
  const hitBox = (x: number, y: number) => boxes.current.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) ?? null;
  const priceAt = (y: number) => {
    const g = geo.current;
    return g.max - ((y - g.top) / g.plotH) * (g.max - g.min);
  };

  const toPx = (pt: DPoint) => {
    const g = geo.current, cs = props.current.candles;
    return { x: (idxOfT(cs, pt.t) - g.first) * g.step + g.step / 2, y: g.top + ((g.max - pt.p) / (g.max - g.min)) * g.plotH };
  };
  const fromPx = (x: number, y: number): DPoint => {
    const g = geo.current, cs = props.current.candles;
    return { t: Math.round(tOfIdx(cs, (x - g.step / 2) / g.step + g.first)), p: priceAt(y) };
  };
  const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number, ray = false) => {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = ray ? Math.max(0, t) : Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };
  /** Which drawing (and which handle) is under the pointer. */
  const hitDrawing = (x: number, y: number): { id: string; mode: "move" | "a" | "b" } | null => {
    const g = geo.current;
    if (x > g.plotW || y < g.top || y > g.top + g.plotH) return null;
    const ds = props.current.drawings;
    for (let k = ds.length - 1; k >= 0; k--) {
      const d = ds[k];
      const A = toPx(d.a);
      if (d.kind === "hline") {
        if (Math.abs(A.y - y) <= 6) return { id: d.id, mode: "move" };
        continue;
      }
      if (d.kind === "text") {
        const w = (d.text || "Text").length * 7.5 + 16;
        if (x >= A.x - 4 && x <= A.x + w && Math.abs(y - A.y) <= 12) return { id: d.id, mode: "move" };
        continue;
      }
      if (!d.b) continue;
      const B = toPx(d.b);
      if (Math.hypot(x - A.x, y - A.y) <= 8) return { id: d.id, mode: "a" };
      if (Math.hypot(x - B.x, y - B.y) <= 8) return { id: d.id, mode: "b" };
      let hit = false;
      if (d.kind === "trend" || d.kind === "measure") hit = segDist(x, y, A.x, A.y, B.x, B.y) <= 6;
      else if (d.kind === "ray") hit = segDist(x, y, A.x, A.y, B.x, B.y, true) <= 6;
      else if (d.kind === "rect") {
        const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x), y1 = Math.min(A.y, B.y), y2 = Math.max(A.y, B.y);
        hit = x >= x1 - 4 && x <= x2 + 4 && y >= y1 - 4 && y <= y2 + 4;
      } else if (d.kind === "fib") {
        const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x, x1 + 30);
        if (x >= x1 - 4 && x <= x2 + 4) hit = FIB.some((lv) => Math.abs(toPx({ t: d.a.t, p: d.b!.p + (d.a.p - d.b!.p) * lv }).y - y) <= 5);
      }
      if (hit) return { id: d.id, mode: "move" };
    }
    return null;
  };
  const select = (id: string | null) => {
    selected.current = id;
    props.current.onSelect?.(id);
    schedule();
  };
  const commit = (next: Drawing[]) => props.current.onDrawings?.(next);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selected.current) {
        e.preventDefault();
        const id = selected.current;
        selected.current = null;
        commit(props.current.drawings.filter((d) => d.id !== id));
        schedule();
      } else if (e.key === "Escape") {
        draft.current = null;
        selected.current = null;
        props.current.onToolDone?.();
        schedule();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [schedule]);

  const newId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  const onPointerDown = (e: React.PointerEvent) => {
    const p = local(e);
    cv.current!.setPointerCapture(e.pointerId);
    const g = geo.current;
    const inPlot = p.x <= g.plotW && p.y >= g.top && p.y <= g.top + g.plotH;
    const tl = props.current.tool;
    // drawing a new object
    if (tl && inPlot) {
      const pt = fromPx(p.x, p.y);
      if (tl === "hline") {
        const d: Drawing = { id: newId(), kind: "hline", a: pt };
        commit([...props.current.drawings, d]);
        select(d.id);
        props.current.onToolDone?.();
        return;
      }
      if (tl === "text") {
        const txt = window.prompt("Text", "");
        if (txt && txt.trim()) {
          const d: Drawing = { id: newId(), kind: "text", a: pt, text: txt.trim().slice(0, 80) };
          commit([...props.current.drawings, d]);
          select(d.id);
        }
        props.current.onToolDone?.();
        return;
      }
      draft.current = { kind: tl, a: pt, b: pt };
      drag.current = { kind: "draw", startX: p.x, startOffset: 0, moved: false };
      return;
    }
    const bh = hitBox(p.x, p.y);
    if (bh) {
      if (p.x >= bh.cx) {
        props.current.onLineClose?.(bh.id);
        return;
      }
      drag.current = { kind: bh.id === "entry" ? "boxdrag" : "line", id: bh.id, startX: p.x, startOffset: 0, moved: false };
      return;
    }
    const lineId = hitLine(p.y, p.x);
    if (lineId) {
      drag.current = { kind: "line", id: lineId, startX: p.x, startOffset: view.current.offset, moved: false };
      return;
    }
    const hit = hitDrawing(p.x, p.y);
    if (hit) {
      const orig = props.current.drawings.find((d) => d.id === hit.id)!;
      select(hit.id);
      dDrag.current = { id: hit.id, mode: hit.mode, from: fromPx(p.x, p.y), orig };
      drag.current = { kind: "dmove", startX: p.x, startOffset: 0, moved: false };
      return;
    }
    if (selected.current) select(null);
    drag.current = { kind: "pan", startX: p.x, startOffset: view.current.offset, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = local(e);
    mouse.current = p;
    if (props.current.syncCross && p.x <= geo.current.plotW && props.current.candles.length) {
      crossBus.src = token;
      crossBus.t = fromPx(p.x, p.y).t;
      notifyCross();
    }
    const d = drag.current;
    if (d) {
      if (Math.abs(p.x - d.startX) > 2 || d.kind === "line" || d.kind === "dmove" || d.kind === "draw") d.moved = true;
      if (d.kind === "pan") {
        view.current.offset = Math.round(d.startOffset + (p.x - d.startX) / geo.current.step);
      } else if (d.kind === "line" && d.id) {
        props.current.onLineDrag?.(d.id, priceAt(p.y));
      } else if (d.kind === "boxdrag") {
        const en = props.current.lines.find((l) => l.id === "entry");
        const side = en?.box?.dragSide;
        if (en && side && Math.abs(p.y - (geo.current.top + ((geo.current.max - en.price) / (geo.current.max - geo.current.min)) * geo.current.plotH)) > 4) {
          const pr = priceAt(p.y);
          const loss = side === "long" ? pr < en.price : pr > en.price;
          d.id = loss ? "sl" : "tp";
          props.current.onLineDrag?.(d.id, pr);
        }
      } else if (d.kind === "draw" && draft.current) {
        draft.current.b = fromPx(Math.min(p.x, geo.current.plotW), Math.max(geo.current.top, Math.min(p.y, geo.current.top + geo.current.plotH)));
      } else if (d.kind === "dmove" && dDrag.current) {
        const dd = dDrag.current;
        const now = fromPx(p.x, p.y);
        const dt = now.t - dd.from.t, dp = now.p - dd.from.p;
        const o = dd.orig;
        const next: Drawing =
          dd.mode === "a" ? { ...o, a: now } : dd.mode === "b" ? { ...o, b: now } : { ...o, a: { t: o.a.t + dt, p: o.a.p + dp }, b: o.b ? { t: o.b.t + dt, p: o.b.p + dp } : undefined };
        commit(props.current.drawings.map((x) => (x.id === o.id ? next : x)));
      }
    } else if (cv.current) {
      cv.current.style.cursor = props.current.tool ? "crosshair" : hitBox(p.x, p.y) ? (p.x >= hitBox(p.x, p.y)!.cx ? "pointer" : "grab") : hitLine(p.y, p.x) ? "ns-resize" : hitDrawing(p.x, p.y) ? "move" : "crosshair";
    }
    schedule();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    try {
      cv.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* not captured */
    }
    if (d?.kind === "line" && d.id) props.current.onLineDrop?.(d.id, priceAt(local(e).y));
    if (d?.kind === "boxdrag" && d.id && d.id !== "entry") props.current.onLineDrop?.(d.id, priceAt(local(e).y));
    if (d?.kind === "draw" && draft.current) {
      const dr = draft.current;
      draft.current = null;
      const A = toPx(dr.a), B = toPx(dr.b);
      if (Math.hypot(A.x - B.x, A.y - B.y) > 6) {
        const nd: Drawing = { id: newId(), kind: dr.kind, a: dr.a, b: dr.b };
        commit([...props.current.drawings, nd]);
        select(nd.id);
      }
      props.current.onToolDone?.();
    }
    if (d?.kind === "dmove") dDrag.current = null;
    schedule();
  };
  // Wheel needs a non-passive native listener so the page doesn't scroll while zooming.
  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      const f = e.deltaY > 0 ? 1.12 : 1 / 1.12;
      view.current.visible = Math.max(15, Math.min(600, Math.round(view.current.visible * f)));
      schedule();
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, [schedule]);

  return (
    <div ref={wrap} className={className} style={{ position: "relative", touchAction: "none", userSelect: "none", ...(fill ? { width: "100%", height: "100%" } : null) }}>
      <canvas
        ref={cv}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", cursor: "crosshair" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => {
          mouse.current = null;
          if (crossBus.src === token) {
            crossBus.src = null;
            crossBus.t = null;
            notifyCross();
          }
          schedule();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          drag.current = null;
          props.current.onContext?.(e.clientX, e.clientY, priceAt(local(e).y));
        }}
        onDoubleClick={() => {
          view.current = { visible: 90, offset: 0 };
          schedule();
        }}
      />
      {diag && (
        <div role="alert" style={{ position: "absolute", left: 12, bottom: 12, right: 12, zIndex: 5, padding: "8px 10px", borderRadius: 8, background: "rgba(40,8,8,.92)", border: "1px solid rgba(255,120,120,.5)", color: "#ffb4b4", fontSize: 11.5, whiteSpace: "pre-wrap", fontFamily: "ui-monospace, monospace" }}>
          Chart error: {diag}
        </div>
      )}
    </div>
  );
});
