import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { useGlowK } from "@/lib/theme-preferences";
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
import { TrendingUp } from "lucide-react";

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
  const glowK = useGlowK();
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

  const tabs: { key: Tab; label: string }[] = [
    { key: "equity", label: "Equity Curve" },
    { key: "winrate", label: "Win Rate" },
    { key: "daily", label: "Daily P&L" },
  ];
  const ranges: Range[] = ["7D", "30D", "90D", "1Y"];

  return (
    <Card className="dashboard-widget p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-primary/40 bg-primary/10 text-primary">
            <TrendingUp className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-foreground">Performance Analytics</h3>
            <p className="text-[11px] text-muted-foreground">Live, scoped to {range}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-border/60 bg-background/60 p-1">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                  tab === t.key ? "bg-primary/15 text-primary" : "text-foreground/70 hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex rounded-md border border-border/60 bg-background/60 p-1">
            {ranges.map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`rounded px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  range === r ? "bg-primary/15 text-primary" : "text-foreground/70 hover:text-foreground"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="h-[300px] w-full rounded-lg border border-border/60 bg-background/40 p-2">
        {sorted.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            No trades in this range.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {tab === "equity" ? (
              <AreaChart data={equityData} margin={{ top: 10, right: 14, left: 0, bottom: 0 }}>
                <defs>
                  {/* line: green above the zero line, red below it, switching exactly at zero */}
                  <linearGradient id="eqStroke" x1="0" y1="0" x2="0" y2="1">
                    <stop offset={eqAxis.zero} stopColor={POS} />
                    <stop offset={eqAxis.zero} stopColor={DESTRUCTIVE} />
                  </linearGradient>
                  {/* fill: strongest next to the line's far end, fading to nothing at the zero line */}
                  <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={POS} stopOpacity={eqAxis.zero > 0 ? 0.42 : 0} />
                    <stop offset={eqAxis.zero} stopColor={POS} stopOpacity={0.02} />
                    <stop offset={eqAxis.zero} stopColor={DESTRUCTIVE} stopOpacity={0.02} />
                    <stop offset="100%" stopColor={DESTRUCTIVE} stopOpacity={eqAxis.zero < 1 ? 0.42 : 0} />
                  </linearGradient>
                  <filter id="eqGlow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="3" result="blur" />
                    <feComponentTransfer in="blur" result="blurS"><feFuncA type="linear" slope={glowK} /></feComponentTransfer>
                    <feMerge>
                      <feMergeNode in="blurS" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                <CartesianGrid stroke="rgba(var(--theme-ui-rgb),0.16)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="i" type="number" domain={[0, Math.max(1, equityData.length - 1)]} ticks={eqAxis.xticks}
                  tickFormatter={(v: number) => equityData[v]?.date ?? ""}
                  tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} padding={{ left: 6, right: 6 }}
                />
                <YAxis
                  domain={[eqAxis.min, eqAxis.max]} ticks={eqAxis.ticks} width={48}
                  tickFormatter={(v: number) => (v === 0 ? "0" : `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString()}`)}
                  tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false}
                />
                <ReferenceLine y={0} stroke="rgba(var(--theme-text-rgb),0.28)" />
                <Tooltip content={<DarkTooltip suffix="$" />} cursor={{ stroke: "rgba(var(--theme-ui-rgb),0.25)", strokeWidth: 1 }} />
                <Area
                  type="monotone"
                  dataKey="equity"
                  baseValue={0}
                  stroke="url(#eqStroke)"
                  strokeWidth={2.5}
                  fill="url(#eqGrad)"
                  filter="url(#eqGlow)"
                  dot={equityData.length <= 40 ? { r: 3, fill: "var(--bg-elev, #111)", stroke: "url(#eqStroke)", strokeWidth: 1.5 } : false}
                  activeDot={{ r: 5, fill: TEXT, stroke: "rgba(var(--theme-text-rgb),0.5)", strokeWidth: 1.5 }}
                />
              </AreaChart>
            ) : tab === "winrate" ? (
              <LineChart data={winRateData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(var(--theme-ui-rgb),0.22)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip content={<DarkTooltip suffix="%" />} cursor={{ stroke: "rgba(var(--theme-ui-rgb),0.25)", strokeWidth: 1 }} />
                <Line type="monotone" dataKey="wr" stroke={PRIMARY} strokeWidth={2.5} dot={{ r: 2, fill: PRIMARY }} />
              </LineChart>
            ) : (
              <BarChart data={dailyData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(var(--theme-ui-rgb),0.22)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: MUTED_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip content={<DarkTooltip suffix="$" />} cursor={{ fill: "rgba(var(--theme-ui-rgb),0.06)" }} />
                <Bar dataKey="pnl" radius={[3, 3, 0, 0]}>
                  {dailyData.map((d, i) => (
                    <Cell key={i} fill={d.pnl >= 0 ? POS : DESTRUCTIVE} />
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
    <div
      className="rounded-md border px-3 py-2 shadow-lg backdrop-blur-sm"
      style={{
        background: "rgba(var(--bg-rgb), 0.94)",
        borderColor: pos ? "rgba(var(--theme-ui-rgb),0.35)" : "rgba(var(--theme-neg-rgb),0.35)",
        boxShadow: pos ? "0 0 24px rgba(var(--theme-ui-rgb),calc(0.15*var(--glow)))" : "0 0 24px rgba(var(--theme-neg-rgb),calc(0.15*var(--glow)))",
        animation: "page-fade-in 150ms ease-out both",
      }}
    >
      <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{payload[0]?.payload?.date ?? label}</div>
      <div
        className={`metric-num mt-0.5 font-mono text-sm font-bold tabular-nums ${pos ? "neon-pos" : "neon-neg"}`}
      >
        {suffix === "$" ? `${v >= 0 ? "+" : ""}$${Number(v).toFixed(2)}` : `${v}%`}
      </div>
    </div>
  );
}
