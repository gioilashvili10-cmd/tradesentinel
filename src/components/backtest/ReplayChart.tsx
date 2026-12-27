import { setChartTz, timeAxis, wallDate } from "@/lib/backtest/axis";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from "react";
import { candleDate, type Bar } from "@/lib/backtest/core";
import type { Figures } from "@/lib/backtest/scripts/types";
import type { Pane } from "@/lib/backtest/indicators";
import { withDrawDefaults } from "@/lib/backtest/drawDefaults";
import { TOOL_META, defaultStop, dragDrawing, handleCursor, hitDrawing as hitDrawingGeo, idxOfT, paintDrawing, tOfIdx, type DPoint, type DrawKind, type Drawing, type Geo, type Handle } from "@/lib/backtest/drawings";

export interface ChartLine {
  id: string;
  price: number;
  tone: "up" | "down" | "muted" | "plain";
  label: string;
  draggable?: boolean;
  dashed?: boolean;
  /** Name the line with plain words instead of a framed chip. */
  bare?: boolean;
  /** TopStep-style tag on the line: [grip] text | size | ✕ */
  box?: { text: string; size: number; fill: "up" | "down" | "muted"; grip?: boolean; dragSide?: "long" | "short"; reverse?: boolean };
}

/** A fill drawn on the chart (TradingView "execution marks"). */
export interface ExecMark { t: number; price: number; side: "buy" | "sell"; label: string; size?: number }

