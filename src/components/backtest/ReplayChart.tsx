import { useCallback, useEffect, useImperativeHandle, useRef, forwardRef } from "react";
import type { Bar } from "@/lib/backtest/core";

export interface ChartLine {
  id: string;
  price: number;
  tone: "up" | "down" | "muted" | "plain";
  label: string;
  draggable?: boolean;
  dashed?: boolean;
}

interface Props {
  candles: Bar[];
  decimals: number;
  lines: ChartLine[];
  /** Live price while a line is being dragged. */
  onLineDrag?: (id: string, price: number) => void;
  /** Final price when the drag ends. */
  onLineDrop?: (id: string, price: number) => void;
  className?: string;
}
export interface ChartHandle {
  resetView: () => void;
}

const AXIS_W = 74;
const AXIS_H = 26;
const PAD_T = 12;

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

export const ReplayChart = forwardRef<ChartHandle, Props>(function ReplayChart({ candles, decimals, lines, onLineDrag, onLineDrop, className }, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const view = useRef({ visible: 90, offset: 0 });
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{ kind: "pan" | "line"; id?: string; startX: number; startOffset: number; moved: boolean } | null>(null);
  const geo = useRef({ top: PAD_T, plotH: 1, min: 0, max: 1, step: 1, first: 0, plotW: 1 });
  const props = useRef({ candles, decimals, lines, onLineDrag, onLineDrop });
  props.current = { candles, decimals, lines, onLineDrag, onLineDrop };
  const raf = useRef(0);

  const draw = useCallback(() => {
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
    const TEXT = getComputedStyle(box).color || "#ddd";
    const GRID = "rgba(255,255,255,0.055)";
    const MUTED = "rgba(255,255,255,0.5)";

    const plotW = W - AXIS_W, plotH = H - AXIS_H - PAD_T, top = PAD_T;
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
    geo.current = { top, plotH, min, max, step, first, plotW };

    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textBaseline = "middle";

    // horizontal grid + price labels
    const ps = niceStep(max - min, 7);
    ctx.textAlign = "left";
    for (let p = Math.ceil(min / ps) * ps; p <= max; p += ps) {
      const y = Math.round(yOf(p)) + 0.5;
      ctx.strokeStyle = GRID;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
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
    const ly = top + plotH + AXIS_H / 2 + 2;
    ctx.fillStyle = TEXT;
    const clampX = (x: number, text: string) => {
      const half = ctx.measureText(text).width / 2 + 4;
      return Math.min(Math.max(x, half), plotW - half);
    };
    for (const l of dayLabels) {
      l.x = clampX(l.x, l.text);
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
      const col = up ? UP : DOWN;
      const x = Math.round(xOf(i)) + 0.5;
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, yOf(c.h));
      ctx.lineTo(x, yOf(c.l));
      ctx.stroke();
      const yo = yOf(c.o), yc = yOf(c.c);
      const y = Math.min(yo, yc), h = Math.max(1, Math.abs(yo - yc));
      ctx.globalAlpha = up ? 0.9 : 1;
      ctx.fillRect(Math.round(x - bodyW / 2), Math.round(y), Math.max(1, Math.round(bodyW)), Math.round(h));
      ctx.globalAlpha = 1;
    }

    // current price
    const lastBar = cs[n - 1];
    if (last === n - 1 || (n - 1 >= i0 && n - 1 <= i1)) {
      const y = Math.round(yOf(lastBar.c)) + 0.5;
      const col = lastBar.c >= lastBar.o ? UP : DOWN;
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

    // order / position levels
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
    }

    // crosshair
    const m = mouse.current;
    if (m && m.x >= 0 && m.x <= plotW && m.y >= top && m.y <= top + plotH && !drag.current?.moved) {
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(m.x + 0.5, top);
      ctx.lineTo(m.x + 0.5, top + plotH);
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
        ctx.fillRect(x - w / 2, top + plotH + 3, w, 18);
        ctx.fillStyle = "#050505";
        ctx.fillText(tl, x, top + plotH + 13);
      }
    }
  }, []);

  const schedule = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(draw);
  }, [draw]);

  useEffect(schedule, [candles, lines, decimals, schedule]);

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

  useImperativeHandle(ref, () => ({
    resetView: () => {
      view.current = { visible: 90, offset: 0 };
      schedule();
    },
  }), [schedule]);

  const local = (e: React.PointerEvent) => {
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
  const priceAt = (y: number) => {
    const g = geo.current;
    return g.max - ((y - g.top) / g.plotH) * (g.max - g.min);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const p = local(e);
    cv.current!.setPointerCapture(e.pointerId);
    const id = hitLine(p.y, p.x);
    drag.current = id
      ? { kind: "line", id, startX: p.x, startOffset: view.current.offset, moved: false }
      : { kind: "pan", startX: p.x, startOffset: view.current.offset, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = local(e);
    mouse.current = p;
    const d = drag.current;
    if (d) {
      if (Math.abs(p.x - d.startX) > 2 || d.kind === "line") d.moved = true;
      if (d.kind === "pan") {
        view.current.offset = Math.round(d.startOffset + (p.x - d.startX) / geo.current.step);
      } else if (d.id) {
        props.current.onLineDrag?.(d.id, priceAt(p.y));
      }
    } else if (cv.current) {
      cv.current.style.cursor = hitLine(p.y, p.x) ? "ns-resize" : "crosshair";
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
    <div ref={wrap} className={className} style={{ position: "relative", touchAction: "none", userSelect: "none" }}>
      <canvas
        ref={cv}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", cursor: "crosshair" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => {
          mouse.current = null;
          schedule();
        }}
        onDoubleClick={() => {
          view.current = { visible: 90, offset: 0 };
          schedule();
        }}
      />
    </div>
  );
});
