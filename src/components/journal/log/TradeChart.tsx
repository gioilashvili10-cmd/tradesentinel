import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2, Minus, Plus, Scan } from "lucide-react";
import type { Bar } from "@/lib/backtest/core";
import { aggregate } from "@/lib/tradeCandles";
import type { Direction } from "@/lib/trades";

interface Props {
  /** 1-minute candles, well beyond the trade on both sides */
  bars: Bar[];
  /** the stretch of time the chart opens on */
  from: number;
  to: number;
  entryT: number;
  exitT: number | null;
  entry?: number;
  exit?: number;
  /** where the logged risk would have been hit */
  stop?: number;
  direction: Direction;
  /** win | loss | be | part: the colour of the entry → exit markers */
  outcome: string;
  qty?: number;
  /** result, R and time held, written on the trade's box */
  summary: string;
}

/** What is on screen once the user has moved it: the candle size, the first candle (fractional), how many, the price range. */
interface View {
  tf: number;
  a: number;
  n: number;
  price: { lo: number; hi: number } | null;
}

const AXIS_R = 62;
const AXIS_B = 22;
const BOTTOM = 8;
const MAX_VISIBLE = 480;
const FRAMES = [1, 5, 15] as const;

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayName = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
const fmtPrice = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function niceStep(raw: number) {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
}

