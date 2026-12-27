import { forwardRef, useMemo, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronUp, Eye, EyeOff, Settings2, X } from "lucide-react";
import { ReplayChart, type ChartHandle, type ChartLine, type ExecMark, type ChartStyle, type DrawKind, type Drawing, type Overlay as ChartOverlay } from "./ReplayChart";
import { anchorOf, baseIntervalMin, candlesAt, joinPast, resample, tierCandles, type Bar, type Tier } from "@/lib/backtest/core";
import { computeFigures, computeIndicators, indicatorName, scriptNeeds, type IndConfig } from "@/lib/backtest/indicators";
import { SCRIPTS, isScriptKind } from "@/lib/backtest/scripts";
import { defaultsOf } from "@/lib/backtest/scripts/types";

export function tfLabel(min: number) {
  if (min < 1) return `${Math.round(min * 60)}s`;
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
  /** Earlier candles of the base size (fetched on demand when scrolling back), ending where `bars` begin. */
  back?: Bar[];
  /** Shown while earlier candles are being fetched. */
  loadingBack?: boolean;
  /** Scrolled back to the oldest loaded candle on a candle size the coarse history can't build. */
  onNeedBack?: (symbol: string, tfMin: number) => void;
  /** Replay clock: only bars at or before this time are shown. */
  nowT: number;
  tfMin: number;
  inds: IndConfig[];
  onInds?: (next: IndConfig[]) => void;
  onEditInd?: (id: string) => void;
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
  home?: { from: number; to: number } | null;
  pageScroll?: boolean;
  onHoverBar?: (bar: Bar | null) => void;
}

