import { useMemo } from "react";
import { X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { ReplayChart, type ChartStyle, type Overlay as ChartOverlay } from "./ReplayChart";
import { baseIntervalMin, resample, type Bar } from "@/lib/backtest/core";
import { computeIndicators, type IndConfig } from "@/lib/backtest/indicators";

/** Read-only chart for another symbol, locked to the main replay clock. */
export function ExtraChart({
  name, bars, nowT, tfMin, decimals, inds, style, height, onRemove,
}: {
  name: string;
  bars: Bar[];
  nowT: number;
  tfMin: number;
  decimals: number;
  inds: IndConfig[];
  style: ChartStyle;
  height: string;
  onRemove: () => void;
}) {
  const base = useMemo(() => baseIntervalMin(bars), [bars]);
  const candles = useMemo(() => {
    // last bar revealed at the main chart's current time
    let lo = 0, hi = bars.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bars[mid].t <= nowT) lo = mid + 1;
      else hi = mid;
    }
    const shown = bars.slice(0, lo);
    return tfMin <= base ? shown : resample(shown, tfMin);
  }, [bars, nowT, tfMin, base]);
  const ind = useMemo(() => computeIndicators(candles, inds), [candles, inds]);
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
  const first = candles[Math.max(0, candles.length - 1 - 90)];
  const chg = last && first ? ((last.c - first.o) / first.o) * 100 : 0;

  return (
    <Card className="dashboard-widget min-w-0 overflow-hidden p-0">
      <div className="flex items-center gap-2.5 border-b border-white/[0.07] px-3 py-2">
        <div className="text-[13px] font-semibold">{name}</div>
        {last && <div className="metric-num text-[12.5px] tabular-nums">{last.c.toFixed(decimals)}</div>}
        {last && <div className="text-[11.5px] tabular-nums text-muted-foreground">{chg >= 0 ? "+" : ""}{chg.toFixed(2)}% · last 90 candles</div>}
        <button type="button" onClick={onRemove} aria-label={`Remove ${name} chart`} title="Remove chart" className="ml-auto rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div style={{ height, minHeight: 220 }}>
        <ReplayChart candles={candles} decimals={decimals} lines={[]} overlays={overlays} panes={ind.panes} chartStyle={style} className="h-full w-full text-foreground" />
      </div>
    </Card>
  );
}
