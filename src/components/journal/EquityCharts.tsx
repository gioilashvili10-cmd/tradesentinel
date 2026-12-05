import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { countsInRR, type Trade } from "@/lib/trades";
import { monotonePath, useGrow, type Pt } from "@/lib/chart-path";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

type Tab = "equity" | "r" | "winrate" | "daily";
type Range = "7D" | "30D" | "90D" | "1Y" | "ALL";

const RANGE_DAYS: Record<Range, number> = { "7D": 7, "30D": 30, "90D": 90, "1Y": 365, ALL: 36500 };

export function EquityCharts({ trades }: { trades: Trade[] }) {
  const [tab, setTab] = useState<Tab>("equity");
  const [range, setRange] = useState<Range>("30D");

  const cutoff = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - RANGE_DAYS[range]);
    return d;
  }, [range]);

  const sorted = useMemo(
    () =>
      [...trades]
        .filter((t) => new Date(t.datetime) >= cutoff)
        .sort((a, b) => a.datetime.localeCompare(b.datetime)),
    [trades, cutoff],
  );

  // The curve starts at 0 before the first trade, so the first result is drawn as a move and not as a starting value.
  const equityData = useMemo(() => {
    let eq = 0;
    const pts = sorted.map((t, i) => {
      eq += t.returned;
      return { i: i + 1, date: shortDate(t.datetime), equity: +eq.toFixed(2) };
    });
    return pts.length ? [{ i: 0, date: pts[0].date, equity: 0 }, ...pts] : pts;
  }, [sorted]);

  // The same curve in R: every decided trade counts as its multiple of the amount risked.
  const rData = useMemo(() => {
    let r = 0;
    const pts = sorted
      .filter((t) => countsInRR(t.status) && t.risked > 0)
      .map((t, i) => {
        r += t.returned / t.risked;
        return { i: i + 1, date: shortDate(t.datetime), equity: +r.toFixed(2) };
      });
    return pts.length ? [{ i: 0, date: pts[0].date, equity: 0 }, ...pts] : pts;
  }, [sorted]);

  const winRateData = useMemo(() => {
    let w = 0, c = 0;
    return sorted
      .filter((t) => countsInRR(t.status))
      .map((t, i) => {
        c++;
        if (t.status === "Win") w++;
        return { i: i + 1, date: shortDate(t.datetime), wr: +((w / c) * 100).toFixed(1) };
      });
  }, [sorted]);

  const dailyData = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of sorted) {
      const k = t.datetime.slice(0, 10);
      m.set(k, (m.get(k) ?? 0) + t.returned);
    }
    return Array.from(m.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, pnl]) => ({ date: date.slice(5), pnl: +pnl.toFixed(2) }));
  }, [sorted]);

  const netR = rData.length ? rData[rData.length - 1].equity : 0;

  const stats = useMemo(() => {
    const closed = sorted.filter((t) => countsInRR(t.status));
    const wins = closed.filter((t) => t.status === "Win").length;
    const grossW = sorted.reduce((a, t) => a + (t.returned > 0 ? t.returned : 0), 0);
    const grossL = sorted.reduce((a, t) => a + (t.returned < 0 ? -t.returned : 0), 0);
    let peak = 0, dd = 0;
    for (const d of equityData) { peak = Math.max(peak, d.equity); dd = Math.min(dd, d.equity - peak); }
    const days = dailyData.map((d) => d.pnl);
    const net = equityData.length ? equityData[equityData.length - 1].equity : 0;
    return {
      net, trades: sorted.length, wins, losses: closed.length - wins,
      wr: closed.length ? (wins / closed.length) * 100 : 0,
      pf: grossL > 0 ? grossW / grossL : grossW > 0 ? Infinity : 0,
      dd,
      best: days.length ? Math.max(...days) : 0,
      worst: days.length ? Math.min(...days) : 0,
      avgDay: days.length ? days.reduce((x, y) => x + y, 0) / days.length : 0,
      green: days.filter((x) => x > 0).length,
      red: days.filter((x) => x < 0).length,
    };
  }, [sorted, equityData, dailyData]);

  const tabs: { key: Tab; label: string }[] = [
    { key: "equity", label: "Equity" },
    { key: "r", label: "R-Multiple" },
    { key: "winrate", label: "Win rate" },
    { key: "daily", label: "Daily" },
  ];
  const ranges: Range[] = ["7D", "30D", "90D", "1Y", "ALL"];

  const heroVal = tab === "equity" ? stats.net : tab === "r" ? netR : tab === "daily" ? stats.avgDay : stats.wr;
  const heroPct = tab === "winrate";
  const heroR = tab === "r";
  const heroTone = heroPct ? "gp-flat" : heroVal > 0 ? "neon-pos" : heroVal < 0 ? "neon-neg" : "gp-flat";
  const heroLabel = tab === "equity" ? "Net P/L" : tab === "r" ? "Net R" : tab === "daily" ? "Average per day" : "Win rate";
  const heroChip = tab === "r" ? `${Math.max(0, rData.length - 1)} ${rData.length === 2 ? "trade" : "trades"} in R` : tab === "equity" ? `${stats.trades} ${stats.trades === 1 ? "trade" : "trades"}` : tab === "daily" ? `${stats.green} green · ${stats.red} red` : `${stats.wins}W · ${stats.losses}L`;
  const hv = Math.abs(heroVal);
  const heroInt = Math.floor(heroPct ? hv : hv).toLocaleString("en-US");
  const heroDec = (heroPct ? hv : hv).toFixed(heroPct ? 1 : 2).split(".")[1];
  const sgn = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");
  const usd0 = (n: number) => `${sgn(n)}$${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  const idx = Math.max(0, tabs.findIndex((t) => t.key === tab));
  const ridx = Math.max(0, ranges.indexOf(range));

  return (
    <Card className="dashboard-widget an-card">
      <div className="an-head">
        <div className="an-title">
          <span className="an-eyebrow">Performance</span>
          <span className="an-sep" />
          <span className="an-sub">{range === "ALL" ? "All time" : range === "1Y" ? "Last year" : `Last ${range.replace("D", " days")}`}</span>
        </div>
        <div className="an-controls">
          <div className="an-seg" style={{ ["--n" as string]: tabs.length, ["--i" as string]: idx }} role="tablist" aria-label="Chart">
            <span className="an-seg-thumb" />
            {tabs.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className="an-seg-btn" onClick={() => setTab(t.key)}>{t.label}</button>
            ))}
          </div>
          <div className="an-seg an-seg-mono" style={{ ["--n" as string]: ranges.length, ["--i" as string]: ridx }} role="tablist" aria-label="Range">
            <span className="an-seg-thumb" />
            {ranges.map((r) => (
              <button key={r} type="button" role="tab" aria-selected={range === r} className="an-seg-btn" onClick={() => setRange(r)}>{r}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="an-body">
        <div className="an-hero">
          <span className="an-eyebrow an-eyebrow-lg">{heroLabel}</span>
          <div className="an-hero-row">
            <div className={`metric-num gp-hero-num an-hero-num ${heroTone}`}>
              {!heroPct && <span className="gp-sign">{sgn(heroVal)}</span>}
              {!heroPct && !heroR && <span className="gp-cur">$</span>}
              {heroInt}
              <span className="gp-dec">.{heroDec}{heroPct ? "%" : heroR ? "R" : ""}</span>
            </div>
            <span className="gp-chip gp-chip-flat">{heroChip}</span>
          </div>
        </div>
        <dl className="an-stats">
          <div><dt>Profit factor</dt><dd>{stats.pf === Infinity ? "∞" : stats.pf ? stats.pf.toFixed(2) : "—"}</dd></div>
          <div><dt>Max drawdown</dt><dd>{stats.dd < 0 ? usd0(stats.dd) : "—"}</dd></div>
          <div><dt>Best day</dt><dd className={stats.best > 0 ? "an-pos" : ""}>{stats.best > 0 ? usd0(stats.best) : "—"}</dd></div>
          <div><dt>Worst day</dt><dd className={stats.worst < 0 ? "an-neg" : ""}>{stats.worst < 0 ? usd0(stats.worst) : "—"}</dd></div>
        </dl>
      </div>

      <PerfPlot key={`${tab}-${range}`} tab={tab} sorted={sorted} equityData={equityData} rData={rData} winRateData={winRateData} dailyData={dailyData} />
    </Card>
  );
}

type Row = { i: number; date: string; equity: number };
type WrRow = { i: number; date: string; wr: number };
type DayRow = { date: string; pnl: number };

const H_MAIN = 232, TAPE = 30, PAD_L = 12, PAD_R = 56, PAD_T = 12, PAD_B = 22;

function niceAxis(lo: number, hi: number) {
  const span = hi - lo || 1;
  const raw = span / 4, pow = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * pow >= raw) ?? 10) * pow;
  const min = Math.floor(lo / step) * step, max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step / 2; v += step) ticks.push(+v.toFixed(6));
  return { min, max: max === min ? min + step : max, ticks };
}
const fmtTick = (v: number) => (v === 0 ? "0" : `${v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString("en-US")}`);
const fmtUsd = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtR = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(2)}R`;
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/**
 * One quiet chart: the curve, the stretch where you sit below your previous peak shaded faintly, and a tape of every
 * trade underneath that lines up with the curve. Win rate and daily results share the same frame.
 */