/** Index of the candle that holds time `t`. */
function indexAt(bars: Bar[], t: number) {
  let lo = 0;
  let hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (bars[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * A candle chart of the trade that can be dragged, zoomed (wheel, pinch, buttons) and opened full screen: the market around
 * it, the two executions, the box travelled between them and the risk level.
 */
export function TradeChart({ bars, from, to, entryT, exitT, entry, exit, stop, direction, outcome, qty, summary }: Props) {
  const clip = useId().replace(/:/g, "");
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<{ i: number; y: number } | null>(null);
  /** the candle size picked by hand; otherwise it follows the length of the trade and the width of the chart */
  const [picked, setPicked] = useState<number | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [full, setFull] = useState(false);
  const [grabbing, setGrabbing] = useState(false);

  useEffect(() => {
    if (!box) return;
    const read = () => setSize({ w: box.clientWidth, h: box.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(box);
    return () => ro.disconnect();
  }, [box]);

  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setFull(false);
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [full]);

  const { w, h } = size;
  const plotW = Math.max(1, w - AXIS_R);
  const plotH = Math.max(1, h - AXIS_B);
  const narrow = w < 560;
  const TOP = narrow ? 50 : 30; // under the toolbar (and, on a phone, the legend)
  const tall = Math.max(1, plotH - TOP - BOTTOM);
  // candles thinner than about 4px lose their bodies
  const room = Math.max(40, plotW / 4.5);
  const tf = view?.tf ?? picked ?? FRAMES.find((m) => (to - from) / 60_000 / m <= room) ?? 15;
  const candles = useMemo(() => aggregate(bars, tf), [bars, tf]);

  const ei = indexAt(candles, entryT);
  const xi = exitT === null ? null : indexAt(candles, exitT);
  const entryP = entry ?? candles[ei].c;
  const exitP = exit ?? (xi === null ? undefined : candles[xi].c);

  // the opening view: the trade and its surroundings, centred
  const fitted = useMemo<View>(() => {
    const i0 = indexAt(candles, from);
    const i1 = indexAt(candles, to);
    const span = i1 - i0 + 1;
    const n = clamp(span + 6, 40, MAX_VISIBLE);
    return { tf, a: i0 - (n - span) / 2 + 1, n, price: null };
  }, [candles, from, to, tf]);
  const limit = (v: View): View => {
    const n = clamp(v.n, 15, Math.max(40, Math.min(MAX_VISIBLE, candles.length + 20)));
    return { tf, a: clamp(v.a, -n * 0.7, candles.length - n * 0.3), n, price: v.price };
  };
  const v = view ? limit(view) : fitted;
  const slot = plotW / v.n;
  const x = (i: number) => (i - v.a + 0.5) * slot;
  const i0 = clamp(Math.floor(v.a) - 1, 0, candles.length - 1);
  const i1 = clamp(Math.ceil(v.a + v.n) + 1, i0 + 1, candles.length);
  const shown = candles.slice(i0, i1);
  const onScreen = (i: number) => i >= v.a - 0.5 && i <= v.a + v.n - 0.5;

  // the price range: fitted to what is on screen, unless the user has dragged or stretched it
  let lo = Math.min(...shown.map((b) => b.l));
  let hi = Math.max(...shown.map((b) => b.h));
  if (onScreen(ei)) {
    lo = Math.min(lo, entryP);
    hi = Math.max(hi, entryP);
    // the risk level is included when it is near the action; a very wide one would squash the candles
    if (stop !== undefined && stop > lo - (hi - lo) * 0.35 && stop < hi + (hi - lo) * 0.35) {
      lo = Math.min(lo, stop);
      hi = Math.max(hi, stop);
    }
  }
  if (exitP !== undefined && xi !== null && onScreen(xi)) {
    lo = Math.min(lo, exitP);
    hi = Math.max(hi, exitP);
  }
  const pad = Math.max((hi - lo) * 0.11, hi * 0.0001); // room for the execution labels
  lo = v.price?.lo ?? lo - pad;
  hi = v.price?.hi ?? hi + pad;
  const y = (p: number) => TOP + ((hi - p) / (hi - lo)) * tall;
  const priceAt = (py: number) => hi - ((py - TOP) / tall) * (hi - lo);

  /* ── moving and zooming ── */
  const zoomAt = (base: View, px: number, factor: number): View => {
    const n = limit({ ...base, n: base.n * factor }).n;
    const anchor = base.a + px / (plotW / base.n);
    return limit({ tf, a: anchor - px / (plotW / n), n, price: base.price });
  };
  const zoom = (factor: number) => setView(zoomAt(v, plotW / 2, factor));
  const move = (candlesBy: number) => setView(limit({ ...v, a: v.a + candlesBy }));

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ mode: "pan" | "price" | "time"; x: number; y: number; view: View; lo: number; hi: number; vertical: boolean } | null>(null);
  const pinch = useRef<{ dist: number; mid: number; view: View } | null>(null);
  const local = (e: { clientX: number; clientY: number }, el: Element) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || (e.target as Element).closest(".tl-tools")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = local(e, e.currentTarget);
    pointers.current.set(e.pointerId, p);
    setHover(null);
    setGrabbing(true);
    const two = [...pointers.current.values()];
    if (two.length === 2) {
      pinch.current = { dist: Math.max(1, Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y)), mid: (two[0].x + two[1].x) / 2, view: v };
      drag.current = null;
      return;
    }
    drag.current = { mode: p.x > plotW ? "price" : p.y > plotH ? "time" : "pan", x: p.x, y: p.y, view: v, lo, hi, vertical: v.price !== null };
  };
  const moved = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = local(e, e.currentTarget);
    if (!pointers.current.has(e.pointerId)) {
      const i = Math.round(v.a + p.x / slot - 0.5);
      setHover(e.pointerType === "mouse" && p.x < plotW && p.y < plotH && i >= 0 && i < candles.length ? { i, y: p.y } : null);
      return;
    }
    pointers.current.set(e.pointerId, p);
    const two = [...pointers.current.values()];
    if (pinch.current && two.length === 2) {
      const dist = Math.max(1, Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y));
      setView(zoomAt(pinch.current.view, pinch.current.mid, pinch.current.dist / dist));
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = p.x - d.x;
    const dy = p.y - d.y;
    if (d.mode === "time") setView(zoomAt(d.view, plotW / 2, Math.exp(-dx * 0.006)));
    else if (d.mode === "price") {
      const mid = (d.lo + d.hi) / 2;
      const half = ((d.hi - d.lo) / 2) * clamp(Math.exp(dy * 0.006), 0.15, 8);
      setView({ ...d.view, price: { lo: mid - half, hi: mid + half } });
    } else {
      // sideways moves the time; once it is clearly pulled up or down, the price moves too
      // on a phone an up-and-down swipe belongs to the page, except in full screen
      if (!d.vertical && Math.abs(dy) > 14 && (full || e.pointerType !== "touch")) d.vertical = true;
      const shift = (dy / tall) * (d.hi - d.lo);
      setView(limit({ tf, a: d.view.a - dx / (plotW / d.view.n), n: d.view.n, price: d.vertical ? { lo: d.lo + shift, hi: d.hi + shift } : d.view.price }));
    }
  };
  const up = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    pinch.current = null;
    drag.current = null;
    if (!pointers.current.size) setGrabbing(false);
  };

  // the wheel must not also scroll the page, which React's passive listener cannot stop
  const onWheel = useRef<(e: WheelEvent) => void>(() => {});
  onWheel.current = (e) => {
    // on narrow screens the page scrolls past the chart: there only a pinch (ctrl + wheel) zooms
    if (!full && !e.ctrlKey && window.innerWidth < 1024) return;
    e.preventDefault();
    const p = local(e, box!);
    const unit = e.deltaMode === 1 ? 16 : 1;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) move((e.deltaX * unit) / slot);
    else setView(zoomAt(v, clamp(p.x, 0, plotW), Math.exp(clamp(e.deltaY * unit, -240, 240) * (e.ctrlKey ? 0.008 : 0.0016))));
  };
  useEffect(() => {
    if (!box) return;
    const listen = (e: WheelEvent) => onWheel.current(e);
    box.addEventListener("wheel", listen, { passive: false });
    return () => box.removeEventListener("wheel", listen);
  }, [box]);

  const keys = (e: React.KeyboardEvent) => {
    const act: Record<string, () => void> = {
      ArrowLeft: () => move(-v.n * 0.12),
      ArrowRight: () => move(v.n * 0.12),
      "+": () => zoom(0.75),
      "=": () => zoom(0.75),
      "-": () => zoom(1.33),
      "0": () => setView(null),
    };
    if (act[e.key]) {
      e.preventDefault();
      act[e.key]();
    }
  };

  /* ── drawing ── */
  const body = clamp(slot * 0.68, 1, 14);
  let wicks = "";
  let ups = "";
  let downs = "";
  shown.forEach((b, k) => {
    const cx = x(i0 + k);
    wicks += `M${cx.toFixed(1)} ${y(b.h).toFixed(1)}V${y(b.l).toFixed(1)}`;
    if (slot < 2.4) return;
    const top = y(Math.max(b.o, b.c));
    const rect = `M${(cx - body / 2).toFixed(1)} ${top.toFixed(1)}h${body.toFixed(1)}v${Math.max(1, Math.abs(y(b.o) - y(b.c))).toFixed(1)}h${(-body).toFixed(1)}z`;
    if (b.c >= b.o) ups += rect;
    else downs += rect;
  });

  const step = niceStep((hi - lo) / clamp(plotH / 52, 3, 9));
  const ticks: number[] = [];
  for (let p = Math.ceil(priceAt(plotH) / step) * step; p <= priceAt(8); p += step) ticks.push(p);
  const every = [1, 2, 5, 10, 15, 30, 60, 120, 240, 360, 720, 1440].find((m) => (m / tf) * slot >= 64) ?? 1440;
  const times: Array<{ i: number; label: string }> = [];
  let lastDay = "";
  shown.forEach((b, k) => {
    if (Math.floor(b.t / 60_000) % every !== 0) return;
    const i = i0 + k;
    if (x(i) < 16 || x(i) > plotW - 14) return;
    const day = dayName.format(b.t);
    times.push({ i, label: lastDay && day !== lastDay ? day : clock.format(b.t) });
    lastDay = day;
  });

  // the two executions: a marker on the exact price, its label below a buy and above a sell
  const long = direction === "Long";
  const fill = (side: "BUY" | "SELL", i: number, p: number, t: number) => {
    const px = x(i);
    const py = y(p);
    if (px < -1 || px > plotW + 1 || py < 0 || py > plotH) return null;
    const buy = side === "BUY";
    const text = `${side}${qty ? ` ${qty}` : ""} @ ${short(p)} · ${clock.format(t)}`;
    const width = text.length * 5.9 + 14;
    const label = {
      x: clamp(px - width / 2, 2, Math.max(2, plotW - width - 2)),
      y: clamp(buy ? py + 15 : py - 33, 2, plotH - 20),
      width,
    };
    return { side, px, py, text, label, tri: `${px},${py} ${px - 7},${py + (buy ? 12 : -12)} ${px + 7},${py + (buy ? 12 : -12)}` };
  };
  const inFill = fill(long ? "BUY" : "SELL", ei, entryP, entryT);
  const outFill = exitP !== undefined && xi !== null && exitT !== null ? fill(long ? "SELL" : "BUY", xi, exitP, exitT) : null;
  if (inFill && outFill) {
    const a = inFill.label;
    const b = outFill.label;
    if (a.x < b.x + b.width + 3 && b.x < a.x + a.width + 3 && Math.abs(a.y - b.y) < 21) {
      b.y = b.y >= a.y ? a.y + 21 : a.y - 21;
    }
  }
  const hasExit = exitP !== undefined && xi !== null;
  // the box of the trade: from the entry to the exit, in time and in price
  const span = hasExit ? { x: x(ei), w: Math.max(slot, x(xi!) - x(ei)), y: Math.min(y(entryP), y(exitP!)), h: Math.max(1, Math.abs(y(exitP!) - y(entryP))) } : null;
  // a risk level sitting on the exit itself (stopped out) is already marked by the exit
  const stopLine = stop !== undefined && y(stop) > 0 && y(stop) < plotH && !(hasExit && Math.abs(y(stop) - y(exitP!)) < 14) ? stop : undefined;
  const stopTo = Math.max(x(xi ?? ei), x(ei) + 56);

  // the result written on the box, above the labels (below them when there is no room)
  const chips = [inFill, outFill].filter(Boolean).map((f) => f!.label);
  let badge: { x: number; y: number; width: number } | null = null;
  if (span && span.x + span.w > 0 && span.x < plotW) {
    const width = summary.length * 6.2 + 18;
    const above = Math.min(span.y, ...chips.map((c) => c.y)) - 25;
    const below = Math.max(span.y + span.h, ...chips.map((c) => c.y + 18)) + 6;
    const at = above >= TOP - 4 ? above : below;
    if (at < plotH - 20) badge = { x: clamp(span.x + span.w / 2 - width / 2, 2, Math.max(2, plotW - width - 2)), y: at, width };
  }

  // entry and exit on the price axis, pushed apart when they are close
  const tags = [
    { k: "in", p: entryP, y: y(entryP) },
    ...(hasExit ? [{ k: "out", p: exitP!, y: y(exitP!) }] : []),
  ].filter((t) => t.y > 4 && t.y < plotH - 4);
  if (tags.length === 2 && Math.abs(tags[0].y - tags[1].y) < 19) {
    const mid = (tags[0].y + tags[1].y) / 2;
    const top = tags[0].y <= tags[1].y ? 0 : 1;
    tags[top].y = mid - 9.5;
    tags[1 - top].y = mid + 9.5;
  }

  // how far the price went for and against the trade while it was open
  const excursion = useMemo(() => {
    if (exitT === null || entry === undefined) return null;
    const open = bars.filter((b) => b.t + 60_000 > entryT && b.t <= exitT);
    if (!open.length) return null;
    const top = Math.max(...open.map((b) => b.h));
    const bottom = Math.min(...open.map((b) => b.l));
    const best = Math.max(0, direction === "Long" ? top - entry : entry - bottom);
    const worst = Math.max(0, direction === "Long" ? entry - bottom : top - entry);
    return { best, worst };
  }, [bars, entryT, exitT, entry, direction]);

  const hb = hover ? candles[hover.i] : null;

  const chart = (
    <div
      ref={setBox}
      className="tl-chart"
      data-k={outcome}
      data-grab={grabbing || undefined}
      data-narrow={narrow || undefined}
      tabIndex={0}
      role="application"
      aria-label="Trade chart. Drag to move, scroll or pinch to zoom, double click to return to the trade."
      onPointerDown={down}
      onPointerMove={moved}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={(e) => {
        if (!(e.target as Element).closest(".tl-tools")) setView(null);
      }}
      onKeyDown={keys}
    >
      {w > 80 && h > 80 && (
        <svg width={w} height={h} role="img" aria-label={`Price chart of the trade, ${summary}`}>
          <defs>
            <clipPath id={clip}>
              <rect x={0} y={0} width={plotW} height={plotH} />
            </clipPath>
          </defs>
          {ticks.map((p) => (
            <g key={p}>
              <line className="tl-grid" x1={0} x2={plotW} y1={y(p)} y2={y(p)} />
              {!tags.some((t) => Math.abs(t.y - y(p)) < 13) && (
                <text className="tl-axis" x={plotW + 8} y={y(p) + 3.5}>
                  {fmtPrice(p)}
                </text>
              )}
            </g>
          ))}
          {times.map(({ i, label }) => (
            <g key={candles[i].t}>
              <line className="tl-grid" x1={x(i)} x2={x(i)} y1={0} y2={plotH} />
              <text className="tl-axis" x={x(i)} y={h - 7} textAnchor="middle">
                {label}
              </text>
            </g>
          ))}
          <text className="tl-axis" x={plotW + 8} y={h - 7}>
            ET
          </text>

          <g clipPath={`url(#${clip})`}>
            {span && <rect className="tl-box" x={span.x} y={span.y} width={span.w} height={span.h} />}
            <path className="tl-wick" d={wicks} />
            <path className="tl-up" d={ups} />
            <path className="tl-dn" d={downs} />

            <line className="tl-level" x1={Math.max(0, x(ei))} x2={plotW} y1={y(entryP)} y2={y(entryP)} />
            {hasExit && <line className="tl-level tl-level-out" x1={Math.max(0, x(xi!))} x2={plotW} y1={y(exitP!)} y2={y(exitP!)} />}
            {stopLine !== undefined && (
              <g>
                <line className="tl-stop" x1={x(ei)} x2={stopTo} y1={y(stopLine)} y2={y(stopLine)} />
                <text className="tl-stop-text" x={stopTo - 2} y={y(stopLine) + (long ? 11 : -5)} textAnchor="end">
                  STOP
                </text>
              </g>
            )}
            {hasExit && (
              <g>
                <line className="tl-halo" x1={x(ei)} y1={y(entryP)} x2={x(xi!)} y2={y(exitP!)} />
                <line className="tl-path" x1={x(ei)} y1={y(entryP)} x2={x(xi!)} y2={y(exitP!)} />
              </g>
            )}
            {[inFill, outFill].map(
              (f, i) =>
                f && (
                  <g key={i} className="tl-fill" data-side={f.side}>
                    <polygon points={f.tri} />
                    <circle cx={f.px} cy={f.py} r={2.5} />
                    <rect x={f.label.x} y={f.label.y} width={f.label.width} height={18} rx={5} />
                    <text x={f.label.x + f.label.width / 2} y={f.label.y + 12.5} textAnchor="middle">
                      {f.text}
                    </text>
                  </g>
                ),
            )}
            {badge && (
              <g className="tl-result">
                <rect x={badge.x} y={badge.y} width={badge.width} height={19} rx={9.5} />
                <text x={badge.x + badge.width / 2} y={badge.y + 13} textAnchor="middle">
                  {summary}
                </text>
              </g>
            )}
          </g>

          {tags.map((t) => (
            <g key={t.k}>
              <rect className={t.k === "in" ? "tl-tag-in" : "tl-tag-out"} x={plotW + 2} y={t.y - 9} width={AXIS_R - 3} height={18} rx={3} />
              <text className="tl-tag-text" x={plotW + 8} y={t.y + 3.5}>
                {fmtPrice(t.p)}
              </text>
            </g>
          ))}

          {hover && hb && x(hover.i) <= plotW && (
            <g>
              <line className="tl-cross" x1={x(hover.i)} x2={x(hover.i)} y1={0} y2={plotH} />
              <line className="tl-cross" x1={0} x2={plotW} y1={hover.y} y2={hover.y} />
              <rect className="tl-tag-cross" x={plotW + 2} y={hover.y - 9} width={AXIS_R - 3} height={18} rx={3} />
              <text className="tl-tag-text" x={plotW + 8} y={hover.y + 3.5}>
                {fmtPrice(priceAt(hover.y))}
              </text>
              <rect className="tl-tag-cross" x={clamp(x(hover.i) - 22, 0, plotW - 44)} y={plotH + 3} width={44} height={17} rx={3} />
              <text className="tl-tag-text" x={clamp(x(hover.i), 22, plotW - 22)} y={plotH + 15} textAnchor="middle">
                {clock.format(hb.t)}
              </text>
            </g>
          )}
        </svg>
      )}

      {hb ? (
        <div className="tl-legend">{`${dayName.format(hb.t)} ${clock.format(hb.t)}  O ${fmtPrice(hb.o)}  H ${fmtPrice(hb.h)}  L ${fmtPrice(hb.l)}  C ${fmtPrice(hb.c)}`}</div>
      ) : excursion ? (
        <div className="tl-legend" title="Furthest the price went for and against the trade while it was open (1-minute candles)">
          {`While open: best +${short(excursion.best)} · worst −${short(excursion.worst)} pts`}
        </div>
      ) : null}

      <div className="tl-tools" onPointerDown={(e) => e.stopPropagation()}>
        <span role="group" aria-label="Candle size">
          {FRAMES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={tf === m}
              onClick={() => {
                setPicked(m);
                setView(null);
              }}
            >
              {m}m
            </button>
          ))}
        </span>
        <span>
          <button type="button" onClick={() => zoom(1.4)} aria-label="Zoom out" title="Zoom out">
            <Minus />
          </button>
          <button type="button" onClick={() => zoom(0.7)} aria-label="Zoom in" title="Zoom in">
            <Plus />
          </button>
          <button type="button" onClick={() => setView(null)} aria-label="Back to the trade" title="Back to the trade">
            <Scan />
          </button>
          <button type="button" onClick={() => setFull((f) => !f)} aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen (Esc)" : "Full screen"}>
            {full ? <Minimize2 /> : <Maximize2 />}
          </button>
        </span>
      </div>
    </div>
  );

  return full ? createPortal(<div className="tl tl-full">{chart}</div>, document.body) : chart;
}
