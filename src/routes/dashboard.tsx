import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MetricCard } from "@/components/journal/MetricCard";
import { WinRateCard } from "@/components/journal/WinRateCard";
import { StatTile } from "@/components/journal/StatTile";
import { useDisplayPrefs } from "@/lib/display-prefs";
import { TradesTable } from "@/components/journal/TradesTable";
import { PerformanceScore } from "@/components/journal/PerformanceScore";
import { EquityCharts } from "@/components/journal/EquityCharts";
import { EvaluationTracker } from "@/components/dashboard/EvaluationTracker";
import { GroupPnLCard } from "@/components/dashboard/GroupPnLCard";
import { TradingGoalsCard } from "@/components/dashboard/TradingGoalsCard";
import { WeekdayBreakdown } from "@/components/dashboard/WeekdayBreakdown";
import { SessionBreakdown } from "@/components/dashboard/SessionBreakdown";
import { OutcomeDonut } from "@/components/dashboard/OutcomeDonut";
import { DashboardCalendar } from "@/components/dashboard/DashboardCalendar";
import { ProGate } from "@/components/ProGate";
import { DisciplineStreakCard } from "@/components/discipline/DisciplineStreakCard";
import { RuleBreakdown } from "@/components/discipline/RuleBreakdown";
import {
  computeMetrics,
  loadTrades,
  saveTrades,
  type Trade,
} from "@/lib/trades";
import { fmtMoney } from "@/lib/format";
import { getActiveAccountId, isAllAccounts, onAccountsChange } from "@/lib/accounts";
import {
  ArrowDownRight, ArrowUpRight, Compass, Hash, Scale, Sigma, Wallet,
} from "lucide-react";


export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Essence" },
      { name: "description", content: "Institutional trading analytics dashboard." },
    ],
  }),
  component: Index,
});

