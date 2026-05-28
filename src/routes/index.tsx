import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { MetricCard } from "@/components/journal/MetricCard";
import { AddTradeForm } from "@/components/journal/AddTradeForm";
import { TradesTable } from "@/components/journal/TradesTable";
import { PerformanceScore } from "@/components/journal/PerformanceScore";
import { computeMetrics, loadTrades, saveTrades, type Trade } from "@/lib/trades";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Percent,
  Scale,
  Wallet,
} from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard — Trade Sentinel" },
      {
        name: "description",
        content:
          "Live trading dashboard. Log trades manually and watch win rate, R:R, and PnL update instantly.",
      },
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

  useEffect(() => {
    setTrades(loadTrades());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) saveTrades(trades);
  }, [trades, hydrated]);

  const m = useMemo(() => computeMetrics(trades), [trades]);

  const sorted = useMemo(
    () => [...trades].sort((a, b) => b.datetime.localeCompare(a.datetime)),
    [trades],
  );

  return (
    <div className="relative">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-50"
        style={{
          background:
            "radial-gradient(ellipse 60% 60% at 50% 0%, oklch(0.85 0.22 145 / 0.10), transparent 70%)",
        }}
      />

      <div className="relative mx-auto max-w-7xl px-6 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
            <p className="text-xs text-muted-foreground">
              Edge is built one entry at a time.
            </p>
          </div>
          <div className="text-right text-xs text-muted-foreground">
            <div className="font-medium text-foreground tabular-nums">{m.total} trades</div>
            <div>
              {m.wins}W · {m.losses}L
            </div>
          </div>
        </div>

        <section aria-label="Analytics">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
              Performance Overview
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <MetricCard
              label="Win Rate"
              value={`${m.winRate.toFixed(1)}%`}
              sub={`${m.wins}W · ${m.losses}L`}
              tone="accent"
              icon={<Percent className="h-4 w-4" />}
            />
            <MetricCard
              label="Net P/L"
              value={fmtMoney(m.netPnL)}
              sub="All-time"
              tone={m.netPnL >= 0 ? "positive" : "negative"}
              icon={<Wallet className="h-4 w-4" />}
            />
            <MetricCard
              label="Max Win"
              value={fmtMoney(m.maxWin)}
              sub="Biggest gain"
              tone="positive"
              icon={<ArrowUpRight className="h-4 w-4" />}
            />
            <MetricCard
              label="Max Loss"
              value={fmtMoney(m.maxLoss)}
              sub="Biggest drawdown"
              tone="negative"
              icon={<ArrowDownRight className="h-4 w-4" />}
            />
            <MetricCard
              label="Avg R:R"
              value={`${m.avgRR.toFixed(2)}R`}
              sub="Closed trades"
              icon={<Scale className="h-4 w-4" />}
            />
            <MetricCard
              label="Executed"
              value={m.total}
              sub="Total trades"
              icon={<Activity className="h-4 w-4" />}
            />
          </div>
        </section>

        <section className="mt-8">
          <PerformanceScore trades={trades} />
        </section>

        <section className="mt-10 grid gap-6 lg:grid-cols-[400px_1fr]">
          <Card className="h-fit border-border/60 bg-card/80 p-6 backdrop-blur">
            <div className="mb-5">
              <h2 className="text-base font-semibold">Add New Trade</h2>
              <p className="text-xs text-muted-foreground">
                Log every execution. Edge is built one entry at a time.
              </p>
            </div>
            <AddTradeForm onAdd={(t) => setTrades((prev) => [t, ...prev])} />
          </Card>

          <div>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
                Trade Log
              </h2>
              <span className="text-xs text-muted-foreground">
                {trades.length} entr{trades.length === 1 ? "y" : "ies"}
              </span>
            </div>
            <TradesTable
              trades={sorted}
              onDelete={(id) => setTrades((prev) => prev.filter((t) => t.id !== id))}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
