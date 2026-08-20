import { useEffect, useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "@/components/ui/card";
import { Activity } from "lucide-react";
import { fmtMoney } from "@/lib/format";
import type { Trade } from "@/lib/trades";
import {
  buildCompliance,
  loadDisciplineSettings,
  loadReviews,
  loadRules,
  onDisciplineChange,
} from "@/lib/discipline";

type Row = {
  label: string;
  index: number;
  equity: number;
  compliance: number;
  pnl: number;
  state: string;
  ticker: string;
};

const RANGES = [20, 50, 100] as const;

export function DisciplinePerformanceChart({ trades }: { trades: Trade[] }) {
  const [version, setVersion] = useState(0);
  const [range, setRange] = useState<(typeof RANGES)[number]>(50);
  useEffect(() => onDisciplineChange(() => setVersion((v) => v + 1)), []);

  const { rows, summary } = useMemo(() => {
    const rules = loadRules();
    const reviews = loadReviews();
    const { strictMode } = loadDisciplineSettings();
    const reviewed = buildCompliance(trades, reviews, rules, strictMode)
      .filter((c) => c.state !== "unreviewed")
      .sort(
        (a, b) =>
          new Date(a.trade.datetime).getTime() - new Date(b.trade.datetime).getTime(),
      )
      .slice(-range);

    let equity = 0;
    let followed = 0;
    let totalChecks = 0;
    const out: Row[] = reviewed.map((c, i) => {
      equity += c.trade.returned;
      followed += c.score.followed;
      totalChecks += c.score.total;
      return {
        label: new Date(c.trade.datetime).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        }),
        index: i + 1,
        equity: Number(equity.toFixed(2)),
        compliance: c.score.total ? Math.round((c.score.followed / c.score.total) * 100) : 0,
        pnl: c.trade.returned,
        state: c.state,
        ticker: c.trade.ticker,
      };
    });

    const clean = reviewed.filter((c) => c.state === "compliant");
    const broken = reviewed.filter((c) => c.state === "broken");
    const avg = (list: typeof reviewed) =>
      list.length ? list.reduce((s, c) => s + c.trade.returned, 0) / list.length : 0;

    return {
      rows: out,
      summary: {
        compliance: totalChecks ? Math.round((followed / totalChecks) * 100) : 0,
        net: equity,
        avgClean: avg(clean),
        avgBroken: avg(broken),
        cleanCount: clean.length,
        brokenCount: broken.length,
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trades, range, version]);

  return (
    <Card className="dsc-sheen relative border-border/60 bg-card/80 p-5 backdrop-blur">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-primary" />
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-foreground">
              Discipline Performance
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Cumulative P&amp;L of reviewed trades against your rule-follow rate.
            </p>
          </div>
        </div>
        <div className="inline-flex overflow-hidden rounded-lg border border-border/60 bg-background/50">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              aria-pressed={range === r}
              className={`px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                range === r
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Last {r}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/60 bg-background/40 p-8 text-center text-sm text-muted-foreground">
          Review a few trades against your checklist and your discipline curve appears here.
        </div>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Rule follow rate" value={`${summary.compliance}%`} tone="primary" />
            <Stat label="Net P&L (reviewed)" value={fmtMoney(summary.net)} tone={summary.net >= 0 ? "primary" : "danger"} />
            <Stat
              label={`Avg clean (${summary.cleanCount})`}
              value={fmtMoney(summary.avgClean)}
              tone={summary.avgClean >= 0 ? "primary" : "danger"}
            />
            <Stat
              label={`Avg broken (${summary.brokenCount})`}
              value={fmtMoney(summary.avgBroken)}
              tone={summary.avgBroken >= 0 ? "primary" : "danger"}
            />
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="dscEquity" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.35} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  stroke="hsl(var(--border))"
                  minTickGap={18}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  stroke="hsl(var(--border))"
                  width={54}
                  tickFormatter={(v: number) => fmtMoney(v, { signed: false })}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  stroke="hsl(var(--border))"
                  width={34}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                  labelFormatter={(_l: unknown, payload: readonly { payload?: Row }[]) => {
                    const p = payload?.[0]?.payload;
                    return p ? `${p.ticker} · ${p.label} · ${p.state}` : "";
                  }}
                  formatter={(value: unknown, name: unknown) => {
                    const n = Number(value);
                    if (name === "compliance") return [`${n}%`, "Rules followed"] as [string, string];
                    return [fmtMoney(n), "Cumulative P&L"] as [string, string];
                  }}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="equity"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  fill="url(#dscEquity)"
                  animationDuration={900}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="compliance"
                  stroke="hsl(var(--muted-foreground))"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  animationDuration={1100}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Card>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "primary" | "danger";
}) {
  return (
    <div className="dsc-lift rounded-xl border border-border/60 bg-background/40 px-3 py-2">
      <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p
        className={`metric-num mt-0.5 text-base ${
          tone === "primary" ? "text-primary" : "text-destructive"
        }`}
      >
        {value}
      </p>
    </div>
  );
}
