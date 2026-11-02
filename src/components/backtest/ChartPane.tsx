import { forwardRef, useMemo } from "react";
import { ReplayChart, type ChartHandle, type ChartLine, type ExecMark, type ChartStyle, type DrawKind, type Drawing, type Overlay as ChartOverlay } from "./ReplayChart";
import { anchorOf, baseIntervalMin, candlesAt, joinPast, resample, tierCandles, type Bar, type Tier } from "@/lib/backtest/core";
import { computeFigures, computeIndicators, scriptNeeds, type IndConfig } from "@/lib/backtest/indicators";
import { isScriptKind } from "@/lib/backtest/scripts";

export function tfLabel(min: number) {
  if (min % 43200 === 0) return `${min / 43200}M`;
  if (min % 10080 === 0) return `${min / 10080}W`;
  if (min % 1440 === 0) return `${min / 1440}D`;
  if (min % 60 === 0) return `${min / 60}h`;
  return `${min}m`;
}

interface Props {
  name: string;
  decimals: number;
  /** Full base-interval history for this symbol; null while loading. */
  bars: Bar[] | null;
  /** Coarser history that comes before `bars` (hourly / daily candles of earlier years), for bigger candle sizes. */
  hist?: Tier[];
  /** Replay clock: only bars at or before this time are shown. */
  nowT: number;
  tfMin: number;
  inds: IndConfig[];
  style: ChartStyle;
  active: boolean;
  multi: boolean;
  syncCross: boolean;
  tool: DrawKind | null;
  drawings: Drawing[];
  lines: ChartLine[];
  marks?: ExecMark[];
  /** All loaded instruments (chart + extras) for indicators that compare markets. */
  companions?: Record<string, Bar[]>;
  symbol?: string;
  onActivate: () => void;
  onDrawings: (next: Drawing[]) => void;
  onToolDone: () => void;
  onSelect: (id: string | null) => void;
  onLineDrag?: (id: string, price: number) => void;
  onLineDrop?: (id: string, price: number) => void;
  onLineClose?: (id: string) => void;
  magnet?: boolean;
  locked?: boolean;
  hidden?: boolean;
  onContext: (x: number, y: number, price: number, drawingId?: string) => void;
}

