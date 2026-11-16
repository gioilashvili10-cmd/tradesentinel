import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { countsInRR, type Trade } from "@/lib/trades";

type Tab = "equity" | "winrate" | "daily";
type Range = "7D" | "30D" | "90D" | "1Y";

const RANGE_DAYS: Record<Range, number> = { "7D": 7, "30D": 30, "90D": 90, "1Y": 365 };

const PRIMARY = "var(--theme-ui-accent)";
/** Profit / loss colours: the user's Appearance colours (main accent for profit, loss colour for loss), same as the other dashboard charts. */
const POS = "var(--theme-ui-accent)";
const DESTRUCTIVE = "var(--theme-neg-accent)";
const TEXT = "var(--theme-text-accent)";
const MUTED_TEXT = "rgba(var(--theme-text-rgb), 0.65)";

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

  const eqAxis = useMemo(() => {
    const vals = equityData.map((d) => d.equity);
    const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const span = hi - lo || 1;
    const raw = span / 4, pow = 10 ** Math.floor(Math.log10(raw));
    const step = ([1, 2, 2.5, 5, 10].find((m) => m * pow >= raw) ?? 10) * pow;
    const min = Math.floor(lo / step) * step, max = Math.ceil(hi / step) * step;
    const ticks: number[] = [];
    for (let v = min; v <= max + step / 2; v += step) ticks.push(+v.toFixed(6));
    // where the zero line sits inside the plotted height (0 = top, 1 = bottom): the colour switches there
    const zero = max === min ? 1 : max / (max - min);
    // label each day once, on its first point
    const labelAt: number[] = [];
    equityData.forEach((d, k) => { if (k > 0 && (k === 1 || d.date !== equityData[k - 1].date)) labelAt.push(d.i); });
    const keep = Math.max(1, Math.ceil(labelAt.length / 6));
    const xticks = labelAt.filter((_, k) => k % keep === 0);
    return { min, max, ticks, zero: Math.max(0, Math.min(1, zero)), xticks };
  }, [equityData]);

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
    { key: "winrate", label: "Win rate" },
    { key: "daily", label: "Daily" },
  ];
  const ranges: Range[] = ["7D", "30D", "90D", "1Y"];

  const heroVal = tab === "equity" ? stats.net : tab === "daily" ? stats.avgDay : stats.wr;
  const heroPct = tab === "winrate";
  const heroTone = heroPct ? "gp-flat" : heroVal > 0 ? "neon-pos" : heroVal < 0 ? "neon-neg" : "gp-flat";
  const heroLabel = tab === "equity" ? "Net P/L" : tab === "daily" ? "Average per day" : "Win rate";
  const heroChip = tab === "equity" ? `${stats.trades} ${stats.trades === 1 ? "trade" : "trades"}` : tab === "daily" ? `${stats.green} green · ${stats.red} red` : `${stats.wins}W · ${stats.losses}L`;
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
          <span className="an-sub">Last {range === "1Y" ? "year" : range.replace("D", " days")}</span>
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
              {!heroPct && <span className="gp-cur">$</span>}
              {heroInt}
              <span className="gp-dec">.{heroDec}{heroPct ? "%" : ""}</span>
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

      <div className="an-plot">
        {sorted.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No trades in this range.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {tab === "equity" ? (
              <AreaChart data={equityData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="eqStroke" x1="0" y1="0" x2="0" y2="1">
                    <stop offset={eqAxis.zero} stopColor={POS} />
                    <stop offset={eqAxis.zero} stopColor={DESTRUCTIVE} />
                  </linearGradient>
                  <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={POS} stopOpacity={eqAxis.zero > 0 ? 0.26 : 0} />
                    <stop offset={eqAxis.zero} stopColor={POS} stopOpacity={0} />
                    <stop offset={eqAxis.zero} stopColor={DESTRUCTIVE} stopOpacity={0} />
                    <stop offset="100%" stopColor={DESTRUCTIVE} stopOpacity={eqAxis.zero < 1 ? 0.26 : 0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(var(--tint-rgb),0.055)" vertical={false} />
                <XAxis
                  dataKey="i" type="number" domain={[0, Math.max(1, equityData.length - 1)]} ticks={eqAxis.xticks}
                  tickFormatter={(v: number) => equityData[v]?.date ?? ""}
                  tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} padding={{ left: 6, right: 6 }}
                />
                <YAxis
                  domain={[eqAxis.min, eqAxis.max]} ticks={eqAxis.ticks} width={52} orientation="right"
                  tickFormatter={(v: number) => (v === 0 ? "0" : `${v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString()}`)}
                  tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false}
                />
                <ReferenceLine y={0} stroke="rgba(var(--tint-rgb),0.22)" strokeDasharray="2 6" />
                <Tooltip content={<DarkTooltip suffix="$" />} cursor={{ stroke: "rgba(var(--tint-rgb),0.25)", strokeWidth: 1, strokeDasharray: "3 3" }} />
                <Area type="monotone" dataKey="equity" baseValue={0} stroke="url(#eqStroke)" strokeWidth={2.2} fill="url(#eqGrad)" dot={false}
                  activeDot={{ r: 4.5, fill: "rgb(var(--bg-rgb))", stroke: TEXT, strokeWidth: 2 }} animationDuration={900} />
              </AreaChart>
            ) : tab === "winrate" ? (
              <LineChart data={winRateData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(var(--tint-rgb),0.055)" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={28} />
                <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} width={44} orientation="right" tickFormatter={(v: number) => `${v}%`} tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} />
                <ReferenceLine y={50} stroke="rgba(var(--tint-rgb),0.22)" strokeDasharray="2 6" />
                <Tooltip content={<DarkTooltip suffix="%" />} cursor={{ stroke: "rgba(var(--tint-rgb),0.25)", strokeWidth: 1, strokeDasharray: "3 3" }} />
                <Line type="monotone" dataKey="wr" stroke={PRIMARY} strokeWidth={2.2} dot={false} activeDot={{ r: 4.5, fill: "rgb(var(--bg-rgb))", stroke: TEXT, strokeWidth: 2 }} animationDuration={900} />
              </LineChart>
            ) : (
              <BarChart data={dailyData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="22%">
                <CartesianGrid stroke="rgba(var(--tint-rgb),0.055)" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={22} />
                <YAxis width={52} orientation="right" tickFormatter={(v: number) => (v === 0 ? "0" : `${v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString()}`)} tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} />
                <ReferenceLine y={0} stroke="rgba(var(--tint-rgb),0.22)" />
                <Tooltip content={<DarkTooltip suffix="$" />} cursor={{ fill: "rgba(var(--tint-rgb),0.04)" }} />
                <Bar dataKey="pnl" radius={[4, 4, 4, 4]} maxBarSize={26} animationDuration={800}>
                  {dailyData.map((d, i) => (
                    <Cell key={i} fill={d.pnl >= 0 ? POS : DESTRUCTIVE} fillOpacity={0.9} />
                  ))}
                </Bar>
              </BarChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}

// Recharts Cell shim
import { Cell } from "recharts";

function shortDate(s: string) {
  const d = new Date(s);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function DarkTooltip({ active, payload, label, suffix }: any) {
  if (!active || !payload?.length) return null;
  const v = payload[0].value;
  const pos = suffix === "$" ? v >= 0 : true;
  return (
    <div className="an-tip">
      <div className="an-tip-d">{payload[0]?.payload?.date ?? label}</div>
      <div className={`metric-num an-tip-v ${suffix === "$" ? (pos ? "neon-pos" : "neon-neg") : "gp-flat"}`}>
        {suffix === "$" ? `${v >= 0 ? "+" : "−"}$${Math.abs(Number(v)).toFixed(2)}` : `${v}%`}
      </div>
    </div>
  );
}
