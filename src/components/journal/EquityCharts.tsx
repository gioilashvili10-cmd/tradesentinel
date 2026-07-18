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
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Trade } from "@/lib/trades";
import { TrendingUp } from "lucide-react";

type Tab = "equity" | "winrate" | "daily";
type Range = "7D" | "30D" | "90D" | "1Y";

const RANGE_DAYS: Record<Range, number> = { "7D": 7, "30D": 30, "90D": 90, "1Y": 365 };

const PRIMARY = "var(--theme-ui-accent)";
const DESTRUCTIVE = "oklch(0.62 0.24 25)";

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

  const equityData = useMemo(() => {
    let eq = 0;
    return sorted.map((t, i) => {
      eq += t.returned;
      return { i: i + 1, date: shortDate(t.datetime), equity: +eq.toFixed(2) };
    });
  }, [sorted]);

  const winRateData = useMemo(() => {
    let w = 0, c = 0;
    return sorted
      .filter((t) => t.status !== "Break-Even")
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
    <Card className="border-border/60 bg-card/80 p-5 backdrop-blur">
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
              <AreaChart data={equityData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={equityData[equityData.length - 1]?.equity >= 0 ? PRIMARY : DESTRUCTIVE} stopOpacity={0.75} />
                    <stop offset="45%" stopColor={equityData[equityData.length - 1]?.equity >= 0 ? PRIMARY : DESTRUCTIVE} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={equityData[equityData.length - 1]?.equity >= 0 ? PRIMARY : DESTRUCTIVE} stopOpacity={0} />
                  </linearGradient>
                  <filter id="eqGlow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="3" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                <CartesianGrid stroke="oklch(0.28 0.005 240)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: "oklch(0.72 0.01 240)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "oklch(0.72 0.01 240)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip content={<DarkTooltip suffix="$" />} cursor={{ stroke: "rgba(var(--theme-ui-rgb),0.25)", strokeWidth: 1 }} />
                <Area
                  type="monotone"
                  dataKey="equity"
                  stroke={equityData[equityData.length - 1]?.equity >= 0 ? PRIMARY : DESTRUCTIVE}
                  strokeWidth={2.5}
                  fill="url(#eqGrad)"
                  filter="url(#eqGlow)"
                  activeDot={{ r: 5, fill: equityData[equityData.length - 1]?.equity >= 0 ? "var(--theme-ui-accent)" : "#ff3344", stroke: "#fff", strokeWidth: 1.5 }}
                />
              </AreaChart>
            ) : tab === "winrate" ? (
              <LineChart data={winRateData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="oklch(0.28 0.005 240)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: "oklch(0.72 0.01 240)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: "oklch(0.72 0.01 240)", fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip content={<DarkTooltip suffix="%" />} cursor={{ stroke: "rgba(var(--theme-ui-rgb),0.25)", strokeWidth: 1 }} />
                <Line type="monotone" dataKey="wr" stroke={PRIMARY} strokeWidth={2.5} dot={{ r: 2, fill: PRIMARY }} />
              </LineChart>
            ) : (
              <BarChart data={dailyData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="oklch(0.28 0.005 240)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: "oklch(0.72 0.01 240)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "oklch(0.72 0.01 240)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip content={<DarkTooltip suffix="$" />} cursor={{ fill: "rgba(var(--theme-ui-rgb),0.06)" }} />
                <Bar dataKey="pnl" radius={[3, 3, 0, 0]}>
                  {dailyData.map((d, i) => (
                    <Cell key={i} fill={d.pnl >= 0 ? PRIMARY : DESTRUCTIVE} />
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
        background: "rgba(13,15,14,0.92)",
        borderColor: pos ? "rgba(var(--theme-ui-rgb),0.35)" : "rgba(255,51,68,0.35)",
        boxShadow: pos ? "0 0 24px rgba(var(--theme-ui-rgb),0.15)" : "0 0 24px rgba(255,51,68,0.15)",
        animation: "page-fade-in 150ms ease-out both",
      }}
    >
      <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div
        className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${pos ? "text-primary" : "text-destructive"}`}
        style={{ textShadow: pos ? "0 0 10px rgba(var(--theme-ui-rgb),0.6)" : "0 0 10px rgba(255,51,68,0.55)" }}
      >
        {suffix === "$" ? `${v >= 0 ? "+" : ""}$${Number(v).toFixed(2)}` : `${v}%`}
      </div>
    </div>
  );
}