/** One chart of the workspace: any symbol / timeframe, locked to the shared replay clock. */
export const ChartPane = forwardRef<ChartHandle, Props>(function ChartPane(p, ref) {
  const { bars, nowT, tfMin } = p;
  const anchor = useMemo(() => anchorOf(p.symbol ?? ""), [p.symbol]);
  const base = useMemo(() => (bars ? baseIntervalMin(bars) : 1), [bars]);
  // the whole history resampled once; each step only rebuilds the candle that is still forming
  const full = useMemo(() => (bars && tfMin > base ? resample(bars, tfMin, anchor) : null), [bars, tfMin, base, anchor]);
  // earlier years (coarse tiers) are built once per candle size and never change while replaying
  const past = useMemo(() => tierCandles(p.hist, tfMin, anchor), [p.hist, tfMin, anchor]);
  const fine = useMemo(() => (bars ? candlesAt(bars, full, nowT, tfMin, anchor) : []), [bars, nowT, tfMin, full, anchor]);
  const candles = useMemo(() => joinPast(past, fine), [past, fine]);
  const ind = useMemo(() => computeIndicators(candles, p.inds), [candles, p.inds]);
  // other loaded instruments, resampled once per interval, cut at the replay clock
  const needs = useMemo(() => scriptNeeds(p.inds), [p.inds]);
  const compFull = useMemo(() => {
    const m: Record<string, { bars: Bar[]; full: Bar[] | null }> = {};
    for (const sy of needs) {
      const b = p.companions?.[sy];
      if (!b || b.length === 0 || sy === p.symbol) continue;
      const bs = baseIntervalMin(b);
      m[sy] = { bars: b, full: tfMin > bs ? resample(b, tfMin, anchorOf(sy)) : null };
    }
    return m;
  }, [needs, p.companions, p.symbol, tfMin]);
  const figures = useMemo(() => {
    if (!p.inds.some((i) => i.on && isScriptKind(i.kind))) return undefined;
    return computeFigures(p.inds, {
      candles, tfMin, symbol: p.symbol ?? "", decimals: p.decimals,
      getCandles: (sy) => { const c = compFull[sy]; return c ? candlesAt(c.bars, c.full, nowT, tfMin, anchorOf(sy)) : null; },
    });
  }, [candles, p.inds, compFull, nowT, tfMin, p.symbol, p.decimals]);
  const overlays: ChartOverlay[] = useMemo(() => {
    const out: ChartOverlay[] = [];
    for (const o of ind.overlays) {
      if (o.type === "line") out.push({ id: o.id, color: o.color, values: o.values });
      else {
        out.push({ id: o.id + "u", color: o.color, values: o.upper, faint: true });
        out.push({ id: o.id + "l", color: o.color, values: o.lower, faint: true });
        out.push({ id: o.id + "m", color: o.color, values: o.mid, dashed: true });
      }
    }
    return out;
  }, [ind]);
  const last = candles[candles.length - 1];
  const bgM = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec((p.style?.bg || "").trim());
  const lightBg = bgM ? (0.2126 * parseInt(bgM[1], 16) + 0.7152 * parseInt(bgM[2], 16) + 0.0722 * parseInt(bgM[3], 16)) / 255 > 0.55 : false;
  const headColor = p.style?.textColor || (lightBg ? "#26262c" : undefined);
  const up = last ? last.c >= last.o : true;

  return (
    <div
      onPointerDownCapture={p.onActivate}
      style={{ position: "relative", flex: 1, minWidth: 0, minHeight: 0, overflow: "hidden", background: p.style?.bg || "rgba(8,8,10,.6)", boxShadow: p.multi && p.active ? "inset 0 0 0 1px rgba(255,255,255,.32)" : "none" }}
    >
      <div style={{ position: "absolute", left: 12, top: 8, zIndex: 2, pointerEvents: "none", display: "flex", gap: 8, alignItems: "baseline", fontSize: 12, color: headColor, textShadow: lightBg ? "0 1px 3px rgba(255,255,255,.85)" : "0 1px 4px #000", whiteSpace: "nowrap", maxWidth: "calc(100% - 96px)", overflow: "hidden" }}>
        <span style={{ fontWeight: 600, flexShrink: 0 }}>{p.name}</span>
        <span style={{ opacity: 0.6, flexShrink: 0 }}>{tfLabel(tfMin)}</span>
        {last && (
          <span className="metric-num" style={{ fontVariantNumeric: "tabular-nums", opacity: 0.85 }}>
            O {last.o.toFixed(p.decimals)} H {last.h.toFixed(p.decimals)} L {last.l.toFixed(p.decimals)} C {last.c.toFixed(p.decimals)}
            <span style={{ marginLeft: 6, color: up ? "var(--theme-metric-accent)" : "var(--theme-neg-accent)" }}>{up ? "▲" : "▼"}</span>
          </span>
        )}
      </div>
      {!bars ? (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, opacity: 0.6 }}>Loading {p.name}…</div>
      ) : (
        <div style={{ position: "absolute", inset: 0 }}>
        <ReplayChart
          ref={ref}
          candles={candles}
          decimals={p.decimals}
          lines={p.lines}
          marks={p.marks}
          figures={figures}
          overlays={overlays}
          panes={ind.panes}
          chartStyle={p.style}
          watermarkText={`${p.name} · ${tfLabel(tfMin)}`}
          tfMin={tfMin}
          syncCross={p.syncCross}
          tool={p.active ? p.tool : null}
          drawings={p.drawings}
          onDrawings={p.onDrawings}
          onToolDone={p.onToolDone}
          onSelect={p.onSelect}
          onLineDrag={p.onLineDrag}
          onLineDrop={p.onLineDrop}
          onLineClose={p.onLineClose}
          magnet={p.magnet}
          locked={p.locked}
          hidden={p.hidden}
          onContext={p.onContext}
          className="text-foreground"
          fill
        />
        </div>
      )}
    </div>
  );
});
