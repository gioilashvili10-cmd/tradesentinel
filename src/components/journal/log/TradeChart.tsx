import { useEffect, useState } from "react";
import type { Bar } from "@/lib/backtest/core";
import type { Direction } from "@/lib/trades";

interface Props {
  bars: Bar[];
  stepMin: number;
  entryT: number;
  exitT: number | null;
  entry?: number;
  exit?: number;
  /** where the logged risk would have been hit */
  stop?: number;
  direction: Direction;
  /** win | loss | be | part: the colour of the entry → exit markers */
  outcome: string;
}

const AXIS_R = 62;
const AXIS_B = 22;

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fmtPrice = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function niceStep(raw: number) {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
}

/** A candle chart of the trade: the market around it, the entry, the exit, the risk level and volume. */
export function TradeChart({ bars, stepMin, entryT, exitT, entry, exit, stop, direction, outcome }: Props) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<{ i: number; y: number } | null>(null);
  useEffect(() => {
    if (!box) return;
    const read = () => setSize({ w: box.clientWidth, h: box.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(box);
    return () => ro.disconnect();
  }, [box]);

  const { w, h } = size;
  const plotW = Math.max(0, w - AXIS_R);
  const plotH = Math.max(0, h - AXIS_B);
  const volH = plotH * 0.16;
  const priceH = plotH - volH - 6;

  let lo = Math.min(...bars.map((b) => b.l));
  let hi = Math.max(...bars.map((b) => b.h));
  // the risk level is shown when it is near the action; a very wide one would squash the candles
  const stopShown = stop !== undefined && stop > lo - (hi - lo) * 0.35 && stop < hi + (hi - lo) * 0.35 ? stop : undefined;
  if (stopShown !== undefined) {
    lo = Math.min(lo, stopShown);
    hi = Math.max(hi, stopShown);
  }
  const pad = Math.max((hi - lo) * 0.08, hi * 0.0001);
  lo -= pad;
  hi += pad;
  const y = (p: number) => 6 + ((hi - p) / (hi - lo)) * (priceH - 6);
  const slot = plotW / (bars.length + 4);
  const x = (i: number) => (i + 0.5) * slot;
  const body = Math.max(1, Math.min(11, slot * 0.66));
  const vMax = Math.max(1, ...bars.map((b) => b.v ?? 0));
  const idx = (t: number) => {
    let i = 0;
    while (i < bars.length - 1 && bars[i + 1].t <= t) i++;
    return i;
  };
  const ei = idx(entryT);
  const xi = exitT === null ? null : idx(exitT);
  const entryP = entry ?? bars[ei].c;
  const exitP = exit ?? (xi === null ? undefined : bars[xi].c);

  const step = niceStep((hi - lo) / 6);
  const ticks: number[] = [];
  for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) ticks.push(p);
  const every = Math.max(1, Math.ceil(68 / Math.max(slot, 0.001)));
  const times = bars.map((b, i) => ({ i, t: b.t })).filter(({ i }) => i % every === Math.floor(every / 2));
  const last = bars[bars.length - 1];
  const lastUp = last.c >= bars[0].o;
  const hb = hover ? bars[hover.i] : null;

  // the two executions on the chart, and the arrow between them (only when there is room for one)
  const from = { x: x(ei), y: y(entryP) };
  const to = exitP !== undefined && xi !== null ? { x: x(xi), y: y(exitP) } : null;
  const far = to ? Math.hypot(to.x - from.x, to.y - from.y) : 0;
  const arrow = to && far >= 18 ? { x1: from.x + ((to.x - from.x) / far) * 6, y1: from.y + ((to.y - from.y) / far) * 6, x2: to.x, y2: to.y } : null;
  // a risk level sitting on the exit itself (stopped out) is already marked by the exit zone
  const stopLine = stopShown !== undefined && !(to && Math.abs(y(stopShown) - to.y) < 14) ? stopShown : undefined;

  return (
    <div
      ref={setBox}
      className="tl-chart"
      data-k={outcome}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const px = e.clientX - r.left;
        const py = e.clientY - r.top;
        const i = Math.round(px / slot - 0.5);
        setHover(px < plotW && py < plotH && i >= 0 && i < bars.length ? { i, y: py } : null);
      }}
      onPointerLeave={() => setHover(null)}
    >
      {w > 80 && h > 80 && (
        <svg width={w} height={h} role="img" aria-label="Price chart of the trade">
          {ticks.map((p) => (
            <g key={p}>
              <line className="tl-grid" x1={0} x2={plotW} y1={y(p)} y2={y(p)} />
              <text className="tl-axis" x={plotW + 8} y={y(p) + 3.5}>
                {fmtPrice(p)}
              </text>
            </g>
          ))}
          {times.map(({ i, t }) => (
            <g key={t}>
              <line className="tl-grid" x1={x(i)} x2={x(i)} y1={0} y2={plotH} />
              <text className="tl-axis" x={x(i)} y={h - 7} textAnchor="middle">
                {clock.format(t)}
              </text>
            </g>
          ))}

          {exitP !== undefined && xi !== null && (
            <g>
              <rect className="tl-zone" x={x(ei)} width={Math.max(0, plotW - x(ei))} y={y(exitP) - 7} height={14} />
              <line className="tl-zone-line" x1={x(ei)} x2={plotW} y1={y(exitP)} y2={y(exitP)} />
            </g>
          )}

          {bars.map((b, i) => {
            const up = b.c >= b.o;
            const vh = ((b.v ?? 0) / vMax) * volH;
            return (
              <g key={b.t}>
                <rect className={up ? "tl-vol-up" : "tl-vol-dn"} x={x(i) - body / 2} width={body} y={plotH - vh} height={vh} />
                <line className="tl-wick" x1={x(i)} x2={x(i)} y1={y(b.h)} y2={y(b.l)} />
                <rect className={up ? "tl-up" : "tl-dn"} x={x(i) - body / 2} width={body} y={y(Math.max(b.o, b.c))} height={Math.max(1, Math.abs(y(b.o) - y(b.c)))} />
              </g>
            );
          })}

          <line className="tl-entry-line" x1={0} x2={x(ei)} y1={y(entryP)} y2={y(entryP)} />
          {stopLine !== undefined && (
            <g>
              <line className="tl-stop" x1={x(ei)} x2={Math.min(plotW, x(xi ?? ei) + 48)} y1={y(stopLine)} y2={y(stopLine)} />
              <text className="tl-stop-text" x={Math.min(plotW, x(xi ?? ei) + 48) - 2} y={y(stopLine) + (direction === "Long" ? 12 : -5)} textAnchor="end">
                RISK
              </text>
            </g>
          )}
          {arrow && (
            <g>
              <defs>
                <marker id="tl-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path className="tl-arrow" d="M0 0 10 5 0 10z" />
                </marker>
              </defs>
              <line className="tl-halo" {...arrow} />
              <line className="tl-path" {...arrow} markerEnd="url(#tl-arrow)" />
            </g>
          )}
          {to && !arrow && <circle className="tl-exit" cx={to.x} cy={to.y} r={3.5} />}
          <circle className="tl-dot" cx={from.x} cy={from.y} r={4.5} />

          <line className="tl-last-line" x1={0} x2={plotW} y1={y(last.c)} y2={y(last.c)} />
          <rect className={lastUp ? "tl-tag-up" : "tl-tag-dn"} x={plotW + 2} y={y(last.c) - 9} width={AXIS_R - 3} height={18} rx={3} />
          <text className="tl-tag-text" x={plotW + 8} y={y(last.c) + 3.5}>
            {fmtPrice(last.c)}
          </text>

          {hover && hb && (
            <g>
              <line className="tl-cross" x1={x(hover.i)} x2={x(hover.i)} y1={0} y2={plotH} />
              <line className="tl-cross" x1={0} x2={plotW} y1={hover.y} y2={hover.y} />
              {hover.y <= priceH && (
                <g>
                  <rect className="tl-tag-cross" x={plotW + 2} y={hover.y - 9} width={AXIS_R - 3} height={18} rx={3} />
                  <text className="tl-tag-text" x={plotW + 8} y={hover.y + 3.5}>
                    {fmtPrice(hi - ((hover.y - 6) / (priceH - 6)) * (hi - lo))}
                  </text>
                </g>
              )}
            </g>
          )}
        </svg>
      )}
      <div className="tl-legend">
        {hb ? `${clock.format(hb.t)} ET  O ${fmtPrice(hb.o)}  H ${fmtPrice(hb.h)}  L ${fmtPrice(hb.l)}  C ${fmtPrice(hb.c)}` : `${stepMin}m candles · New York time`}
      </div>
    </div>
  );
}
