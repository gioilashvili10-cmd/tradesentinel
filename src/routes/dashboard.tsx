import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { MetricCard } from "@/components/journal/MetricCard";
import { WinRateCard } from "@/components/journal/WinRateCard";
import { StatTile } from "@/components/journal/StatTile";
import { useDisplayPrefs } from "@/lib/display-prefs";
import { PerformanceScore } from "@/components/journal/PerformanceScore";
import { EquityCharts } from "@/components/journal/EquityCharts";
import { EvaluationTracker } from "@/components/dashboard/EvaluationTracker";
import { GroupPnLCard } from "@/components/dashboard/GroupPnLCard";
import { MonthlyPnlCard } from "@/components/dashboard/MonthlyPnlCard";
import { TradingGoalsCard } from "@/components/dashboard/TradingGoalsCard";
import { WeekdayBreakdown } from "@/components/dashboard/WeekdayBreakdown";
import { SessionBreakdown } from "@/components/dashboard/SessionBreakdown";
import { OutcomeDonut } from "@/components/dashboard/OutcomeDonut";
import { RecentTradesCard } from "@/components/dashboard/RecentTradesCard";
import { ProGate } from "@/components/ProGate";
import { DisciplineStreakCard } from "@/components/discipline/DisciplineStreakCard";
import { RuleBreakdown } from "@/components/discipline/RuleBreakdown";
import {
  computeMetrics,
  loadTrades,
  type Trade,
} from "@/lib/trades";
import { fmtMoney } from "@/lib/format";
import { onAccountsChange } from "@/lib/accounts";
import {
  ArrowDownRight, ArrowUpRight, Compass, Scale, Wallet,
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


  useEffect(() => {
    const sync = () => {
      setTrades(loadTrades(true)); // active-account scoped
    };
    sync();
    window.addEventListener("ts-trades-change", sync);
    const offAcc = onAccountsChange(sync);
    return () => {
      window.removeEventListener("ts-trades-change", sync);
      offAcc();
    };
  }, []);

  const { prefs: displayPrefs } = useDisplayPrefs();
  const m = useMemo(() => computeMetrics(trades), [trades]);
  const narrativeTagged = trades.filter((t) => typeof t.narrativeCorrect === "boolean").length;

  const sorted = useMemo(
    () => [...trades].sort((a, b) => b.datetime.localeCompare(a.datetime)),
    [trades],
  );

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

        <section aria-label="Monthly P&L" className="mx-auto mb-10 w-full max-w-[580px] rise-in" style={{ animationDelay: "100ms" }}>
          <MonthlyPnlCard trades={trades} />
        </section>

        <section aria-label="Analytics" className="rise-in" style={{ animationDelay: "120ms" }}>
          <div className="space-y-3">
            {/* Anchor row: Net P/L is structurally dominant (6 of 12 columns). */}
            <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
              <MetricCard className="sm:col-span-2 lg:col-span-6" hero spark={netSpark} label="Net P/L" value={fmtMoney(m.netPnL)} sub="All-time performance" tone={m.netPnL >= 0 ? "positive" : "negative"} icon={<Wallet className="h-[18px] w-[18px]" />} />
              <WinRateCard className="lg:col-span-3" rate={m.winRate} wins={m.wins} losses={m.losses} />
              <MetricCard className="lg:col-span-3" featured label="Expectancy" value={`${m.avgRR >= 0 ? "+" : ""}${m.avgRR.toFixed(2)}R`} sub="Average R per reviewed trade" icon={<Scale className="h-[18px] w-[18px]" />} />
            </div>
            {/* Supporting row: four equal tiles that line up with the 3-column rhythm above. */}
            <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              <MetricCard label="Avg Win R" value={`+${m.avgWinRR.toFixed(2)}R`} sub="Winning trades only" tone="positive" icon={<ArrowUpRight className="h-4 w-4" />} />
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


        <section className="mt-10 grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <PerformanceScore trades={trades} />
          <div className="space-y-4">
            <DisciplineStreakCard trades={trades} />
            <TradingGoalsCard />
          </div>
        </section>

        <section className="mt-10 empty:hidden">
          <RecentTradesCard trades={trades} />
        </section>
      </div>



    </div>
  );

}
