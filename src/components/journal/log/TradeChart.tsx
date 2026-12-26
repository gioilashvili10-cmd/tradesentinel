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

/** A candle chart of the trade: the market around it, the two executions, the price travelled between them and the risk level. */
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

  let lo = Math.min(...bars.map((b) => b.l));
  let hi = Math.max(...bars.map((b) => b.h));
  // the risk level is shown when it is near the action; a very wide one would squash the candles
  const stopShown = stop !== undefined && stop > lo - (hi - lo) * 0.35 && stop < hi + (hi - lo) * 0.35 ? stop : undefined;
  if (stopShown !== undefined) {
    lo = Math.min(lo, stopShown);
    hi = Math.max(hi, stopShown);
  }
  const pad = Math.max((hi - lo) * 0.11, hi * 0.0001); // room for the execution labels
  lo -= pad;
  hi += pad;
  const y = (p: number) => 4 + ((hi - p) / (hi - lo)) * (plotH - 8);
  const slot = plotW / (bars.length + 4);
  const x = (i: number) => (i + 0.5) * slot;
  const body = Math.max(1, Math.min(12, slot * 0.68));
  const idx = (t: number) => {
    let i = 0;
    while (i < bars.length - 1 && bars[i + 1].t <= t) i++;
    return i;
  };
  const ei = idx(entryT);
  const xi = exitT === null ? null : idx(exitT);
  const entryP = entry ?? bars[ei].c;
  const exitP = exit ?? (xi === null ? undefined : bars[xi].c);

  const step = niceStep((hi - lo) / Math.max(3, Math.min(8, plotH / 52)));
  const ticks: number[] = [];
  for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) ticks.push(p);
  const every = Math.max(1, Math.ceil(68 / Math.max(slot, 0.001)));
  const times = bars.map((b, i) => ({ i, t: b.t })).filter(({ i }) => i % every === Math.floor(every / 2));
  const hb = hover ? bars[hover.i] : null;

  // the two executions: a marker on the exact price, its label below a buy and above a sell
  const long = direction === "Long";
  const fill = (side: "BUY" | "SELL", px: number, p: number) => {
    const buy = side === "BUY";
    const py = y(p);
    const text = `${side} ${fmtPrice(p).replace(/\.00$/, "")}`;
    const width = text.length * 6.1 + 12;
    const label = {
      x: Math.max(2, Math.min(plotW - width - 2, px - width / 2)),
      y: Math.max(2, Math.min(plotH - 18, buy ? py + 14 : py - 31)),
      width,
    };
    return { side, px, py, p, text, label, tri: `${px},${py} ${px - 6.5},${py + (buy ? 11 : -11)} ${px + 6.5},${py + (buy ? 11 : -11)}` };
  };
  const inFill = fill(long ? "BUY" : "SELL", x(ei), entryP);
  const outFill = exitP !== undefined && xi !== null ? fill(long ? "SELL" : "BUY", x(xi), exitP) : null;
  if (outFill) {
    const a = inFill.label;
    const b = outFill.label;
    if (a.x < b.x + b.width + 3 && b.x < a.x + a.width + 3 && Math.abs(a.y - b.y) < 19) {
      b.x = a.x + a.width + 4 + b.width <= plotW ? a.x + a.width + 4 : Math.max(2, a.x - b.width - 4);
    }
  }

  // entry and exit on the price axis, pushed apart when they are close
  const tags: Array<{ k: "in" | "out"; p: number; y: number }> = [{ k: "in", p: entryP, y: y(entryP) }];
  if (outFill) tags.push({ k: "out", p: outFill.p, y: outFill.py });
  if (tags.length === 2 && Math.abs(tags[0].y - tags[1].y) < 19) {
    const mid = (tags[0].y + tags[1].y) / 2;
    const up = tags[0].y <= tags[1].y ? 0 : 1;
    tags[up].y = mid - 9.5;
    tags[1 - up].y = mid + 9.5;
  }

  // the box of the trade: from the entry to the exit, in time and in price
  const span = outFill ? { x: inFill.px, w: Math.max(slot, outFill.px - inFill.px), y: Math.min(inFill.py, outFill.py), h: Math.max(1, Math.abs(outFill.py - inFill.py)) } : null;
  // a risk level sitting on the exit itself (stopped out) is already marked by the exit
  const stopLine = stopShown !== undefined && !(outFill && Math.abs(y(stopShown) - outFill.py) < 14) ? stopShown : undefined;
  const stopTo = Math.min(plotW, Math.max((span?.x ?? inFill.px) + (span?.w ?? 0), inFill.px + 56));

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
        <svg width={w} height={h} role="img" aria-label={`Price chart: ${inFill.text}${outFill ? `, ${outFill.text}` : ""}`}>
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
          {times.map(({ i, t }) => (
            <g key={t}>
              <line className="tl-grid" x1={x(i)} x2={x(i)} y1={0} y2={plotH} />
              <text className="tl-axis" x={x(i)} y={h - 7} textAnchor="middle">
                {clock.format(t)}
              </text>
            </g>
          ))}
          <text className="tl-axis" x={plotW + 8} y={h - 7}>
            ET
          </text>

          {span && <rect className="tl-box" x={span.x} y={span.y} width={span.w} height={span.h} />}

          {bars.map((b, i) => {
            const up = b.c >= b.o;
            return (
              <g key={b.t}>
                <line className="tl-wick" x1={x(i)} x2={x(i)} y1={y(b.h)} y2={y(b.l)} />
                <rect className={up ? "tl-up" : "tl-dn"} x={x(i) - body / 2} width={body} y={y(Math.max(b.o, b.c))} height={Math.max(1, Math.abs(y(b.o) - y(b.c)))} />
              </g>
            );
          })}

          <line className="tl-level" x1={inFill.px} x2={plotW} y1={inFill.py} y2={inFill.py} />
          {outFill && <line className="tl-level tl-level-out" x1={outFill.px} x2={plotW} y1={outFill.py} y2={outFill.py} />}
          {stopLine !== undefined && (
            <g>
              <line className="tl-stop" x1={inFill.px} x2={stopTo} y1={y(stopLine)} y2={y(stopLine)} />
              <text className="tl-stop-text" x={stopTo - 2} y={y(stopLine) + (long ? 11 : -5)} textAnchor="end">
                STOP
              </text>
            </g>
          )}
          {outFill && (
            <g>
              <line className="tl-halo" x1={inFill.px} y1={inFill.py} x2={outFill.px} y2={outFill.py} />
              <line className="tl-path" x1={inFill.px} y1={inFill.py} x2={outFill.px} y2={outFill.py} />
            </g>
          )}
          {[inFill, outFill].map(
            (f, i) =>
              f && (
                <g key={i} className="tl-fill" data-side={f.side}>
                  <polygon points={f.tri} />
                  <circle cx={f.px} cy={f.py} r={2} />
                  <rect x={f.label.x} y={f.label.y} width={f.label.width} height={17} rx={4.5} />
                  <text x={f.label.x + f.label.width / 2} y={f.label.y + 12} textAnchor="middle">
                    {f.text}
                  </text>
                </g>
              ),
          )}

          {tags.map((t) => (
            <g key={t.k}>
              <rect className={t.k === "in" ? "tl-tag-in" : "tl-tag-out"} x={plotW + 2} y={t.y - 9} width={AXIS_R - 3} height={18} rx={3} />
              <text className="tl-tag-text" x={plotW + 8} y={t.y + 3.5}>
                {fmtPrice(t.p)}
              </text>
            </g>
          ))}

          {hover && hb && (
            <g>
              <line className="tl-cross" x1={x(hover.i)} x2={x(hover.i)} y1={0} y2={plotH} />
              <line className="tl-cross" x1={0} x2={plotW} y1={hover.y} y2={hover.y} />
              <rect className="tl-tag-cross" x={plotW + 2} y={hover.y - 9} width={AXIS_R - 3} height={18} rx={3} />
              <text className="tl-tag-text" x={plotW + 8} y={hover.y + 3.5}>
                {fmtPrice(hi - ((hover.y - 4) / (plotH - 8)) * (hi - lo))}
              </text>
            </g>
          )}
        </svg>
      )}
      {hb && (
        <div className="tl-legend">
          {`${clock.format(hb.t)} ET · ${stepMin}m  O ${fmtPrice(hb.o)}  H ${fmtPrice(hb.h)}  L ${fmtPrice(hb.l)}  C ${fmtPrice(hb.c)}`}
        </div>
      )}
    </div>
  );
}