export type { DrawKind, DPoint, Drawing } from "@/lib/backtest/drawings";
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
  execMarks: boolean;
  execLabels: boolean;
  execShape: "topstep" | "tradingview" | "triangle" | "arrow" | "circle" | "diamond" | "flag";
  execSize: number;
  execBuy: string;
  execSell: string;
  execOutline: boolean;
  /** What the label says. */
  execText: "topstep" | "full" | "side" | "price";
  /** Colour of the execution label text (empty = automatic). */
  execLabel: string;
  /** Time zone of the time axis: "local", "UTC" or an IANA name. */
  tz?: string;
  bodyOn: boolean;
  wickOn: boolean;
  /** Colour candles by close vs the PREVIOUS close (TradingView option) instead of close vs open. */
  prevClose: boolean;
  vGridOn: boolean;
  /** Scale text colour ("" = default) and size in px. */
  textColor: string;
  textSize: number;
  watermark: "none" | "symbol" | "replay";
  /** P&L text on position / SL / TP tags. */
  pnlUnit: "money" | "points" | "percent";
  reverseBtn: boolean;
  /** Order/position price lines span the whole chart (off = only the right part). */
  extendLines: boolean;
  align: "left" | "center" | "right";
}
export const DEFAULT_CHART_STYLE: ChartStyle = {
  bg: "", grid: "", gridOn: true, crosshair: "", crossStyle: "dashed",
  upBody: "", downBody: "", upWick: "", downWick: "", upBorder: "", downBorder: "", borders: false, priceLine: true, execMarks: false, execLabels: true, execShape: "topstep", execSize: 8, execBuy: "", execSell: "", execOutline: true, execText: "topstep", execLabel: "",
  bodyOn: true, wickOn: true, prevClose: false, vGridOn: false, textColor: "", textSize: 12, watermark: "none",
  pnlUnit: "money", reverseBtn: true, extendLines: true, align: "center",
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
/** Shared crosshair time between synced charts (no React state: charts redraw themselves). */
const crossBus = { t: null as number | null, src: null as object | null, subs: new Set<() => void>() };
const notifyCross = () => crossBus.subs.forEach((f) => f());

interface Props {
  candles: Bar[];
  /** Active drawing tool (null = cursor). */
  tool?: DrawKind | null;
  drawings?: Drawing[];
  onDrawings?: (next: Drawing[]) => void;
  onToolDone?: () => void;
  onSelect?: (id: string | null) => void;
  /** The view reached the oldest candle that is loaded (more history may be fetched). */
  onReachStart?: () => void;
  overlays?: Overlay[];
  panes?: Pane[];
  chartStyle?: ChartStyle;
  /** Text for the watermark (symbol + interval). */
  watermarkText?: string;
  /** candle size in minutes (daily and bigger candles are dated by trading day) */
  tfMin?: number;
  marks?: ExecMark[];
  /** Boxes / lines / labels / tables drawn by script indicators. */
  figures?: Figures;
  syncCross?: boolean;
  /** Size the chart box to its parent with inline styles (no CSS classes needed). */
  fill?: boolean;
  /** Snap new/dragged drawing points to the nearest candle open/high/low/close. */
  magnet?: boolean;
  /** Drawings can't be selected or moved. */
  locked?: boolean;
  /** Drawings aren't painted. */
  hidden?: boolean;
  /** Candle under the pointer (null when it leaves the chart). */
  onHoverBar?: (i: number | null) => void;
  onContext?: (clientX: number, clientY: number, price: number, drawingId?: string) => void;
  decimals: number;
  lines: ChartLine[];
  /** Live price while a line is being dragged. */
  onLineDrag?: (id: string, price: number) => void;
  /** Final price when the drag ends. */
  onLineDrop?: (id: string, price: number) => void;
  /** The ✕ on a tag was clicked. */
  onLineClose?: (id: string) => void;
  className?: string;
  /** The stretch of time the chart opens on and returns to (default: the latest candles). */
  home?: { from: number; to: number } | null;
  /** The chart sits inside a scrolling page: a swipe or a plain wheel moves the page, a pinch still zooms. */
  pageScroll?: boolean;
}
export interface ChartHandle {
  /** Zoom around the right edge: below 1 zooms in, above 1 zooms out. */
  zoomBy: (factor: number) => void;
  resetView: () => void;
  /** Zoom out so every loaded candle is on screen. */
  fitAll: () => void;
  deleteSelected: () => void;
  hasSelection: () => boolean;
  selectById: (id: string | null) => void;
  snapshot: () => string | null;
}

/** Most candles that can be on screen at once (years of daily candles are thousands). */
const MAX_VISIBLE = 200000;
const AXIS_W = 74;
const AXIS_H = 26;
const PAD_T = 12;
const PANE_H = 76;

function cssVar(el: Element, name: string, fallback: string) {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v || fallback;
}
/** "#rgb" / "#rrggbb" / "#rrggbbaa" / "rgb(a)(…)" → [r, g, b, a] (null when it can't be read). */
function rgbOf(c: string): [number, number, number, number] | null {
  const t = (c || "").trim();
  let m = /^#([0-9a-f]{3,8})$/i.exec(t);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((x) => x + x).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  m = /^rgba?\(([^)]+)\)$/i.exec(t);
  if (m) {
    const a = m[1].split(/[,\s/]+/).filter(Boolean).map(parseFloat);
    if (a.length >= 3 && a.every((x) => Number.isFinite(x))) return [a[0], a[1], a[2], a[3] ?? 1];
  }
  return null;
}
const pad2 = (n: number) => String(n).padStart(2, "0");

function niceStep(range: number, target: number) {
  const raw = range / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}

/** Drawings are anchored to the MIDDLE of a candle (open + half the timeframe), so switching timeframes keeps them on the same spot. */
const halfTf = (tfMin: number | undefined) => (tfMin && tfMin > 0 ? tfMin * 30_000 : 0);

export const ReplayChart = forwardRef<ChartHandle, Props>(function ReplayChart({ candles, decimals, lines, onLineDrag, onLineDrop, onLineClose, className, tool = null, drawings = [], onDrawings, onToolDone, onSelect, onReachStart, overlays = [], panes = [], chartStyle = DEFAULT_CHART_STYLE, watermarkText = "", tfMin = 0, marks = [], figures, onContext, onHoverBar, syncCross = false, fill = false, magnet = false, locked = false, hidden = false, home = null, pageScroll = false }, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const view = useRef<{ visible: number; offset: number; tz?: number }>({ visible: 90, offset: 0 });
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{ kind: "pan" | "line" | "draw" | "dmove" | "boxdrag" | "pscale" | "tscale"; id?: string; startX: number; startOffset: number; moved: boolean; startY?: number; sMin?: number; sMax?: number; sVis?: number } | null>(null);
  /** Manual price range (set by dragging the price axis / the chart vertically). null = auto-fit. */
  const vr = useRef<{ min: number; max: number } | null>(null);
  const boxes = useRef<{ id: string; x: number; y: number; w: number; h: number; cx: number; grip: boolean; rx: number }[]>([]);
  const geo = useRef({ top: PAD_T, plotH: 1, min: 0, max: 1, step: 1, first: 0, plotW: 1, panesH: 0 });
  /** stage 0 = dragging; 1 = waiting for the 2nd click; 2 = waiting for the 3rd click. */
  const draft = useRef<{ kind: DrawKind; a: DPoint; b: DPoint; c?: DPoint; pts?: DPoint[]; m?: DPoint[]; stage: 0 | 1 | 2 | 3 } | null>(null);
  const selected = useRef<string | null>(null);
  const hoverBar = useRef<number | null>(null);
  const hoverRef = useRef<{ id: string; mode: "move" | Handle } | null>(null);
  const dDrag = useRef<{ id: string; mode: "move" | Handle; from: DPoint; orig: Drawing } | null>(null);
  const props = useRef({ candles, decimals, lines, onLineDrag, onLineDrop, onLineClose, tool, drawings, onDrawings, onToolDone, onSelect, onReachStart, overlays, panes, chartStyle, watermarkText, tfMin, marks, figures, onContext, onHoverBar, syncCross, magnet, locked, hidden, home, pageScroll });
  props.current = { candles, decimals, lines, onLineDrag, onLineDrop, onLineClose, tool, drawings, onDrawings, onToolDone, onSelect, onReachStart, overlays, panes, chartStyle, watermarkText, tfMin, marks, figures, onContext, onHoverBar, syncCross, magnet, locked, hidden, home, pageScroll };
  const raf = useRef(0);
  const token = useRef({}).current;

  const [diag, setDiag] = useState<string | null>(null);
  const drawMain = () => {
    raf.current = 0;
    // wheel zoom glides to its target instead of jumping
    const vz = view.current;
    if (vz.tz != null) {
      const dz = vz.tz - vz.visible;
      if (Math.abs(dz) < Math.max(0.01, vz.visible * 0.004)) { vz.visible = vz.tz; vz.tz = undefined; }
      else { vz.visible += dz * 0.3; raf.current = requestAnimationFrame(draw); }
    }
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
    const cs_ = props.current.chartStyle;
    // light canvas backgrounds need dark ink for scales, text, crosshair labels and the frame
    const lum = (() => {
      const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})(?:[0-9a-f]{2})?$/i.exec((cs_.bg || "").trim());
      return m ? (0.2126 * parseInt(m[1], 16) + 0.7152 * parseInt(m[2], 16) + 0.0722 * parseInt(m[3], 16)) / 255 : 0;
    })();
    const LIGHT = lum > 0.55;
    const ink = (a: number) => `rgba(${LIGHT ? "30,30,36" : "255,255,255"},${a})`;
    const INKS = LIGHT ? "#1b1b20" : "#f2f2ee";
    const INV = LIGHT ? "#ffffff" : "#050505";
    const TEXT = cs_.textColor || (LIGHT ? "#26262c" : getComputedStyle(box).color || "#ddd");
    const GRID = cs_.grid || ink(0.055);
    if (cs_.bg) {
      ctx.fillStyle = cs_.bg;
      ctx.fillRect(0, 0, W, H);
    }
    const MUTED = cs_.textColor || ink(0.5);
    const FS = Math.max(9, Math.min(16, cs_.textSize || 11));
    const MONO = `${FS}px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif`;

    const wm = cs_.watermark === "symbol" ? props.current.watermarkText : cs_.watermark === "replay" ? "Replay mode" : "";
    if (wm) {
      ctx.save();
      ctx.font = "700 54px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = ink(0.06);
      ctx.fillText(wm, (W - AXIS_W) / 2, (H - AXIS_H) / 2);
      ctx.restore();
    }

    const panesList = props.current.panes.slice(0, 4);
    // every enabled pane gets drawn; with several, each one gets shorter so the price chart keeps most of the height
    const paneH = Math.max(44, Math.min(PANE_H, Math.floor(((H - AXIS_H - PAD_T) * 0.45) / Math.max(1, panesList.length))));
    const panesH = panesList.length * paneH;
    const plotW = W - AXIS_W, plotH = H - AXIS_H - PAD_T - panesH, top = PAD_T;
    const n = cs.length;
    if (n === 0 || plotW < 50 || plotH < 50) return;

    const v = view.current;
    v.visible = Math.max(4, Math.min(v.visible, Math.max(12, n + 40)));
    // negative offset = empty room to the right of the last candle (drag the chart to the left, like TradingView)
    v.offset = Math.max(-v.visible * 0.8, Math.min(v.offset, Math.max(0, n - Math.min(8, v.visible))));
    const rightPad = Math.max(2, v.visible * 0.05);
    const step = plotW / (v.visible + rightPad);
    const last = n - 1 - v.offset;
    const first = last - v.visible + 1;
    const i0 = Math.max(0, Math.floor(first)), i1 = Math.min(Math.ceil(last), n - 1);
    if (first < Math.max(3, v.visible * 0.25)) props.current.onReachStart?.();

    let min = Infinity, max = -Infinity;
    for (let i = i0; i <= i1; i++) {
      if (cs[i].l < min) min = cs[i].l;
      if (cs[i].h > max) max = cs[i].h;
    }
    const dMin = min, dMax = max;
    // keep the position's own levels on screen, unless they'd flatten the candles (> 2x the candle range)
    const span0 = max - min || 1;
    for (const l of ls) {
      if (l.tone === "muted") continue;
      if (l.price > min - span0 * 0.5 && l.price < max + span0 * 0.5) {
        if (l.price < min) min = l.price;
        if (l.price > max) max = l.price;
      }
    }
    const span = max - min || 1;
    min -= span * 0.08;
    max += span * 0.08;
    const rsv = props.current.figures?.reserve;
    if (rsv && !vr.current && (rsv.top || rsv.bottom)) {
      const usable = plotH - rsv.top - rsv.bottom;
      if (usable > 60) {
        const sc = (max - min) / usable;
        min -= sc * rsv.bottom;
        max += sc * rsv.top;
      }
    }
    if (vr.current) {
      // a manual range that no longer overlaps the candles (other symbol / timeframe) would show an empty chart → back to auto
      if (vr.current.max < min || vr.current.min > max || !(vr.current.max > vr.current.min)) vr.current = null;
      else { min = vr.current.min; max = vr.current.max; }
    }
    const yOf = (p: number) => top + ((max - p) / (max - min)) * plotH;
    const pOf = (y: number) => max - ((y - top) / plotH) * (max - min);
    const xOf = (i: number) => (i - first) * step + step / 2;
    geo.current = { top, plotH, min, max, step, first, plotW, panesH };
    const rowY = (r: { place: string; index: number; h: number }) => {
      const st = r.h + 2;
      if (r.place === "top") return top + 4 + r.index * st;
      if (r.place === "bottom") return top + plotH - 4 - (r.index + 1) * st;
      if (r.place === "above") return yOf(dMax) - 8 - (r.index + 1) * st;
      return yOf(dMin) + 8 + r.index * st;
    };

    ctx.font = MONO;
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

    // time axis: days + HH:MM when zoomed in, calendar ticks (months, years…) when zoomed out or on daily+ candles
    ctx.textAlign = "center";
    ctx.font = `700 ${FS}px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif`;
    setChartTz(props.current.chartStyle.tz);
    const ax = timeAxis({ cs, i0, i1, step, daily: props.current.tfMin >= 1440, measure: (t) => ctx.measureText(t).width });
    ctx.font = MONO;
    const dayLabels = ax.dayMarks.map((m) => ({ x: xOf(m.i), text: m.text }));
    const timeLabels = ax.timeMarks.map((m) => ({ x: xOf(m.i), text: m.text }));
    if (sty.vGridOn && sty.gridOn !== undefined) {
      ctx.strokeStyle = GRID;
      ctx.beginPath();
      for (const i of ax.grid) {
        const gx = Math.round(xOf(i)) + 0.5;
        ctx.moveTo(gx, top);
        ctx.lineTo(gx, top + plotH);
      }
      ctx.stroke();
    }
    if (sty.vGridOn && ax.seps.length) { // the day / session dividers are vertical lines too: they follow the same switch
      ctx.strokeStyle = ink(0.08);
      ctx.beginPath();
      for (const i of ax.seps) {
        const x = Math.round(xOf(i) - step / 2) + 0.5;
        ctx.moveTo(x, top);
        ctx.lineTo(x, top + plotH);
      }
      ctx.stroke();
    }
    const ly = top + plotH + panesH + AXIS_H / 2 + 2;
    ctx.fillStyle = TEXT;
    ctx.font = `700 ${FS}px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif`;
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
    ctx.font = MONO;
    ctx.fillStyle = MUTED;
    for (const l of timeLabels) {
      if (dayLabels.some((d) => Math.abs(d.x - l.x) < 62)) continue;
      ctx.fillText(l.text, clampX(l.x, l.text), ly);
    }

    // script indicators: boxes go behind the candles
    const fig = props.current.figures;
    const FX = (t: number) => (idxOfT(cs, t) - first) * step + step / 2;
    if (fig) {
      for (const bx of fig.boxes) {
        const x1 = FX(bx.t1), x2 = FX(bx.t2);
        if (x2 < 0 || x1 > plotW) continue;
        const y1 = bx.row ? rowY(bx.row) : yOf(bx.hi), y2 = bx.row ? y1 + bx.row.h : yOf(bx.lo);
        const xa = Math.max(0, x1), xb = Math.min(plotW, x2);
        if (y2 < top || y1 > top + plotH) continue;
        ctx.fillStyle = bx.fill;
        ctx.fillRect(xa, y1, Math.max(1, xb - xa), Math.max(1, y2 - y1));
        ctx.strokeStyle = bx.border;
        ctx.lineWidth = bx.borderWidth ?? 1;
        ctx.strokeRect(xa + 0.5, y1 + 0.5, Math.max(1, xb - xa) - 1, Math.max(1, y2 - y1) - 1);
        ctx.lineWidth = 1;
        if (bx.text && (xb - xa > 12 || !bx.row)) {
          const tpx = bx.row ? Math.max(8, Math.min(FS, bx.row.h - 5)) : FS;
          ctx.font = `600 ${tpx}px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif`;
          ctx.fillStyle = bx.textColor || "#ddd";
          ctx.textAlign = "center";
          if (bx.row) {
            // keep the letter visible while the box is partly off screen
            const cxm = (xa + xb) / 2;
            ctx.fillText(ctx.measureText(bx.text).width + 6 > xb - xa ? bx.text.split(" ")[0] : bx.text, cxm, y1 + bx.row.h / 2 + 0.5);
          } else
          ctx.fillText(bx.text, (xa + xb) / 2, y1 + 11);
          ctx.font = MONO;
          ctx.textAlign = "left";
        }
      }
    }

    // axis frame (TradingView-style separators + ticks)
    {
      const axY = Math.round(top + plotH + panesH) + 0.5;
      // the axes sit on their own slightly lighter panel, split from the chart by a clear line
      ctx.fillStyle = ink(0.035);
      ctx.fillRect(plotW, 0, W - plotW, H);
      ctx.fillRect(0, axY, plotW, H - axY);
      ctx.strokeStyle = ink(0.38);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(plotW) + 0.5, 0);
      ctx.lineTo(Math.round(plotW) + 0.5, H);
      ctx.moveTo(0, axY);
      ctx.lineTo(W, axY);
      ctx.stroke();
      ctx.strokeStyle = ink(0.28);
      ctx.beginPath();
      for (let p = Math.ceil(min / ps) * ps; p <= max; p += ps) {
        const ty = Math.round(yOf(p)) + 0.5;
        ctx.moveTo(plotW, ty);
        ctx.lineTo(plotW + 4, ty);
      }
      for (const l of [...dayLabels, ...timeLabels]) {
        if (l.x < 0) continue;
        const tx = Math.round(l.x) + 0.5;
        ctx.moveTo(tx, axY);
        ctx.lineTo(tx, axY + 4);
      }
      ctx.stroke();
    }

    // candles (thousands on screen: merge candles that share a pixel column so the picture stays sharp and fast)
    const bodyW = Math.max(1, Math.min(step * 0.78, 180));
    const squeeze = step < 1.4;
    let colX = NaN, col: { o: number; h: number; l: number; c: number } | null = null, prevC = i0 > 0 ? cs[i0 - 1].c : NaN;
    const bgRgb = rgbOf(sty.bg || "#0a0a0c");
    const hollow = (col: string) => {
      const m = rgbOf(col);
      if (!m) return false;
      if (m[3] < 0.3) return true;
      return !!bgRgb && Math.abs(m[0] - bgRgb[0]) + Math.abs(m[1] - bgRgb[1]) + Math.abs(m[2] - bgRgb[2]) < 60;
    };
    const paintCandle = (c: { o: number; h: number; l: number; c: number }, x0: number, prev: number) => {
      const up = sty.prevClose && !Number.isNaN(prev) ? c.c >= prev : c.c >= c.o;
      const body = (up ? sty.upBody : sty.downBody) || (up ? UP : DOWN);
      const wick = (up ? sty.upWick : sty.downWick) || body;
      const border = (up ? sty.upBorder : sty.downBorder) || body;
      // everything is snapped to whole DEVICE pixels, so wicks and outlines stay crisp on any screen scaling
      const cx = Math.floor(x0 * dpr); // device column of the wick
      const x = (cx + 0.5) / dpr;
      const lw = 1 / dpr;
      const dy = (v: number) => Math.round(v * dpr) / dpr;
      if (sty.wickOn) {
        ctx.strokeStyle = wick;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(x, dy(yOf(c.h)));
        ctx.lineTo(x, dy(yOf(c.l)));
        ctx.stroke();
      }
      const yo = dy(yOf(c.o)), yc = dy(yOf(c.c));
      const y = Math.min(yo, yc), h = Math.max(lw, Math.abs(yo - yc));
      let nb = Math.max(1, Math.round(bodyW * dpr));
      if (nb % 2 === 0) nb += 1; // odd, so the wick sits exactly in the middle
      const bx = (cx - (nb - 1) / 2) / dpr, bw = nb / dpr;
      if (sty.bodyOn) {
        // too narrow for an outline: paint the body in the outline colour so hollow / light candles don't vanish
        // (only when the body itself is see-through / the canvas colour; a normal coloured body keeps its colour, so black outlines can't turn a squeezed chart black)
        ctx.fillStyle = nb <= 3 && (sty.borders || border !== body) && hollow(body) ? border : body;
        ctx.fillRect(bx, y, bw, h);
      }
      if ((sty.borders || !sty.bodyOn) && nb > 3) {
        ctx.strokeStyle = border;
        ctx.lineWidth = lw;
        ctx.strokeRect(bx + lw / 2, y + lw / 2, bw - lw, Math.max(lw, h - lw));
      }
    };
    for (let i = i0; i <= i1; i++) {
      const c = cs[i];
      if (!squeeze) {
        paintCandle(c, xOf(i), i > 0 ? cs[i - 1].c : NaN);
        continue;
      }
      const xr = Math.round(xOf(i));
      if (col && xr === colX) {
        if (c.h > col.h) col.h = c.h;
        if (c.l < col.l) col.l = c.l;
        col.c = c.c;
      } else {
        if (col) { paintCandle(col, colX, prevC); prevC = col.c; }
        col = { o: c.o, h: c.h, l: c.l, c: c.c };
        colX = xr;
      }
    }
    if (col) paintCandle(col, colX, prevC);

    // script indicators: lines, labels and tables on top of the candles
    if (fig) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, top, plotW, plotH + panesH);
      ctx.clip();
      for (const ln of fig.lines) {
        ctx.strokeStyle = ln.color;
        ctx.lineWidth = ln.width;
        ctx.setLineDash(ln.dash === "dotted" ? [1.5, 3] : ln.dash === "dashed" ? [6, 4] : []);
        ctx.beginPath();
        if (ln.vertical) {
          const x = Math.round(FX(ln.t1)) + 0.5;
          if (x < 0 || x > plotW) continue;
          ctx.moveTo(x, top);
          ctx.lineTo(x, top + plotH + panesH);
        } else {
          const x1 = FX(ln.t1), x2 = FX(ln.t2);
          if ((x1 < 0 && x2 < 0) || (x1 > plotW && x2 > plotW)) continue;
          if (ln.p1 === ln.p2) {
            const y = Math.round(yOf(ln.p1)) + 0.5;
            ctx.moveTo(x1, y);
            ctx.lineTo(x2 <= x1 ? x1 + 2 : x2, y);
          } else {
            ctx.moveTo(x1, yOf(ln.p1));
            ctx.lineTo(x2, yOf(ln.p2));
          }
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      for (const lb of fig.labels) {
        if (lb.row) {
          const ry = rowY(lb.row);
          const tpx = Math.max(8, Math.min(lb.size, lb.row.h - 4));
          ctx.font = `700 ${tpx}px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif`;
          const tw2 = ctx.measureText(lb.text).width;
          const lx = lb.sx ?? 6;
          ctx.fillStyle = "rgba(8,8,10,0.78)";
          ctx.fillRect(lx - 3, ry, tw2 + 8, lb.row.h);
          ctx.fillStyle = lb.color;
          ctx.textAlign = "left";
          ctx.fillText(lb.text, lx + 1, ry + lb.row.h / 2 + 0.5);
          continue;
        }
        const lines = lb.text.split("\n");
        const px = Math.max(8, lb.size);
        ctx.font = `600 ${px}px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif`;
        ctx.fillStyle = lb.color;
        const lh = px + 2;
        let x = FX(lb.t);
        if (x < -40 || x > plotW + 60) continue;
        let y: number;
        if (lb.anchor) y = lb.anchor === "top" ? top + 10 : top + plotH - 10;
        else {
          y = yOf(lb.p);
          if (y < top - 30 || y > top + plotH + 30) continue;
        }
        ctx.textAlign = lb.pos === "right" ? "left" : lb.pos === "left" ? "right" : "center";
        if (lb.pos === "right") x += 6;
        if (lb.pos === "left") x -= 6;
        const h = lines.length * lh;
        const y0 = lb.anchor ? (lb.anchor === "top" ? y : y - h + lh) : lb.pos === "up" ? y - 4 - h + lh : lb.pos === "down" ? y + 4 : y - h / 2 + lh / 2;
        lines.forEach((tx, k) => ctx.fillText(tx, x, y0 + k * lh + (lb.pos === "down" ? lh / 2 : 0) - (lb.pos === "up" ? lh / 2 : 0)));
      }
      ctx.restore();
      ctx.textAlign = "left";
      for (const tb of fig.tables) {
        const px = Math.max(8, tb.size);
        ctx.font = `${px}px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif`;
        const cols = Math.max(1, ...tb.rows.map((r) => r.length));
        const cw = new Array<number>(cols).fill(0);
        for (const r of tb.rows) r.forEach((c, k) => (cw[k] = Math.max(cw[k], ctx.measureText(c.text).width + 14)));
        const rh = px + 8;
        const tw = cw.reduce((a, c) => a + c, 0), th = rh * tb.rows.length;
        const m = 8;
        const x0 = tb.pos[1] === "l" ? m : tb.pos[1] === "c" ? (plotW - tw) / 2 : plotW - tw - m;
        const y0 = tb.pos[0] === "t" ? top + m : tb.pos[0] === "m" ? top + (plotH - th) / 2 : top + plotH - th - m;
        ctx.fillStyle = "rgba(8,8,10,0.72)";
        ctx.fillRect(x0, y0, tw, th);
        tb.rows.forEach((r, ri) => {
          let cx = x0;
          r.forEach((c, k) => {
            if (c.bg) { ctx.fillStyle = c.bg; ctx.fillRect(cx, y0 + ri * rh, cw[k], rh); }
            ctx.fillStyle = c.color;
            ctx.fillText(c.text, cx + 7, y0 + ri * rh + rh / 2 + 0.5);
            cx += cw[k];
          });
        });
      }
      ctx.font = MONO;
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
    const HT = halfTf(props.current.tfMin);
    const px = (pt: DPoint) => ({ x: (idxOfT(cs, pt.t - HT) - first) * step + step / 2, y: yOf(pt.p) });
    const dg: Geo = { cs, toPx: px, yOf, plotW, top, plotH };
    const penv = { ctx, g: dg, cs, dec, UP, DOWN, ACC, bg: props.current.chartStyle.bg, hover: dDrag.current ? { id: dDrag.current.id, mode: dDrag.current.mode } : hoverRef.current };
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, W, plotH);
    ctx.clip();
    if (!props.current.hidden) {
      for (const d of props.current.drawings) paintDrawing(penv, d, false, d.id === selected.current);
      const dr = draft.current;
      if (dr) paintDrawing(penv, { id: "draft", kind: dr.kind, a: dr.a, b: dr.b, c: dr.c, pts: dr.pts, ...(dr.m ? { m: [...dr.m, dr.b] } : {}), ...(dr.kind === "long" || dr.kind === "short" ? { c: { t: dr.a.t, p: defaultStop(dr.a.p, dr.b.p) } } : {}) }, true, false);
    }
    ctx.restore();

    // indicator panes (RSI / volume) under the main chart
    panesList.forEach((pn, k) => {
      const y0 = top + plotH + k * paneH + 6, h = paneH - 10;
      ctx.strokeStyle = ink(0.09);
      ctx.beginPath();
      ctx.moveTo(0, y0 - 3.5);
      ctx.lineTo(W, y0 - 3.5);
      ctx.stroke();
      ctx.textAlign = "left";
      if (pn.type === "rsi") {
        const yr = (v: number) => y0 + ((100 - v) / 100) * h;
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = ink(0.14);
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
        const noVol = vmax === 0;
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
        ctx.fillText(noVol ? "no volume" : vmax >= 1000 ? `${(vmax / 1000).toFixed(1)}k` : vmax.toFixed(0), plotW + 8, y0 + 7);
      }
    });

    // execution marks (fills)
    if (sty.execMarks) {
      const stack = new Map<string, number>();
      // how many fills sit on each candle side, so only the outermost marker of a stack carries a label
      const stackSize = new Map<string, number>();
      for (const m of props.current.marks ?? []) {
        const c0 = Math.max(0, Math.min(cs.length - 1, Math.floor(idxOfT(cs, m.t) + 1e-6)));
        const x0 = Math.round((c0 - first) * step + step / 2) + 0.5;
        if (x0 < 0 || x0 > plotW || m.price < min || m.price > max) continue; // same visibility test as the draw loop below
        const k = `${c0}|${m.side === "buy" ? 1 : 0}`;
        stackSize.set(k, (stackSize.get(k) ?? 0) + 1);
      }
      for (const m of props.current.marks ?? []) {
        const fi = idxOfT(cs, m.t);
        // snap to the candle that CONTAINS the fill (a 10:02 fill on a 5m chart belongs to the 10:00 candle, not to a spot between candles)
        const ci = Math.max(0, Math.min(cs.length - 1, Math.floor(fi + 1e-6)));
        const x = Math.round((ci - first) * step + step / 2) + 0.5;
        if (x < 0 || x > plotW || m.price < min || m.price > max) continue;
        const buy = m.side === "buy";
        // the marker sits outside its candle: a buy hangs below the candle's low, a sell stands above its high
        const key = `${ci}|${buy ? 1 : 0}`;
        const nth = stack.get(key) ?? 0;
        stack.set(key, nth + 1);
        const szS = Math.max(6, Math.min(26, sty.execSize || 12));
        const tv = sty.execShape === "tradingview";
        // several fills on one candle stack tightly, each marker touching the one before it (no gaps, like TradingView)
        const armLen = sty.execShape === "topstep" ? szS * 2.3 : tv ? szS * 1.9 + 2 : szS;
        const gap = 4 + nth * (armLen + 2);
        const outer = nth === (stackSize.get(key) ?? 1) - 1;
        const y = (buy ? yOf(cs[ci].l) + gap : yOf(cs[ci].h) - gap);
        const col = (buy ? sty.execBuy : sty.execSell) || (buy ? "#2962ff" : "#f23645");
        const d = buy ? 1 : -1; // marker sits below a buy, above a sell
        const sz = Math.max(6, Math.min(26, sty.execSize || 12));
        const hs = sz / 2;
        ctx.fillStyle = col;
        ctx.strokeStyle = tv ? "#ffffff" : "#050505";
        ctx.lineWidth = tv ? 2 : 1;
        ctx.lineJoin = "round";
        ctx.beginPath();
        const y0 = y + d * (sty.execShape === "topstep" ? 1 : 3);
        if (sty.execShape === "topstep") {
          // thin arrow like TopStepX
          const L = sz * 2.3, sw = Math.max(0.9, sz * 0.07), hw = sz * 0.36, hh = sz * 0.6;
          ctx.moveTo(x - sw, y0 + d * L); ctx.lineTo(x - sw, y0 + d * hh); ctx.lineTo(x - hw, y0 + d * hh); ctx.lineTo(x, y0);
          ctx.lineTo(x + hw, y0 + d * hh); ctx.lineTo(x + sw, y0 + d * hh); ctx.lineTo(x + sw, y0 + d * L); ctx.closePath();
        } else if (tv) {
          // TradingView order-execution arrow: chunky, white outline
          const L = sz * 1.9, sw = sz * 0.3, hw = sz * 0.68, hh = sz * 0.85;
          ctx.moveTo(x - sw, y0 + d * L); ctx.lineTo(x - sw, y0 + d * hh); ctx.lineTo(x - hw, y0 + d * hh); ctx.lineTo(x, y0);
          ctx.lineTo(x + hw, y0 + d * hh); ctx.lineTo(x + sw, y0 + d * hh); ctx.lineTo(x + sw, y0 + d * L); ctx.closePath();
        } else if (sty.execShape === "circle") {
          ctx.arc(x, y0 + d * hs, hs, 0, Math.PI * 2);
        } else if (sty.execShape === "diamond") {
          ctx.moveTo(x, y0); ctx.lineTo(x + hs, y0 + d * hs); ctx.lineTo(x, y0 + d * sz); ctx.lineTo(x - hs, y0 + d * hs); ctx.closePath();
        } else if (sty.execShape === "arrow") {
          const sw = Math.max(2, sz * 0.22);
          ctx.moveTo(x, y0); ctx.lineTo(x + hs, y0 + d * hs); ctx.lineTo(x + sw, y0 + d * hs); ctx.lineTo(x + sw, y0 + d * sz);
          ctx.lineTo(x - sw, y0 + d * sz); ctx.lineTo(x - sw, y0 + d * hs); ctx.lineTo(x - hs, y0 + d * hs); ctx.closePath();
        } else if (sty.execShape === "flag") {
          ctx.rect(x, y0 + (d > 0 ? 0 : -sz), 1.5, sz);
          const fy = d > 0 ? y0 : y0 - sz;
          ctx.moveTo(x + 1.5, fy); ctx.lineTo(x + sz, fy + sz * 0.3); ctx.lineTo(x + 1.5, fy + sz * 0.6); ctx.closePath();
        } else {
          ctx.moveTo(x, y0); ctx.lineTo(x - hs, y0 + d * sz); ctx.lineTo(x + hs, y0 + d * sz); ctx.closePath();
        }
        ctx.fill();
        if ((tv || sty.execOutline) && sty.execShape !== "topstep") ctx.stroke();
        ctx.lineJoin = "miter";
        ctx.lineWidth = 1;
        if (sty.execLabels && outer) {
          const LF = Math.max(9, Math.min(FS - 1, Math.round(sz * 0.8))); // label text follows the marker size (smaller, tidier)
          ctx.font = `600 ${LF}px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif`;
          ctx.textAlign = "center";
          const LAB = sty.execLabel || col;
          ctx.fillStyle = LAB;
          const parts = m.label.split(" @ ");
          if (sty.execText === "topstep" && m.size != null) {
            // "+ 2 @ 25,839.50" to the left of the arrow, text in a neutral light colour
            const pr = m.price.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
            const t2 = `${buy ? "+" : "-"} ${m.size} @ ${pr}`;
            // text centred beyond the tail of the arrow, in TopStep's blue
            ctx.font = `${LF}px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif`;
            ctx.textAlign = "center";
            ctx.fillStyle = sty.execLabel || "#5b5fe0";
            ctx.fillText(t2, x, y0 + d * (sz * 2.3 + 10));
            ctx.font = MONO;
            continue;
          }
          const txt = sty.execText === "side" ? parts[0] : sty.execText === "price" ? (parts[1] ?? parts[0]) : m.label;
          ctx.fillText(txt, x, y0 + d * ((tv ? sz * 1.9 : sz) + 11));
          ctx.font = MONO;
        }
      }
      ctx.textAlign = "left";
    }

    // order / position levels
    boxes.current = [];
    for (const l of ls) {
      if (l.price < min || l.price > max) continue;
      const col = l.tone === "up" ? UP : l.tone === "down" ? DOWN : l.tone === "plain" ? INKS : ink(0.55);
      const y = Math.round(yOf(l.price)) + 0.5;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.setLineDash(l.dashed ? [6, 4] : []);
      ctx.beginPath();
      ctx.moveTo(sty.extendLines ? 0 : plotW * 0.55, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
      // chip on the left (only for plain lines — lines with a tag box already say what they are)
      if (l.bare) {
        ctx.font = "700 10px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif";
        ctx.fillStyle = col;
        ctx.textAlign = "right";
        ctx.fillText(l.label, plotW - 8, y - 8);
        ctx.textAlign = "left";
      } else if (!l.box) {
        ctx.font = "600 11px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif";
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

      }
      // price on axis
      ctx.fillStyle = col;
      ctx.fillRect(plotW, y - 9, AXIS_W, 18);
      ctx.fillStyle = "#050505";
      ctx.fillText(l.price.toFixed(dec), plotW + 8, y);
      ctx.font = MONO;
      if (l.box) {
        const bx = l.box;
        ctx.font = "700 12px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif";
        const h = 24, gripW = bx.grip ? 14 : 0;
        const tW = Math.ceil(ctx.measureText(bx.text).width) + 16 + gripW;
        const sW = Math.ceil(ctx.measureText(String(bx.size)).width) + 18;
        const xW = 26;
        const rW = bx.reverse ? 26 : 0;
        const total = tW + sW + xW + rW;
        const anchor = sty.align === "left" ? 110 : sty.align === "right" ? plotW - total - 12 : plotW * 0.5 - total / 2;
        const x0 = Math.round(Math.max(110, Math.min(anchor, plotW - total - 12)));
        const y0 = Math.round(y - h / 2);
        const fill = bx.fill === "up" ? UP : bx.fill === "down" ? DOWN : "rgba(235,235,230,0.9)";
        ctx.fillStyle = fill;
        ctx.fillRect(x0, y0, tW, h);
        ctx.fillStyle = "#f4f4f0";
        ctx.fillRect(x0 + tW, y0, sW + xW + rW, h);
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
        if (rW) {
          ctx.moveTo(x0 + tW + sW + xW + 0.5, y0);
          ctx.lineTo(x0 + tW + sW + xW + 0.5, y0 + h);
        }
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
        if (rW) {
          // reverse (⇄) button
          const rx = x0 + tW + sW + xW + rW / 2;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(rx - 6, y - 3); ctx.lineTo(rx + 6, y - 3); ctx.moveTo(rx + 3, y - 6); ctx.lineTo(rx + 6, y - 3); ctx.lineTo(rx + 3, y);
          ctx.moveTo(rx + 6, y + 4); ctx.lineTo(rx - 6, y + 4); ctx.moveTo(rx - 3, y + 1); ctx.lineTo(rx - 6, y + 4); ctx.lineTo(rx - 3, y + 7);
          ctx.stroke();
          ctx.lineWidth = 1;
        }
        ctx.textAlign = "left";
        ctx.font = MONO;
        boxes.current.push({ id: l.id, x: x0, y: y0, w: total, h, cx: x0 + tW + sW, grip: !!bx.grip, rx: rW ? x0 + tW + sW + xW : -1 });
      }
    }

    // auto-scale button in the axis corner
    {
      const auto = !vr.current;
      const bx = plotW + 6, by = H - AXIS_H + 3, bw = AXIS_W - 12, bh = AXIS_H - 6;
      ctx.fillStyle = auto ? ink(0.16) : ink(0.05);
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 6);
      ctx.fill();
      ctx.fillStyle = auto ? INKS : ink(0.55);
      ctx.font = "600 11px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Auto", bx + bw / 2, by + bh / 2 + 0.5);
      ctx.font = MONO;
      ctx.textAlign = "left";
    }

    // crosshair mirrored from another synced chart
    if (props.current.syncCross && crossBus.t != null && crossBus.src !== token) {
      const x = Math.round((idxOfT(cs, crossBus.t - halfTf(props.current.tfMin)) - first) * step + step / 2) + 0.5;
      if (x >= 0 && x <= plotW) {
        ctx.strokeStyle = sty.crosshair || ink(0.28);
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
      ctx.strokeStyle = sty.crosshair || ink(0.28);
      ctx.setLineDash(sty.crossStyle === "solid" ? [] : sty.crossStyle === "dotted" ? [1, 3] : [3, 4]);
      ctx.beginPath();
      ctx.moveTo(m.x + 0.5, top);
      ctx.lineTo(m.x + 0.5, top + plotH + panesH);
      ctx.moveTo(0, m.y + 0.5);
      ctx.lineTo(plotW, m.y + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = ink(0.92);
      ctx.fillRect(plotW, m.y - 9, AXIS_W, 18);
      ctx.fillStyle = INV;
      ctx.textAlign = "left";
      ctx.fillText(pOf(m.y).toFixed(dec), plotW + 8, m.y);
      const idx = Math.round((m.x - step / 2) / step + first);
      if (idx >= 0 && idx < n) {
        setChartTz(props.current.chartStyle.tz);
        const d = wallDate(cs[idx].t);
        const tfm = props.current.tfMin;
        const sd = tfm >= 1440 ? candleDate(cs[idx].t) : null; // daily+ candles are named by their trading day
        const mon = (m: number) => new Date(2000, m, 15).toLocaleString(undefined, { month: "short" });
        const tl = sd
          ? tfm >= 43200 ? `${mon(sd.m)} ${sd.y}` : `${mon(sd.m)} ${sd.d}, ${sd.y}`
          : `${mon(d.getUTCMonth())} ${d.getUTCDate()} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}${tfm > 0 && tfm < 1 ? `:${pad2(d.getUTCSeconds())}` : ""}`;
        ctx.textAlign = "center";
        const w = ctx.measureText(tl).width + 14;
        const x = Math.min(Math.max(m.x, w / 2), plotW - w / 2);
        ctx.fillStyle = ink(0.92);
        ctx.fillRect(x - w / 2, top + plotH + panesH + 3, w, 18);
        ctx.fillStyle = INV;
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

  /** Back to the opening view: the home stretch in the middle, or the latest candles. */
  const goHome = () => {
    const { candles: cs, home: h } = props.current;
    vr.current = null;
    if (!h || !cs.length) {
      view.current = { visible: 90, offset: 0 };
      return;
    }
    const i0 = idxOfT(cs, h.from), i1 = idxOfT(cs, h.to);
    const visible = Math.max(30, Math.min(MAX_VISIBLE, i1 - i0 + 6));
    view.current = { visible, offset: cs.length - 1 - ((i0 + i1) / 2 + visible / 2) };
  };
  const hasCandles = candles.length > 0;
  useEffect(() => {
    if (!props.current.home) return;
    goHome();
    schedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home?.from, home?.to, tfMin, hasCandles, schedule]);

  useEffect(schedule, [figures, marks, candles, lines, decimals, drawings, overlays, panes, tool, chartStyle, schedule]);

  useEffect(() => {
    const box = wrap.current;
    if (!box) return;
    const ro = new ResizeObserver(schedule);
    ro.observe(box);
    return () => {
      ro.disconnect();
      // forget the cancelled frame too, or schedule() would think one is still pending and the chart would stop redrawing
      if (raf.current) { cancelAnimationFrame(raf.current); raf.current = 0; }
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
    fitAll: () => {
      view.current = { visible: MAX_VISIBLE, offset: 0 };
      vr.current = null;
      schedule();
    },
    resetView: () => {
      goHome();
      schedule();
    },
    zoomBy: (factor) => {
      view.current.tz = Math.max(4, Math.min(MAX_VISIBLE, (view.current.tz ?? view.current.visible) * factor));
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
    return { x: (idxOfT(cs, pt.t - halfTf(props.current.tfMin)) - g.first) * g.step + g.step / 2, y: g.top + ((g.max - pt.p) / (g.max - g.min)) * g.plotH };
  };
  /** With the magnet on, a point near a candle's open/high/low/close sticks to it. */
  const mods = useRef({ shift: false, ctrl: false });
  const readMods = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => { mods.current = { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey }; };
  const snapPt = (x: number, y: number, pt: DPoint): DPoint => {
    if (!props.current.magnet && !mods.current.ctrl) return pt; // Ctrl / Cmd held = magnet while pressed
    const cs = props.current.candles, g = geo.current;
    if (!cs.length) return pt;
    const i = Math.max(0, Math.min(cs.length - 1, Math.round((x - g.step / 2) / g.step + g.first)));
    const c = cs[i];
    let best = pt.p, bd = Infinity;
    for (const v of [c.o, c.h, c.l, c.c]) {
      const d = Math.abs(g.top + ((g.max - v) / (g.max - g.min)) * g.plotH - y);
      if (d < bd) { bd = d; best = v; }
    }
    return bd <= 30 ? { t: c.t + halfTf(props.current.tfMin), p: best } : pt;
  };
  const fromPx = (x: number, y: number, snap = true): DPoint => {
    const g = geo.current, cs = props.current.candles;
    const pt = { t: Math.round(tOfIdx(cs, (x - g.step / 2) / g.step + g.first) + halfTf(props.current.tfMin)), p: priceAt(y) };
    return snap ? snapPt(x, y, pt) : pt;
  };
  /** Shift: the line from `anchor` snaps to horizontal, vertical or 45 degrees (measured on screen). */
  const constrain = (anchor: DPoint, q: DPoint, x: number, y: number): DPoint => {
    const A = toPx(anchor);
    const dx = x - A.x, dy = y - A.y;
    const step = Math.PI / 4;
    const s = Math.round(Math.atan2(dy, dx) / step) * step;
    const len = Math.hypot(dx, dy);
    const c = Math.cos(s), sn = Math.sin(s);
    if (Math.abs(sn) < 1e-6) return { t: q.t, p: anchor.p };
    if (Math.abs(c) < 1e-6) return { t: anchor.t, p: q.p };
    return fromPx(A.x + len * c, A.y + len * sn, false);
  };
  const ptFrom = (x: number, y: number, anchor?: DPoint): DPoint => {
    const q = fromPx(x, y);
    return mods.current.shift && anchor ? constrain(anchor, q, x, y) : q;
  };
  const makeGeo = (): Geo => {
    const g = geo.current;
    return { cs: props.current.candles, toPx, yOf: (p: number) => g.top + ((g.max - p) / (g.max - g.min)) * g.plotH, plotW: g.plotW, top: g.top, plotH: g.plotH };
  };
  /** Which drawing (and which handle) is under the pointer. */
  const hitDrawing = (x: number, y: number): { id: string; mode: "move" | Handle } | null => {
    if (props.current.locked || props.current.hidden) return null;
    const g = geo.current;
    if (x > g.plotW || y < g.top || y > g.top + g.plotH) return null;
    const dg = makeGeo();
    const ds = props.current.drawings;
    // the selected drawing's handles win over anything drawn on top of it
    const sel = ds.find((d) => d.id === selected.current);
    if (sel) {
      const h = hitDrawingGeo(sel, dg, x, y);
      if (h && h !== "move") return { id: sel.id, mode: h };
    }
    for (let k = ds.length - 1; k >= 0; k--) {
      const h = hitDrawingGeo(ds[k], dg, x, y);
      if (h) return { id: ds[k].id, mode: h };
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
        props.current.onSelect?.(null);
        commit(props.current.drawings.filter((d) => d.id !== id));
        schedule();
      } else if (e.key === "Escape") {
        draft.current = null;
        if (selected.current) props.current.onSelect?.(null);
        selected.current = null;
        props.current.onToolDone?.();
        schedule();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [schedule]);

  useEffect(() => {
    if (draft.current && draft.current.kind !== tool) { draft.current = null; schedule(); }
  }, [tool, schedule]);

  const newId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  /** Turn the draft into a real drawing. */
  const finishDraft = (dr: NonNullable<typeof draft.current>) => {
    draft.current = null;
    const nd: Drawing = withDrawDefaults({ id: newId(), kind: dr.kind, a: dr.a, b: dr.b });
    if (dr.kind === "long" || dr.kind === "short") nd.c = { t: dr.a.t, p: defaultStop(dr.a.p, dr.b.p) };
    else if (dr.c) nd.c = dr.c;
    if (dr.pts) { nd.pts = dr.pts; delete nd.b; }
    if (dr.m) { nd.m = dr.m; nd.a = dr.m[0]; nd.b = dr.m[1]; }
    commit([...props.current.drawings, nd]);
    select(nd.id);
    props.current.onToolDone?.();
  };

  /* two fingers: the candle under their middle stays there while they spread or close */
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; visible: number; anchor: number } | null>(null);
  const spread = () => {
    const [a, b] = [...touches.current.values()];
    return { dist: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)), mid: (a.x + b.x) / 2 };
  };
  const liftTouch = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    if (!pinch.current) return false;
    if (touches.current.size < 2) pinch.current = null;
    return true;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    readMods(e);
    const p = local(e);
    cv.current!.setPointerCapture(e.pointerId);
    if (e.pointerType === "touch") {
      if (e.isPrimary) touches.current.clear();
      touches.current.set(e.pointerId, p);
      if (touches.current.size === 2) {
        const { dist, mid } = spread();
        const g0 = geo.current;
        drag.current = null;
        draft.current = null;
        dDrag.current = null;
        mouse.current = null;
        view.current.tz = undefined;
        pinch.current = { dist, visible: view.current.visible, anchor: g0.first + (mid - g0.step / 2) / g0.step };
        return;
      }
    }
    const g = geo.current;
    const inPlot = p.x <= g.plotW && p.y >= g.top && p.y <= g.top + g.plotH;
    const tl = props.current.tool;
    // axes: drag the price axis to stretch/compress prices, the time axis to zoom bars; the corner button re-fits
    {
      const g = geo.current, Hc = cv.current!.clientHeight;
      const onTime = p.y >= Hc - AXIS_H;
      if (p.x > g.plotW && onTime) {
        vr.current = null;
        schedule();
        return;
      }
      if (p.x > g.plotW) {
        drag.current = { kind: "pscale", startX: p.x, startY: p.y, startOffset: 0, moved: false, sMin: vr.current?.min ?? g.min, sMax: vr.current?.max ?? g.max };
        return;
      }
      if (onTime) {
        drag.current = { kind: "tscale", startX: p.x, startY: p.y, startOffset: 0, moved: false, sVis: view.current.visible };
        return;
      }
    }
    // drawing a new object
    if (tl && inPlot) {
      const dr = draft.current;
      const pt = ptFrom(p.x, p.y, dr && dr.stage > 0 && dr.kind === tl && !dr.m ? (dr.stage === 1 ? dr.a : dr.b) : undefined);
      const meta = TOOL_META[tl];
      if (meta.points === "multi") {
        if (dr && dr.m && dr.kind === tl) {
          dr.m.push(pt);
          if (dr.m.length >= (meta.n ?? 4)) finishDraft(dr);
        } else {
          draft.current = { kind: tl, a: pt, b: pt, stage: 3, m: [pt] };
        }
        schedule();
        return;
      }
      if (dr && dr.stage > 0 && dr.kind === tl) {
        // click-click flow: this click places the next point
        if (dr.stage === 1) {
          dr.b = pt;
          if (meta.points === 3) { dr.c = pt; dr.stage = 2; schedule(); return; }
          finishDraft(dr);
        } else {
          dr.c = pt;
          finishDraft(dr);
        }
        return;
      }
      if (meta.points === 1) {
        if (tl === "text" || tl === "note") {
          const txt = window.prompt(tl === "note" ? "Note" : "Text", "");
          if (txt && txt.trim()) {
            const d: Drawing = withDrawDefaults({ id: newId(), kind: tl, a: pt, text: txt.trim().slice(0, 80) });
            commit([...props.current.drawings, d]);
            select(d.id);
          }
        } else {
          const d: Drawing = withDrawDefaults({ id: newId(), kind: tl, a: pt });
          commit([...props.current.drawings, d]);
          select(d.id);
        }
        props.current.onToolDone?.();
        return;
      }
      if (tl === "long" || tl === "short") {
        // one click places the tool at a default size; the handles are used to shape it afterwards
        const tgt = fromPx(p.x + 150, p.y + (tl === "long" ? -70 : 70), false);
        const b = { t: Math.max(tgt.t, pt.t + 1), p: tgt.p };
        const d: Drawing = withDrawDefaults({ id: newId(), kind: tl, a: pt, b, c: { t: pt.t, p: defaultStop(pt.p, b.p) } });
        commit([...props.current.drawings, d]);
        select(d.id);
        props.current.onToolDone?.();
        schedule();
        return;
      }
      draft.current = { kind: tl, a: pt, b: pt, stage: 0, ...(meta.points === "free" ? { pts: [pt] } : {}) };
      drag.current = { kind: "draw", startX: p.x, startOffset: 0, moved: false };
      return;
    }
    const bh = hitBox(p.x, p.y);
    if (bh) {
      if (p.x >= bh.cx) {
        props.current.onLineClose?.(bh.rx >= 0 && p.x >= bh.rx ? "reverse" : bh.id);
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
      dDrag.current = { id: hit.id, mode: hit.mode, from: fromPx(p.x, p.y, false), orig };
      drag.current = { kind: "dmove", startX: p.x, startOffset: 0, moved: false };
      return;
    }
    if (selected.current) select(null);
    drag.current = { kind: "pan", startX: p.x, startY: p.y, startOffset: view.current.offset, moved: false, sMin: vr.current?.min ?? geo.current.min, sMax: vr.current?.max ?? geo.current.max };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    readMods(e);
    const p = local(e);
    if (e.pointerType === "touch" && touches.current.has(e.pointerId)) touches.current.set(e.pointerId, p);
    if (pinch.current) {
      if (touches.current.size < 2) return;
      const { dist, mid } = spread();
      const visible = Math.max(4, Math.min(MAX_VISIBLE, pinch.current.visible * (pinch.current.dist / dist)));
      const step = geo.current.plotW / (visible + Math.max(2, visible * 0.05));
      const first = pinch.current.anchor - (mid - step / 2) / step;
      view.current.visible = visible;
      view.current.offset = props.current.candles.length - 1 - (first + visible - 1);
      schedule();
      return;
    }
    mouse.current = p;
    if (props.current.syncCross && p.x <= geo.current.plotW && props.current.candles.length) {
      crossBus.src = token;
      crossBus.t = fromPx(p.x, p.y).t;
      notifyCross();
    }
    {
      // report the candle under the pointer (the header shows its OHLC)
      const g = geo.current, n = props.current.candles.length;
      const i = p.x <= g.plotW && n ? Math.round((p.x - g.step / 2) / g.step + g.first) : -1;
      const hb = i >= 0 && i < n ? i : null;
      if (hb !== hoverBar.current) { hoverBar.current = hb; props.current.onHoverBar?.(hb); }
    }
    const d = drag.current;
    if (d) {
      if (Math.abs(p.x - d.startX) > 2 || d.kind === "line" || d.kind === "dmove" || d.kind === "draw") d.moved = true;
      if (d.kind === "pan") {
        view.current.offset = d.startOffset + (p.x - d.startX) / geo.current.step;
        // vertical drag pans the prices too (and switches off auto-fit) — like TradingView
        const dy = p.y - (d.startY ?? p.y);
        // in a scrolling page an up-and-down swipe belongs to the page
        if (d.sMin != null && d.sMax != null && (vr.current || Math.abs(dy) > 14) && !(props.current.pageScroll && e.pointerType === "touch")) {
          const dp = (dy / geo.current.plotH) * (d.sMax - d.sMin);
          vr.current = { min: d.sMin + dp, max: d.sMax + dp };
        }
      } else if (d.kind === "pscale" && d.sMin != null && d.sMax != null) {
        const f = Math.exp(-((p.y - (d.startY ?? p.y)) * 0.006));
        const mid = (d.sMin + d.sMax) / 2, half = ((d.sMax - d.sMin) / 2) / f;
        vr.current = { min: mid - half, max: mid + half };
      } else if (d.kind === "tscale" && d.sVis != null) {
        view.current.tz = undefined;
        view.current.visible = Math.max(4, Math.min(MAX_VISIBLE, d.sVis / Math.exp((p.x - d.startX) * 0.006)));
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
        const dr = draft.current;
        const q = ptFrom(Math.min(p.x, geo.current.plotW), Math.max(geo.current.top, Math.min(p.y, geo.current.top + geo.current.plotH)), dr.pts ? undefined : dr.a);
        dr.b = q;
        if (dr.pts) {
          const last = toPx(dr.pts[dr.pts.length - 1]);
          const cur = toPx(q);
          if (Math.hypot(cur.x - last.x, cur.y - last.y) >= 3) dr.pts.push(q);
        }
      } else if (d.kind === "dmove" && dDrag.current) {
        const dd = dDrag.current;
        let now = fromPx(p.x, p.y, dd.mode !== "move");
        if (mods.current.shift && (dd.mode === "a" || dd.mode === "b") && dd.orig.b) now = constrain(dd.mode === "b" ? dd.orig.a : dd.orig.b, now, p.x, p.y);
        const next = dragDrawing(dd.orig, dd.mode, dd.from, now);
        commit(props.current.drawings.map((x) => (x.id === dd.orig.id ? next : x)));
      }
    } else if (draft.current && draft.current.stage > 0) {
      // waiting for the next click: the preview follows the pointer
      const dr = draft.current;
      const q = ptFrom(Math.min(p.x, geo.current.plotW), Math.max(geo.current.top, Math.min(p.y, geo.current.top + geo.current.plotH)), dr.m ? undefined : dr.stage === 1 ? dr.a : dr.b);
      if (dr.m) dr.b = q;
      else if (dr.stage === 1) { dr.b = q; if (TOOL_META[dr.kind].points === 3) dr.c = q; }
      else dr.c = q;
    } else if (cv.current) {
      const Hc = cv.current.clientHeight;
      const hd = props.current.tool ? null : hitDrawing(p.x, p.y);
      hoverRef.current = hd;
      if (hd && !hitBox(p.x, p.y) && !hitLine(p.y, p.x)) {
        const under = props.current.drawings.find((x) => x.id === hd.id);
        cv.current.style.cursor = under ? handleCursor(under, hd.mode, makeGeo()) : "pointer";
      } else
      cv.current.style.cursor = p.x > geo.current.plotW ? (p.y >= Hc - AXIS_H ? "pointer" : "ns-resize") : p.y >= Hc - AXIS_H ? "ew-resize" : props.current.tool ? "crosshair" : hitBox(p.x, p.y) ? (p.x >= hitBox(p.x, p.y)!.cx ? "pointer" : "grab") : hitLine(p.y, p.x) ? "ns-resize" : hitDrawing(p.x, p.y) ? "move" : "crosshair";
    }
    schedule();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" && liftTouch(e)) return;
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
      if (dr.pts) {
        if (dr.pts.length >= 2) finishDraft(dr);
        else { draft.current = null; props.current.onToolDone?.(); }
      } else {
        const A = toPx(dr.a), B = toPx(dr.b);
        const far = Math.hypot(A.x - B.x, A.y - B.y) > 6;
        const pts = TOOL_META[dr.kind].points;
        if (!far) dr.stage = 1; // a plain click: place the 2nd point with another click
        else if (pts === 3) { dr.c = dr.b; dr.stage = 2; }
        else finishDraft(dr);
      }
    }
    if (d?.kind === "dmove") dDrag.current = null;
    schedule();
  };
  // Wheel needs a non-passive native listener so the page doesn't scroll while zooming.
  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const h = (e: WheelEvent) => {
      if (props.current.pageScroll && !e.ctrlKey) return;
      e.preventDefault();
      const f = e.deltaY > 0 ? 1.12 : 1 / 1.12;
      const r = el.getBoundingClientRect();
      if (e.clientX - r.left > geo.current.plotW && e.clientY - r.top < r.height - AXIS_H) {
        // wheel over the price axis scales the prices
        const g = geo.current;
        const lo = vr.current?.min ?? g.min, hi = vr.current?.max ?? g.max;
        const mid = (lo + hi) / 2, half = ((hi - lo) / 2) * f;
        vr.current = { min: mid - half, max: mid + half };
        schedule();
        return;
      }
      // smooth, fractional zoom (proportional to how far the wheel / trackpad moved)
      const fz = Math.exp(Math.max(-60, Math.min(60, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY)) * 0.0022);
      view.current.tz = Math.max(4, Math.min(MAX_VISIBLE, (view.current.tz ?? view.current.visible) * fz));
      schedule();
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, [schedule]);

  return (
    <div ref={wrap} className={className} style={{ position: "relative", touchAction: pageScroll ? "pan-y" : "none", userSelect: "none", ...(fill ? { width: "100%", height: "100%" } : null) }}>
      <canvas
        ref={cv}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", cursor: "crosshair" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(e) => {
          if (liftTouch(e)) return;
          drag.current = null;
          dDrag.current = null;
          draft.current = null;
          mouse.current = null;
          schedule();
        }}
        onPointerLeave={() => {
          mouse.current = null;
          if (hoverBar.current !== null) { hoverBar.current = null; props.current.onHoverBar?.(null); }
          if (hoverRef.current) { hoverRef.current = null; schedule(); }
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
          const pp = local(e);
          const dh = !props.current.tool && !props.current.hidden && pp.x <= geo.current.plotW ? hitDrawing(pp.x, pp.y) : null;
          if (dh) select(dh.id);
          props.current.onContext?.(e.clientX, e.clientY, priceAt(pp.y), dh?.id);
        }}
        onDoubleClick={(e) => {
          const r = cv.current!.getBoundingClientRect();
          const x = e.clientX - r.left, y = e.clientY - r.top;
          if (x > geo.current.plotW) vr.current = null; // price axis: back to auto-fit
          else if (y >= r.height - AXIS_H) { const keep = vr.current; goHome(); vr.current = keep; } // time axis: default zoom
          else goHome();
          schedule();
        }}
      />
      {diag && (
        <div role="alert" style={{ position: "absolute", left: 12, bottom: 12, right: 12, zIndex: 5, padding: "0.5rem 0.625rem", borderRadius: 8, background: "rgba(40,8,8,.92)", border: "1px solid rgba(255,120,120,.5)", color: "#ffb4b4", fontSize: "0.71875rem", whiteSpace: "pre-wrap", fontFamily: "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif" }}>
          Chart error: {diag}
        </div>
      )}
    </div>
  );
});
