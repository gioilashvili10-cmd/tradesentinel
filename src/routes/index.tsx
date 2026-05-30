import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { MetricCard } from "@/components/journal/MetricCard";
import { TradesTable } from "@/components/journal/TradesTable";
import { PerformanceScore } from "@/components/journal/PerformanceScore";
import { EquityCharts } from "@/components/journal/EquityCharts";
import { TraderRank } from "@/components/TraderRank";
import { GroupPnLCard } from "@/components/dashboard/GroupPnLCard";
import { TradingGoalsCard } from "@/components/dashboard/TradingGoalsCard";
import { WeekdayBreakdown } from "@/components/dashboard/WeekdayBreakdown";
import { WelcomeHeader } from "@/components/dashboard/WelcomeHeader";
import {
  computeMetrics,
  computeSessionStats,
  loadTrades,
  saveTrades,
  type Trade,
} from "@/lib/trades";
import { avgHoldMinutes, formatHoldMinutes, rrRealizationScore } from "@/lib/performance";
import { getSession } from "@/lib/auth";
import {
  Activity, ArrowDownRight, ArrowUpRight, Clock, Percent, Scale, Target, Timer, Wallet,
} from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard — Trade Sentinel" },
      { name: "description", content: "Institutional trading analytics dashboard." },
    ],
  }),
  component: Index,
});

function fmtMoney(n: number) {
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

function Index() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [fullName, setFullName] = useState("Trader");

  useEffect(() => {
    setTrades(loadTrades());
    setHydrated(true);
    setFullName(getSession()?.fullName ?? "Trader");
    const sync = () => setTrades(loadTrades());
    window.addEventListener("ts-trades-change", sync);
    window.addEventListener("ts-accounts-change", sync);
    return () => {
      window.removeEventListener("ts-trades-change", sync);
      window.removeEventListener("ts-accounts-change", sync);
    };
  }, []);

  useEffect(() => { if (hydrated) saveTrades(trades); }, [trades, hydrated]);

  const m = useMemo(() => computeMetrics(trades), [trades]);
  const sessionStats = useMemo(() => computeSessionStats(trades), [trades]);
  const avgWinHold = useMemo(() => avgHoldMinutes(trades, "Win"), [trades]);
  const avgLossHold = useMemo(() => avgHoldMinutes(trades, "Loss"), [trades]);
  const rrScore = useMemo(() => rrRealizationScore(trades), [trades]);

  const sorted = useMemo(
    () => [...trades].sort((a, b) => b.datetime.localeCompare(a.datetime)),
    [trades],
  );

  return (
    <div className="relative w-full overflow-x-hidden">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-50"
        style={{ background: "radial-gradient(ellipse 60% 60% at 50% 0%, rgba(0,255,102,0.10), transparent 70%)" }}
      />

      <div className="relative mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <WelcomeHeader fullName={fullName} />
          <TraderRank total={m.total} name={fullName} />
        </div>

        <section className="mb-6">
          <GroupPnLCard />
        </section>

        <section aria-label="Analytics">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            Performance Overview
          </h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <MetricCard label="Win Rate" value={`${m.winRate.toFixed(1)}%`} sub={`${m.wins}W · ${m.losses}L`} tone="accent" icon={<Percent className="h-4 w-4" />} />
            <MetricCard label="Net P/L" value={fmtMoney(m.netPnL)} sub="All-time" tone={m.netPnL >= 0 ? "positive" : "negative"} icon={<Wallet className="h-4 w-4" />} />
            <MetricCard label="Max Win" value={fmtMoney(m.maxWin)} sub="Biggest gain" tone="positive" icon={<ArrowUpRight className="h-4 w-4" />} />
            <MetricCard label="Max Loss" value={fmtMoney(m.maxLoss)} sub="Biggest drawdown" tone="negative" icon={<ArrowDownRight className="h-4 w-4" />} />
            <MetricCard label="Avg R:R" value={`${m.avgRR.toFixed(2)}R`} sub="Closed trades" icon={<Scale className="h-4 w-4" />} />
            <MetricCard label="Executed" value={m.total} sub="Total trades" icon={<Activity className="h-4 w-4" />} />
          </div>
        </section>

        <section className="mt-6">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            Institutional Analytics
          </h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <MetricCard
              label="Avg Win Hold Time"
              value={formatHoldMinutes(avgWinHold)}
              sub="Across winning trades"
              tone="positive"
              icon={<Clock className="h-4 w-4" />}
            />
            <MetricCard
              label="Avg Loss Hold Time"
              value={formatHoldMinutes(avgLossHold)}
              sub="Across losing trades"
              tone="negative"
              icon={<Timer className="h-4 w-4" />}
            />
            <MetricCard
              label="RR Realization Score"
              value={`${rrScore.toFixed(0)}%`}
              sub={rrScore >= 100 ? "Letting winners run" : "Cutting too early"}
              tone={rrScore >= 100 ? "positive" : "accent"}
              icon={<Target className="h-4 w-4" />}
            />
          </div>
        </section>

        <section className="mt-6">
          <WeekdayBreakdown trades={trades} />
        </section>

        <section className="mt-6">
          <EquityCharts trades={trades} />
        </section>

        <section className="mt-6 grid gap-4 lg:grid-cols-[1fr_360px]">
          <PerformanceScore trades={trades} />
          <div className="space-y-4">
            <TradingGoalsCard />
            <Card className="border-border/60 bg-card/80 p-5 backdrop-blur">
              <h3 className="text-sm font-semibold tracking-tight text-foreground">Session Breakdown</h3>
              <p className="text-[11px] text-muted-foreground">Where your edge actually lives.</p>
              <div className="mt-4 space-y-2">
                {sessionStats.map((s) => (
                  <div key={s.session} className="flex items-center justify-between rounded-md border border-border/60 bg-background/40 px-3 py-2">
                    <div>
                      <div className="text-sm font-semibold text-foreground">{s.session}</div>
                      <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{s.count} trades</div>
                    </div>
                    <div className="text-right">
                      <div className={`font-mono text-sm font-semibold ${s.netPnL >= 0 ? "text-primary" : "text-destructive"}`}>{fmtMoney(s.netPnL)}</div>
                      <div className="font-mono text-[10px] text-foreground/70">{s.winRate.toFixed(0)}% WR</div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </section>

        <section className="mt-8">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">Trade Log</h2>
            <span className="text-xs text-muted-foreground">{trades.length} entr{trades.length === 1 ? "y" : "ies"}</span>
          </div>
          <TradesTable trades={sorted} onDelete={(id) => setTrades((prev) => prev.filter((t) => t.id !== id))} />
        </section>
      </div>
    </div>
  );
}