/** One chart of the workspace: any symbol / timeframe, locked to the shared replay clock. */
export const ChartPane = forwardRef<ChartHandle, Props>(function ChartPane(p, ref) {
  const { bars, nowT, tfMin } = p;
  const [legendOpen, setLegendOpen] = useState(true);
  // a hidden indicator keeps its legend row but is not drawn or calculated
  const effInds = useMemo(() => p.inds.map((i) => (i.hide ? { ...i, on: false } : i)), [p.inds]);
  const anchor = useMemo(() => anchorOf(p.symbol ?? ""), [p.symbol]);
  const base = useMemo(() => (bars ? baseIntervalMin(bars) : 1), [bars]);
  // the whole history resampled once; each step only rebuilds the candle that is still forming
  const full = useMemo(() => (bars && tfMin > base ? resample(bars, tfMin, anchor) : null), [bars, tfMin, base, anchor]);
  // earlier years (coarse tiers) are built once per candle size and never change while replaying
  const back = p.back;
  const tiersCut = useMemo(() => {
    if (!p.hist || !back?.length) return p.hist;
    const b0 = back[0].t;
    return p.hist.map((t) => ({ res: t.res, bars: t.bars.filter((b) => b.t + t.res * 60_000 <= b0) }));
  }, [p.hist, back]);
  const past0 = useMemo(() => tierCandles(tiersCut, tfMin, anchor), [tiersCut, tfMin, anchor]);
  // candles fetched while scrolling back: built once per candle size, they sit between the coarse years and the replay candles
  const backC = useMemo(() => (back?.length ? (tfMin > baseIntervalMin(back) ? resample(back, tfMin, anchor) : back) : []), [back, tfMin, anchor]);
  const past = useMemo(() => joinPast(past0, backC), [past0, backC]);
  const fine = useMemo(() => (bars ? candlesAt(bars, full, nowT, tfMin, anchor) : []), [bars, nowT, tfMin, full, anchor]);
  const candles = useMemo(() => joinPast(past, fine), [past, fine]);
  // hourly / daily history can build this candle size: nothing more to fetch (otherwise older 1-minute candles are fetched on demand)
  const needsBack = !!p.onNeedBack && tfMin % 60 !== 0;
  const reachStart = useMemo(() => (needsBack ? () => p.onNeedBack?.(p.symbol ?? "", tfMin) : undefined), [needsBack, p.onNeedBack, p.symbol, tfMin]); // eslint-disable-line react-hooks/exhaustive-deps
  const ind = useMemo(() => computeIndicators(candles, effInds, anchor), [candles, effInds, anchor]);
  // other loaded instruments, resampled once per interval, cut at the replay clock
  const needs = useMemo(() => scriptNeeds(effInds), [effInds]);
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
    if (!effInds.some((i) => i.on && isScriptKind(i.kind))) return undefined;
    return computeFigures(effInds, {
      candles, tfMin, symbol: p.symbol ?? "", decimals: p.decimals,
      getCandles: (sy) => { const c = compFull[sy]; return c ? candlesAt(c.bars, c.full, nowT, tfMin, anchorOf(sy)) : null; },
    });
  }, [candles, effInds, compFull, nowT, tfMin, p.symbol, p.decimals]);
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
  const bgM = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})(?:[0-9a-f]{2})?$/i.exec((p.style?.bg || "").trim());
  const lightBg = bgM ? (0.2126 * parseInt(bgM[1], 16) + 0.7152 * parseInt(bgM[2], 16) + 0.0722 * parseInt(bgM[3], 16)) / 255 > 0.55 : false;
  const headColor = p.style?.textColor || (lightBg ? "#26262c" : undefined);

  return (
    <div
      onPointerDownCapture={p.onActivate}
      style={{ position: "relative", flex: 1, minWidth: 0, minHeight: 0, overflow: "hidden", background: p.style?.bg || "rgba(8,8,10,.6)", boxShadow: p.multi && p.active ? "inset 0 0 0 1px rgba(255,255,255,.32)" : "none" }}
    >
      <div className="bt-name" style={{ position: "absolute", left: 12, top: 8, zIndex: 2, pointerEvents: "none", display: "flex", gap: 8, alignItems: "baseline", fontSize: "0.75rem", color: headColor, textShadow: lightBg ? "0 1px 3px rgba(255,255,255,.85)" : "0 1px 4px #000", whiteSpace: "nowrap", maxWidth: "calc(100% - 6rem)", overflow: "hidden" }}>
        <span style={{ fontWeight: 600, flexShrink: 0 }}>{p.name}</span>
        <span style={{ opacity: 0.6, flexShrink: 0 }}>{tfLabel(tfMin)}</span>
      </div>
      {(() => {
        const rows = p.inds.filter((i) => i.on);
        if (!rows.length || !bars) return null;
        const mut = lightBg ? "#1c1c22" : "#f1f1f3";
        const set = (id: string, patch: Partial<IndConfig>) => p.onInds?.(p.inds.map((x) => (x.id === id ? { ...x, ...patch } : x)));
        const ib: CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, borderRadius: 6, border: 0, background: lightBg ? "rgba(20,20,24,.08)" : "rgba(255,255,255,.12)", color: "inherit", cursor: "pointer", padding: 0 };
        return (
          <div onPointerDown={(e) => e.stopPropagation()} style={{ position: "absolute", left: 10, top: 34, zIndex: 3, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 1, color: headColor, fontSize: "0.78125rem", maxWidth: "calc(100% - 6.25rem)" }}>
            {legendOpen && rows.map((c) => (
              <div key={c.id} className="bt-leg-row" style={{ display: "flex", alignItems: "center", gap: 6, padding: "1px 0.25rem 1px 0.375rem", borderRadius: 8, opacity: c.hide ? 0.5 : 1 }}>
                <span style={{ width: 8, height: 8, borderRadius: 99, background: c.color, flexShrink: 0 }} />
                <span style={{ fontWeight: 500, whiteSpace: "nowrap", textShadow: lightBg ? "0 1px 3px rgba(255,255,255,.85)" : "0 1px 4px #000" }}>{indicatorName(c)}</span>
                {(() => {
                  // an enabled script that draws nothing on this timeframe says why, instead of looking broken
                  if (c.hide || !isScriptKind(c.kind)) return null;
                  const def = SCRIPTS[c.kind];
                  const lim = def.maxTf?.({ ...defaultsOf(def.schema), ...(c.opts ?? {}) });
                  if (lim == null || tfMin <= lim) return null;
                  return <span title="Change the chart timeframe or this indicator's settings" style={{ fontSize: "0.6875rem", opacity: 0.7, whiteSpace: "nowrap" }}>{lim > 0 ? `not shown above ${tfLabel(lim)}` : "nothing selected"}</span>;
                })()}
                <span className="bt-leg-ctl" style={{ display: "inline-flex", alignItems: "center", gap: 0, color: mut }}>
                  <button type="button" style={ib} aria-label={c.hide ? "Show" : "Hide"} title={c.hide ? "Show" : "Hide"} onClick={() => set(c.id, { hide: !c.hide })}>{c.hide ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                  <button type="button" style={ib} aria-label="Settings" title="Settings" onClick={() => p.onEditInd?.(c.id)}><Settings2 size={15} /></button>
                  <button type="button" style={ib} aria-label="Remove" title="Remove" onClick={() => set(c.id, { on: false, hide: false })}><X size={15} /></button>
                </span>
              </div>
            ))}
            <button type="button" onClick={() => setLegendOpen((v) => !v)} aria-label={legendOpen ? "Collapse indicators" : "Show indicators"} title={legendOpen ? "Collapse" : `${rows.length} indicators`}
              style={{ display: "inline-flex", alignItems: "center", gap: 4, height: 22, padding: "0 0.4375rem", marginTop: 2, borderRadius: 7, border: `1px solid ${lightBg ? "rgba(0,0,0,.14)" : "rgba(255,255,255,.16)"}`, background: lightBg ? "rgba(255,255,255,.7)" : "rgba(20,20,24,.6)", color: headColor, cursor: "pointer", fontSize: "0.6875rem" }}>
              {legendOpen ? <ChevronUp size={13} /> : <><ChevronDown size={13} />{rows.length}</>}
            </button>
          </div>
        );
      })()}
      {p.loadingBack && (
        <div style={{ position: "absolute", left: 12, bottom: 34, zIndex: 3, pointerEvents: "none", padding: "0.1875rem 0.5625rem", borderRadius: 99, fontSize: "0.6875rem", color: headColor ?? "#e8e8ec", background: lightBg ? "rgba(255,255,255,.75)" : "rgba(14,14,18,.72)", border: `1px solid ${lightBg ? "rgba(0,0,0,.12)" : "rgba(255,255,255,.14)"}` }}>Loading earlier candles…</div>
      )}
      {!bars ? (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.8125rem", opacity: 0.6 }}>Loading {p.name}…</div>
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
          onReachStart={reachStart}
          onLineDrag={p.onLineDrag}
          onLineDrop={p.onLineDrop}
          onLineClose={p.onLineClose}
          magnet={p.magnet}
          locked={p.locked}
          hidden={p.hidden}
          onContext={p.onContext}
          home={p.home}
          pageScroll={p.pageScroll}
          onHoverBar={p.onHoverBar ? (i) => p.onHoverBar?.(i === null ? null : (candles[i] ?? null)) : undefined}
          className="text-foreground"
          fill
        />
        </div>
      )}
    </div>
  );
});
