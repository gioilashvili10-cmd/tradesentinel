import { useMemo } from "react";
import { ReplayChart, type ChartStyle, type Overlay as ChartOverlay } from "./ReplayChart";
import { baseIntervalMin, INSTRUMENTS, resample, type Bar } from "@/lib/backtest/core";
import { computeIndicators, type IndConfig } from "@/lib/backtest/indicators";

export function tfLabel(min: number) {
  if (min % 1440 === 0) return `${min / 1440}D`;
  if (min % 60 === 0) return `${min / 60}h`;
  return `${min}m`;
}

/** Another symbol locked to the main replay clock. */
export function ExtraChart({
  symbol, bars, nowT, tfMin, indsOn, style, syncCross, usedSymbols, mainSymbol, onSymbol,
}: {
  symbol: string;
  bars: Bar[] | null;
  nowT: number;
  tfMin: number;
  indsOn: IndConfig[];
  style: ChartStyle;
  syncCross: boolean;
  usedSymbols: string[];
  mainSymbol: string;
  onSymbol: (sym: string) => void;
}) {
  const inst = INSTRUMENTS.find((i) => i.symbol === symbol);
  const decimals = inst?.decimals ?? 2;
  const base = useMemo(() => (bars ? baseIntervalMin(bars) : 1), [bars]);
  const candles = useMemo(() => {
    if (!bars) return [];
    let lo = 0, hi = bars.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bars[mid].t <= nowT) lo = mid + 1;
      else hi = mid;
    }
    const shown = bars.slice(0, lo);
    return tfMin <= base ? shown : resample(shown, tfMin);
  }, [bars, nowT, tfMin, base]);
  const ind = useMemo(() => computeIndicators(candles, indsOn), [candles, indsOn]);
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

  return (
    <div className="bt-cell">
      <div className="bt-cell-head">
        <select value={symbol} onChange={(e) => onSymbol(e.target.value)} aria-label="Chart symbol" className="bt-sym">
          {INSTRUMENTS.filter((i) => i.symbol === symbol || (i.symbol !== mainSymbol && !usedSymbols.includes(i.symbol))).map((i) => (
            <option key={i.symbol} value={i.symbol}>{i.name}</option>
          ))}
        </select>
        <span className="bt-cell-tf">{tfLabel(tfMin)}</span>
        {last && <span className="metric-num bt-cell-px">{last.c.toFixed(decimals)}</span>}
      </div>
      {!bars ? (
        <div className="bt-loading">Loading {inst?.name ?? symbol}…</div>
      ) : (
        <ReplayChart candles={candles} decimals={decimals} lines={[]} overlays={overlays} panes={ind.panes} chartStyle={style} syncCross={syncCross} className="bt-chartfill text-foreground" />
      )}
    </div>
  );
}