function Index() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [allTrades, setAllTrades] = useState<Trade[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [logOpen, setLogOpen] = useState(false);


  useEffect(() => {
    const sync = () => {
      setTrades(loadTrades(true)); // active-account scoped
      setAllTrades(loadTrades(false));
    };
    sync();
    setHydrated(true);
    window.addEventListener("ts-trades-change", sync);
    const offAcc = onAccountsChange(sync);
    return () => {
      window.removeEventListener("ts-trades-change", sync);
      offAcc();
    };
  }, []);

  const persistScopedTrades = useCallback((nextScopedTrades: Trade[]) => {
    const activeId = getActiveAccountId();
    const inActiveScope = (t: Trade) =>
      activeId && !isAllAccounts(activeId) ? t.accountId === activeId : true;
    const otherAccountTrades = allTrades.filter((t) => !inActiveScope(t));
    const merged = [...nextScopedTrades, ...otherAccountTrades];
    setTrades(nextScopedTrades);
    setAllTrades(merged);
    if (hydrated) saveTrades(merged);
  }, [allTrades, hydrated]);

  const handleDeleteTrade = useCallback((id: string) => {
    persistScopedTrades(trades.filter((t) => t.id !== id));
  }, [persistScopedTrades, trades]);

  const handleUpdateTrade = useCallback((updated: Trade) => {
    persistScopedTrades(trades.map((t) => (t.id === updated.id ? updated : t)));
  }, [persistScopedTrades, trades]);



  const { prefs: displayPrefs } = useDisplayPrefs();
  const m = useMemo(() => computeMetrics(trades), [trades]);
  const narrativeTagged = trades.filter((t) => typeof t.narrativeCorrect === "boolean").length;

  const sorted = useMemo(
    () => [...trades].sort((a, b) => b.datetime.localeCompare(a.datetime)),
    [trades],
  );

  // Profit factor and average win / loss in dollars (the metrics helper only carries R multiples).
  const kpi = useMemo(() => {
    const gw = trades.reduce((a, t) => a + (t.returned > 0 ? t.returned : 0), 0);
    const gl = trades.reduce((a, t) => a + (t.returned < 0 ? -t.returned : 0), 0);
    const w = trades.filter((t) => t.returned > 0);
    const l = trades.filter((t) => t.returned < 0);
    return {
      pf: gl > 0 ? gw / gl : gw > 0 ? Infinity : 0,
      avgWin: w.length ? gw / w.length : 0,
      avgLoss: l.length ? gl / l.length : 0,
    };
  }, [trades]);

  const netSpark = useMemo(() => {
    const asc = [...sorted].reverse();
    let run = 0;
    return asc.length > 1 ? [0, ...asc.map((t) => (run += t.returned))] : undefined;
  }, [sorted]);

  return (
    <div className="dashboard-shell relative w-full overflow-x-hidden">


      <div className="relative mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">

        <section className="mb-8 rise-in" style={{ animationDelay: "60ms" }}>
          <GroupPnLCard />
        </section>

        <section aria-label="Analytics" className="rise-in" style={{ animationDelay: "120ms" }}>
          <h2 className="dashboard-section-title mb-3">
            Performance Overview
          </h2>
          <div className="space-y-3">
            {/* Anchor row: Net P/L is structurally dominant (6 of 12 columns). */}
            <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
              <MetricCard className="sm:col-span-2 lg:col-span-6" hero spark={netSpark} label="Net P/L" value={fmtMoney(m.netPnL)} sub="All-time performance" tone={m.netPnL >= 0 ? "positive" : "negative"} icon={<Wallet className="h-[18px] w-[18px]" />} />
              <WinRateCard className="lg:col-span-3" rate={m.winRate} wins={m.wins} losses={m.losses} />
              <MetricCard className="lg:col-span-3" featured label="Expectancy" value={`${m.avgRR >= 0 ? "+" : ""}${m.avgRR.toFixed(2)}R`} sub="Average R per reviewed trade" icon={<Scale className="h-[18px] w-[18px]" />} />
            </div>
            {/* Supporting row: the other headline numbers, one rhythm. */}
            <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <MetricCard label="Profit Factor" value={kpi.pf === Infinity ? "∞" : kpi.pf ? kpi.pf.toFixed(2) : "—"} sub="Gross profit ÷ gross loss" tone={kpi.pf >= 1 ? "positive" : kpi.pf > 0 ? "negative" : "default"} icon={<Sigma className="h-4 w-4" />} />
              <MetricCard label="Total Trades" value={m.total.toLocaleString("en-US")} sub={`${m.wins} wins · ${m.losses} losses`} icon={<Hash className="h-4 w-4" />} />
              <MetricCard
                label="Avg Win / Avg Loss"
                value={<>{fmtMoney(kpi.avgWin)}<span className="mx-1.5 text-muted-foreground/50">/</span>{fmtMoney(-kpi.avgLoss)}</>}
                sub={kpi.avgLoss > 0 && kpi.avgWin > 0 ? `${(kpi.avgWin / kpi.avgLoss).toFixed(2)} to 1 · avg win +${m.avgWinRR.toFixed(2)}R` : `Avg win +${m.avgWinRR.toFixed(2)}R`}
                icon={<ArrowUpRight className="h-4 w-4" />}
              />
              <StatTile
                style={displayPrefs.statStyle}
                label="Narrative Success"
                valueText={`${m.narrativeRate.toFixed(1)}%`}
                ringText={`${m.narrativeRate.toFixed(0)}%`}
                progress={m.narrativeRate}
                sub={narrativeTagged ? "Direction vs. execution" : "Tag trades to track"}
                tone="accent"
                icon={<Compass className="h-4 w-4" />}
              />
              <MetricCard label="Max Win" value={fmtMoney(m.maxWin)} sub="Biggest gain" tone="positive" icon={<ArrowUpRight className="h-4 w-4" />} />
              <MetricCard label="Max Loss" value={fmtMoney(m.maxLoss)} sub="Largest single loss" tone="negative" icon={<ArrowDownRight className="h-4 w-4" />} />
            </div>
          </div>
        </section>

        <section className="mt-10 empty:hidden">
          <EvaluationTracker trades={trades} />
        </section>

        <section aria-label="Performance" className="mt-10 grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <EquityCharts trades={trades} />
          <OutcomeDonut trades={trades} />
        </section>

        <section className="mt-10">
          <ProGate compact title="Weekday breakdown" blurb="See which days of the week make or cost you money. Included in Pro.">
            <WeekdayBreakdown trades={trades} />
          </ProGate>
        </section>

        <section className="mt-10">
          <ProGate compact title="Session breakdown" blurb="See which sessions make you money: Asia, London, New York. Included in Pro.">
            <SessionBreakdown trades={trades} />
          </ProGate>
        </section>

        <section className="mt-10">
          <RuleBreakdown trades={trades} />
        </section>

        <section className="mt-10">
          <DashboardCalendar trades={trades} />
        </section>


        <section className="mt-10 grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <PerformanceScore trades={trades} />
          <div className="space-y-4">
            <DisciplineStreakCard trades={trades} />
            <TradingGoalsCard />
          </div>
        </section>

        <section className="mt-10">
          <div
            role={trades.length ? "button" : undefined}
            tabIndex={trades.length ? 0 : -1}
            aria-label={trades.length ? "Open full trade log" : undefined}
            onClick={trades.length ? () => setLogOpen(true) : undefined}
            onKeyDown={
              trades.length
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setLogOpen(true);
                    }
                  }
                : undefined
            }
            className={`dashboard-widget rounded-2xl p-5 sm:p-6 ${trades.length ? "cursor-pointer" : ""}`}
          >
            <div className="flex items-baseline justify-between">
              <div>
                <h2 className="dashboard-section-title !px-0">Recent trades</h2>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {trades.length} entr{trades.length === 1 ? "y" : "ies"} · latest {Math.min(6, trades.length)} shown{trades.length ? " · tap to open the full log" : ""}
                </p>
              </div>
            </div>

            <div className="mt-4 divide-y divide-[rgba(var(--tint-rgb),0.07)]">
              {sorted.slice(0, 6).map((t) => {
                const d = new Date(t.datetime);
                const long = t.direction === "Long";
                return (
                  <div key={t.id} className="flex w-full items-center gap-3 py-3 text-left">
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-md border ${long ? "border-primary/30 text-primary" : "border-destructive/30 text-destructive"}`} title={t.direction}>
                      {long ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-semibold text-foreground">{t.ticker}</span>
                      <span className="metric-num truncate text-[11px] text-muted-foreground">
                        {d.toLocaleDateString(undefined, { month: "short", day: "2-digit" })} · {d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}{t.session ? ` · ${t.session}` : ""}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        t.status === "Win"
                          ? "border-primary/40 text-primary"
                          : t.status === "Loss"
                            ? "border-destructive/40 text-destructive"
                            : "border-border text-muted-foreground"
                      }`}
                    >
                      {t.status === "Break-Even" ? "BE" : t.status === "Partials" ? "PART" : t.status}
                    </span>
                    <span className={`metric-num w-24 shrink-0 text-right text-sm font-bold tabular-nums ${t.returned > 0 ? "text-primary" : t.returned < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                      {fmtMoney(t.returned)}
                    </span>
                  </div>
                );
              })}
              {!trades.length && (
                <p className="py-8 text-center text-xs text-muted-foreground">No trades logged yet. Your latest results will appear here.</p>
              )}
            </div>
          </div>
        </section>

      </div>

      <Dialog open={logOpen} onOpenChange={setLogOpen}>
        <DialogContent className="max-h-[92vh] w-[min(97vw,1200px)] max-w-none overflow-y-auto border-border/60 bg-card/95 p-6 backdrop-blur-xl sm:rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight">
              Trade Log
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                {trades.length} entr{trades.length === 1 ? "y" : "ies"}
              </span>
            </DialogTitle>
          </DialogHeader>
          <TradesTable trades={sorted} onDelete={handleDeleteTrade} onUpdate={handleUpdateTrade} />
        </DialogContent>
      </Dialog>


    </div>
  );

}
