import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { weekdayBreakdown, type WeekdayStat } from "@/lib/performance";
import type { Trade } from "@/lib/trades";

function fmt(n: number) {
  return `${n >= 0 ? "+" : "-"}$${Math.abs(n).toFixed(0)}`;
}

export function WeekdayBreakdown({ trades }: { trades: Trade[] }) {
  const data = useMemo(() => weekdayBreakdown(trades), [trades]);
  const withData = data.filter((d) => d.count > 0);
  const best: WeekdayStat | null = withData.length
    ? withData.reduce((a, b) => (b.netPnL > a.netPnL ? b : a))
    : null;
  const worst: WeekdayStat | null = withData.length
    ? withData.reduce((a, b) => (b.netPnL < a.netPnL ? b : a))
    : null;

  return (
    <Card className="border-border/60 bg-card/80 p-5 backdrop-blur">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold tracking-tight">Weekday Breakdown</h3>
          <p className="text-[11px] text-muted-foreground">Net P/L and win rate by day</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <DayBadge
            tone="best"
            label="Best Trading Day"
            day={best ? best.day : "—"}
            pnl={best ? fmt(best.netPnL) : ""}
          />
          <DayBadge
            tone="worst"
            label="Worst Trading Day"
            day={worst ? worst.day : "—"}
            pnl={worst ? fmt(worst.netPnL) : ""}
          />
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="h-[220px] rounded-lg border border-border/60 bg-background/40 p-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 10, right: 8, left: -8, bottom: 4 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="day" tick={{ fill: "#e2e8f0", fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} axisLine={false} tickLine={false} width={42} />
              <Tooltip
                contentStyle={{ background: "#0B0B0F", border: "1px solid rgba(0,255,102,0.3)", borderRadius: 8, fontSize: 12 }}
                cursor={{ fill: "rgba(0,255,102,0.06)" }}
                formatter={(v: number) => `$${v.toFixed(2)}`}
              />
              <Bar dataKey="netPnL" radius={[6, 6, 0, 0]}>
                {data.map((d, i) => (
                  <Cell key={i} fill={d.netPnL >= 0 ? "#00ff66" : "#ff3344"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="rounded-lg border border-border/60 bg-background/40 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Win Rate %</div>
          <div className="h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 12, right: 8, left: -16, bottom: 4 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="day" tick={{ fill: "#e2e8f0", fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: "#94a3b8", fontSize: 9 }} axisLine={false} tickLine={false} width={28} />
                <Tooltip
                  contentStyle={{ background: "#0B0B0F", border: "1px solid rgba(0,255,102,0.3)", borderRadius: 8, fontSize: 11 }}
                  formatter={(v: number) => `${v.toFixed(0)}%`}
                />
                <Line type="monotone" dataKey="winRate" stroke="#00ff66" strokeWidth={2} dot={{ r: 3, fill: "#00ff66" }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </Card>
  );
}

function DayBadge({ tone, label, day, pnl }: { tone: "best" | "worst"; label: string; day: string; pnl: string }) {
  const isBest = tone === "best";
  return (
    <div
      className={`flex items-center gap-2 rounded-md border px-3 py-1.5 ${
        isBest
          ? "border-primary/50 bg-primary/10 shadow-[0_0_18px_rgba(0,255,102,0.25)]"
          : "border-destructive/50 bg-destructive/10 shadow-[0_0_14px_rgba(255,51,68,0.25)]"
      }`}
    >
      {isBest ? <ArrowUpRight className="h-4 w-4 text-primary" /> : <ArrowDownRight className="h-4 w-4 text-destructive" />}
      <div>
        <div className={`text-[9px] font-semibold uppercase tracking-widest ${isBest ? "text-primary/80" : "text-destructive/80"}`}>{label}</div>
        <div className="text-sm font-bold text-foreground">
          {day} <span className="font-mono text-xs text-foreground/70">{pnl}</span>
        </div>
      </div>
    </div>
  );
}