function PerfPlot({ tab, sorted, equityData, rData, winRateData, dailyData }: { tab: Tab; sorted: Trade[]; equityData: Row[]; rData: Row[]; winRateData: WrRow[]; dailyData: DayRow[] }) {
  const uid = useId().replace(/[:]/g, "");
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(760);
  const [hover, setHover] = useState<number | null>(null);
  const grow = useGrow(tab, 1000);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(260, Math.round(el.clientWidth))));
    ro.observe(el);
    setW(Math.max(260, Math.round(el.clientWidth)));
    return () => ro.disconnect();
  }, []);

  const isDaily = tab === "daily";
  const withTape = tab === "equity" && sorted.length > 0;
  const H = H_MAIN + (withTape ? TAPE : 0);
  const plotW = w - PAD_L - PAD_R;
  const plotH = H_MAIN - PAD_T - PAD_B;

  const m = useMemo(() => {
    const curve = tab === "r" ? rData : equityData;
    const vals: number[] = isDaily ? dailyData.map((d) => d.pnl) : tab === "equity" || tab === "r" ? curve.map((d) => d.equity) : winRateData.map((d) => d.wr);
    const labels: string[] = isDaily ? dailyData.map((d) => d.date) : tab === "equity" || tab === "r" ? curve.map((d) => d.date) : winRateData.map((d) => d.date);
    const n = vals.length;
    const ax = tab === "winrate" ? { min: 0, max: 100, ticks: [0, 50, 100] } : niceAxis(Math.min(0, ...vals), Math.max(0, ...vals));
    const base = tab === "winrate" ? 50 : 0;
    const y = (v: number) => PAD_T + ((ax.max - v) / (ax.max - ax.min)) * plotH;
    const x = isDaily
      ? (i: number) => PAD_L + ((i + 0.5) / Math.max(1, n)) * plotW
      : (i: number) => (n <= 1 ? PAD_L + plotW / 2 : PAD_L + (i / (n - 1)) * plotW);
    const pts: Pt[] = vals.map((v, i) => ({ x: x(i), y: y(v) }));
    const hwm: number[] = [];
    let peak = 0;
    vals.forEach((v) => { peak = Math.max(peak, v); hwm.push(peak); });
    const want = Math.min(5, n);
    const lab: { x: number; t: string }[] = [];
    for (let k = 0; k < want; k++) {
      const i = want === 1 ? 0 : Math.round((k / (want - 1)) * (n - 1));
      const t = labels[i];
      if (!t || lab.some((l) => l.t === t)) continue;
      lab.push({ x: x(i), t });
    }
    return { vals, n, ax, base, y, x, pts, hwm, lab };
  }, [tab, isDaily, equityData, rData, winRateData, dailyData, plotW, plotH]);

  if (sorted.length === 0 || m.n === 0) return <div className="pf-empty">No trades in this range.</div>;

  const { vals, n, ax, base, y, x, pts, hwm, lab } = m;
  const yb = y(base);
  const line = monotonePath(pts);
  const area = `${line}L${pts[n - 1].x},${yb}L${pts[0].x},${yb}Z`;
  const under = (tab === "equity" || tab === "r") && hwm.some((v, i) => vals[i] < v)
    ? `${monotonePath(hwm.map((v, i) => ({ x: x(i), y: y(v) })))}${monotonePath([...pts].reverse()).replace(/^M/, "L")}Z`
    : "";

  const onMove = (e: React.PointerEvent) => {
    if (!wrap.current) return;
    const px = e.clientX - wrap.current.getBoundingClientRect().left;
    const i = isDaily ? Math.floor(((px - PAD_L) / plotW) * n) : Math.round(((px - PAD_L) / plotW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  let read: React.ReactNode = null;
  if (hover != null) {
    if (tab === "equity") {
      const t = hover > 0 ? sorted[hover - 1] : null;
      const dd = vals[hover] - hwm[hover];
      read = (
        <>
          <span className="pf-dim">{t ? `#${hover} · ${fmtDay(t.datetime)}` : "Start"}</span>
          {t && <span className={t.returned >= 0 ? "an-pos" : "an-neg"}>{fmtUsd(t.returned)}</span>}
          <span className={`metric-num ${vals[hover] >= 0 ? "neon-pos" : "neon-neg"}`}>{fmtUsd(vals[hover])}</span>
          {dd < 0 && <span className="pf-dim">{fmtUsd(dd)} from peak</span>}
        </>
      );
    } else if (tab === "r") {
      const rt = sorted.filter((t) => countsInRR(t.status) && t.risked > 0)[hover - 1];
      const dd = vals[hover] - hwm[hover];
      read = (
        <>
          <span className="pf-dim">{rt ? `#${hover} · ${fmtDay(rt.datetime)}` : "Start"}</span>
          {rt && <span className={rt.returned >= 0 ? "an-pos" : "an-neg"}>{fmtR(rt.returned / rt.risked)}</span>}
          <span className={`metric-num ${vals[hover] >= 0 ? "neon-pos" : "neon-neg"}`}>{fmtR(vals[hover])}</span>
          {dd < 0 && <span className="pf-dim">{fmtR(dd)} from peak</span>}
        </>
      );
    } else if (tab === "winrate") {
      read = (<><span className="pf-dim">After {hover + 1} {hover === 0 ? "trade" : "trades"}</span><span className="metric-num gp-flat">{vals[hover].toFixed(1)}%</span></>);
    } else {
      read = (<><span className="pf-dim">{dailyData[hover].date}</span><span className={`metric-num ${vals[hover] >= 0 ? "neon-pos" : "neon-neg"}`}>{fmtUsd(vals[hover])}</span></>);
    }
  }

  const hx = hover != null ? x(hover) : 0;
  const maxAbs = Math.max(1, ...sorted.map((t) => Math.abs(t.returned)));
  const tapeMid = H_MAIN + TAPE / 2;
  const tw = Math.max(1.4, Math.min(4, (plotW / Math.max(1, sorted.length)) * 0.5));
  const tapePos: string[] = [], tapeNeg: string[] = [];
  if (withTape) {
    sorted.forEach((t, k) => {
      const hh = (2 + (Math.abs(t.returned) / maxAbs) * (TAPE / 2 - 4)) * grow;
      const xx = x(k + 1) - tw / 2;
      if (t.returned >= 0) tapePos.push(`M${xx.toFixed(1)},${(tapeMid - hh).toFixed(1)}h${tw.toFixed(1)}v${hh.toFixed(1)}h${(-tw).toFixed(1)}z`);
      else tapeNeg.push(`M${xx.toFixed(1)},${tapeMid.toFixed(1)}h${tw.toFixed(1)}v${hh.toFixed(1)}h${(-tw).toFixed(1)}z`);
    });
  }
  const bw = isDaily ? Math.max(3, Math.min(26, (plotW / Math.max(1, n)) * 0.6)) : 0;
  const cA = `${uid}a`, cB = `${uid}b`;
  const above = vals[n - 1] >= base;

  return (
    <div className="pf-wrap">
      <div className="pf-read" aria-live="polite">{read}</div>
      <div className="pf-plot" ref={wrap} onPointerMove={onMove} onPointerLeave={() => setHover(null)} style={{ height: H }}>
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} className="pf-svg">
          <defs>
            <clipPath id={cA}><rect x={0} y={0} width={w} height={yb} /></clipPath>
            <clipPath id={cB}><rect x={0} y={yb} width={w} height={Math.max(0, H_MAIN - yb)} /></clipPath>
            <linearGradient id={`${uid}fp`} x1="0" y1={PAD_T} x2="0" y2={yb} gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="rgb(var(--theme-metric-rgb))" stopOpacity="0.22" />
              <stop offset="1" stopColor="rgb(var(--theme-metric-rgb))" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}fn`} x1="0" y1={yb} x2="0" y2={H_MAIN - PAD_B} gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="rgb(var(--theme-neg-rgb))" stopOpacity="0" />
              <stop offset="1" stopColor="rgb(var(--theme-neg-rgb))" stopOpacity="0.22" />
            </linearGradient>
          </defs>

          {ax.ticks.map((tv) => (
            <g key={tv}>
              <line x1={PAD_L} x2={w - PAD_R + 6} y1={y(tv)} y2={y(tv)} className="pf-grid" />
              <text x={w - PAD_R + 14} y={y(tv)} className="pf-tick" dominantBaseline="central">{tab === "winrate" ? `${tv}%` : tab === "r" ? `${tv}R` : fmtTick(tv)}</text>
            </g>
          ))}
          <line x1={PAD_L} x2={w - PAD_R + 6} y1={yb} y2={yb} className="pf-zero" />
          {lab.map((l, k) => (<text key={l.t + l.x} x={l.x} y={H_MAIN - 4} className="pf-xt" textAnchor={k === 0 ? "start" : k === lab.length - 1 && lab.length > 2 ? "end" : "middle"}>{l.t}</text>))}

          {isDaily ? (
            <g>
              {dailyData.map((d, i) => {
                const hh = Math.max(2, Math.abs(y(d.pnl) - yb)) * grow;
                const up = d.pnl >= 0;
                return <rect key={d.date + i} x={x(i) - bw / 2} y={up ? yb - hh : yb} width={bw} height={hh} rx={Math.min(4, bw / 2)} className={up ? "pf-bar pf-bar-pos" : "pf-bar pf-bar-neg"} data-dim={(hover != null && hover !== i) || undefined} />;
              })}
            </g>
          ) : (
            <g>
              {under && <path d={under} className="pf-under" opacity={grow} />}
              <path d={area} fill={`url(#${uid}fp)`} clipPath={`url(#${cA})`} opacity={grow} />
              <path d={area} fill={`url(#${uid}fn)`} clipPath={`url(#${cB})`} opacity={grow} />
              <g clipPath={`url(#${cA})`}><path d={line} pathLength={1} className="pf-line pf-line-pos" strokeDasharray={`${grow} 1`} /></g>
              <g clipPath={`url(#${cB})`}><path d={line} pathLength={1} className="pf-line pf-line-neg" strokeDasharray={`${grow} 1`} /></g>
              {hover == null && <circle cx={pts[n - 1].x} cy={pts[n - 1].y} r={3.4} className={above ? "pf-head-pos" : "pf-head-neg"} opacity={grow} />}
            </g>
          )}

          {withTape && (
            <g>
              <line x1={PAD_L} x2={w - PAD_R + 6} y1={tapeMid} y2={tapeMid} className="pf-tape-axis" />
              <path d={tapePos.join("")} className="pf-tick-pos" />
              <path d={tapeNeg.join("")} className="pf-tick-neg" />
            </g>
          )}

          {hover != null && !isDaily && (
            <g pointerEvents="none">
              <line x1={hx} x2={hx} y1={PAD_T} y2={H - 2} className="pf-cross" />
              <circle cx={hx} cy={pts[hover].y} r={4.5} className="pf-dot" style={{ stroke: vals[hover] >= base ? "rgb(var(--theme-metric-rgb))" : "rgb(var(--theme-neg-rgb))" }} />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
