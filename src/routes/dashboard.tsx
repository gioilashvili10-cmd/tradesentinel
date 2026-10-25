import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MetricCard, MetricCell, MetricGroup } from "@/components/journal/MetricCard";
import { WinRateCard } from "@/components/journal/WinRateCard";
import { StatTile } from "@/components/journal/StatTile";
import { useDisplayPrefs } from "@/lib/display-prefs";
import { TradesTable } from "@/components/journal/TradesTable";
import { PerformanceScore } from "@/components/journal/PerformanceScore";
import { EquityCharts } from "@/components/journal/EquityCharts";
import { AddTradeForm } from "@/components/journal/AddTradeForm";
import { TraderRank } from "@/components/TraderRank";
import { GroupPnLCard } from "@/components/dashboard/GroupPnLCard";
import { RecapShareDialog } from "@/components/dashboard/RecapShareDialog";
import { TradingGoalsCard } from "@/components/dashboard/TradingGoalsCard";
import { WeekdayBreakdown } from "@/components/dashboard/WeekdayBreakdown";
import { SessionBreakdown } from "@/components/dashboard/SessionBreakdown";
import { DisciplineStreakCard } from "@/components/discipline/DisciplineStreakCard";
import { RuleBreakdown } from "@/components/discipline/RuleBreakdown";
import { PostTradeChecklist } from "@/components/discipline/PostTradeChecklist";
import {
  computeMetrics,
  loadTrades,
  saveTrades,
  type Trade,
} from "@/lib/trades";
import { fmtMoney } from "@/lib/format";
import { avgHoldMinutes, formatHoldMinutes, rrRealizationScore } from "@/lib/performance";
import { getSession } from "@/lib/auth";
import { consumeLogTradeCoach } from "@/lib/onboarding";
import { getActiveAccountId, isAllAccounts, onAccountsChange } from "@/lib/accounts";
import {
  ArrowDownRight, ArrowUpRight, Clock, Compass, Plus, Scale, Share2, Target, Timer, Wallet,
} from "lucide-react";


export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Trade Sentinel" },
      { name: "description", content: "Institutional trading analytics dashboard." },
    ],
  }),
  component: Index,
});

function Index() {
  const navigate = useNavigate();
  const [trades, setTrades] = useState<Trade[]>([]);
  const [allTrades, setAllTrades] = useState<Trade[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [fullName, setFullName] = useState("Trader");
  const [addOpen, setAddOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);

  const [reviewTrade, setReviewTrade] = useState<Trade | null>(null);
  const redirectTimer = useRef<number | null>(null);
  const [showCoach, setShowCoach] = useState(false);

  useEffect(() => {
    if (!consumeLogTradeCoach()) return;
    setShowCoach(true);
    const t = window.setTimeout(() => setShowCoach(false), 14000);
    return () => window.clearTimeout(t);
  }, []);


  useEffect(() => {
    const sync = () => {
      setTrades(loadTrades(true)); // active-account scoped
      setAllTrades(loadTrades(false));
    };
    sync();
    setHydrated(true);
    setFullName(getSession()?.fullName ?? "Trader");
    window.addEventListener("ts-trades-change", sync);
    const offAcc = onAccountsChange(sync);
    return () => {
      window.removeEventListener("ts-trades-change", sync);
      offAcc();
      if (redirectTimer.current) window.clearTimeout(redirectTimer.current);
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
  const avgWinHold = useMemo(() => avgHoldMinutes(trades, "Win"), [trades]);
  const avgLossHold = useMemo(() => avgHoldMinutes(trades, "Loss"), [trades]);
  const rrScore = useMemo(() => rrRealizationScore(trades), [trades]);
  const narrativeTagged = trades.filter((t) => typeof t.narrativeCorrect === "boolean").length;

  const sorted = useMemo(
    () => [...trades].sort((a, b) => b.datetime.localeCompare(a.datetime)),
    [trades],
  );

  return (
    <div className="dashboard-shell relative w-full overflow-x-hidden">


      <div className="relative mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-8 grid grid-cols-1 gap-4 rise-in sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Welcome back<span className="text-primary">.</span>
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">Maintain strict discipline today.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <TraderRank total={m.total} name={fullName} />
            <div className="relative shrink-0">
              <Button
                onClick={() => {
                  setShowCoach(false);
                  setAddOpen(true);
                }}
                className={`shrink-0 bg-primary text-primary-foreground shadow-[0_8px_24px_-10px_rgba(var(--theme-ui-rgb),calc(0.55*var(--glow)))] hover:bg-primary/90 ${showCoach ? "animate-pulse ring-2 ring-primary/70 ring-offset-2 ring-offset-background" : ""}`}
              >
                <Plus className="h-4 w-4" /> Add Trade
              </Button>
              {showCoach && (
                <div
                  role="status"
                  className="rise-in absolute right-0 top-full z-30 mt-3 w-64 rounded-xl border border-primary/50 bg-card/95 p-3 text-left shadow-[0_0_44px_-14px_rgba(var(--theme-ui-rgb),calc(0.75*var(--glow)))] backdrop-blur"
                >
                  <div
                    className="absolute -top-1.5 right-6 h-3 w-3 rotate-45 border-l border-t border-primary/50 bg-card/95"
                    aria-hidden
                  />
                  <div className="text-[10px] font-bold uppercase tracking-widest text-primary">Start here</div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Log your first trade here — add entry/exit prices, charts and your psychology notes.
                  </p>
                  <button
                    onClick={() => setShowCoach(false)}
                    className="mt-2 text-[11px] font-semibold text-foreground/70 hover:text-foreground"
                  >
                    Got it
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>



        <section className="mb-8 rise-in" style={{ animationDelay: "60ms" }}>
          <GroupPnLCard />
          <div className="mt-4 flex justify-end">
            <Button
              variant="outline"
              type="button"
              onClick={() => setRecapOpen(true)}
              className="dashboard-action group relative h-10 overflow-hidden rounded-full border-primary/25 bg-primary/[0.06] px-5 text-xs font-semibold text-primary hover:border-primary/45 hover:bg-primary/[0.1] hover:text-primary"
            >
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/10 to-transparent transition-transform duration-700 group-hover:translate-x-full"
              />
              <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 ring-1 ring-primary/25 transition-transform duration-300 group-hover:scale-110 group-hover:ring-primary/50">
                <Share2 className="h-3 w-3" />
              </span>
              <span className="relative">Weekly / monthly recap card</span>
            </Button>
          </div>

        </section>

        <section aria-label="Analytics" className="rise-in" style={{ animationDelay: "120ms" }}>
          <h2 className="dashboard-section-title mb-4">
            Performance Overview
          </h2>
          <div className="space-y-4">
            {/* Anchor row: Net P/L is structurally dominant (6 of 12 columns). */}
            <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
              <MetricCard className="sm:col-span-2 lg:col-span-6" hero label="Net P/L" value={fmtMoney(m.netPnL)} sub="All-time performance" tone={m.netPnL >= 0 ? "positive" : "negative"} icon={<Wallet className="h-[18px] w-[18px]" />} />
              <WinRateCard className="lg:col-span-3" rate={m.winRate} wins={m.wins} losses={m.losses} />
              <StatTile className="lg:col-span-3" fallback style={displayPrefs.statStyle} label="Expectancy" valueText={`${m.avgRR >= 0 ? "+" : ""}${m.avgRR.toFixed(2)}R`} progress={((m.avgRR + 1) / 3) * 100} sub="Average R per reviewed trade" icon={<Scale className="h-[18px] w-[18px]" />} />
            </div>
            {/* Supporting row: four equal tiles that line up with the 3-column rhythm above. */}
            <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
              <StatTile
                style={displayPrefs.statStyle}
                label="Max Win"
                valueText={fmtMoney(m.maxWin)}
                progress={m.maxWin + Math.abs(m.maxLoss) > 0 ? (m.maxWin / (m.maxWin + Math.abs(m.maxLoss))) * 100 : 0}
                sub="Biggest gain"
                tone="positive"
                icon={<ArrowUpRight className="h-4 w-4" />}
              />
              <StatTile
                style={displayPrefs.statStyle}
                label="Max Loss"
                valueText={fmtMoney(m.maxLoss)}
                progress={m.maxWin + Math.abs(m.maxLoss) > 0 ? (Math.abs(m.maxLoss) / (m.maxWin + Math.abs(m.maxLoss))) * 100 : 0}
                sub="Biggest drawdown"
                tone="negative"
                icon={<ArrowDownRight className="h-4 w-4" />}
              />
              <StatTile
                style={displayPrefs.statStyle}
                label="Avg Win R"
                valueText={`+${m.avgWinRR.toFixed(2)}R`}
                progress={(m.avgWinRR / 3) * 100}
                sub="Winning trades only"
                tone="positive"
                icon={<ArrowUpRight className="h-4 w-4" />}
              />
            </div>
          </div>
        </section>

        <section className="mt-8 rise-in" style={{ animationDelay: "180ms" }}>
          <h2 className="dashboard-section-title mb-4">
            Institutional Analytics
          </h2>
          <MetricGroup>
            <MetricCell
              label="Avg Win Hold Time"
              value={formatHoldMinutes(avgWinHold)}
              sub="Across winning trades"
              tone="positive"
              icon={<Clock className="h-4 w-4" />}
            />
            <MetricCell
              label="Avg Loss Hold Time"
              value={formatHoldMinutes(avgLossHold)}
              sub="Across losing trades"
              tone="negative"
              icon={<Timer className="h-4 w-4" />}
            />
            <MetricCell
              label="RR Realization Score"
              value={`${rrScore.toFixed(0)}%`}
              sub={rrScore >= 100 ? "Letting winners run" : "Cutting too early"}
              tone={rrScore >= 100 ? "positive" : "accent"}
              icon={<Target className="h-4 w-4" />}
            />
          </MetricGroup>
        </section>


        <section className="mt-8">
          <WeekdayBreakdown trades={trades} />
        </section>

        <section className="mt-8">
          <SessionBreakdown trades={trades} />
        </section>

        <section className="mt-8">
          <RuleBreakdown trades={trades} />
        </section>

        <section className="mt-8">
          <EquityCharts trades={trades} />
        </section>

        <section className="mt-8 grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <PerformanceScore trades={trades} />
          <div className="space-y-4">
            <DisciplineStreakCard trades={trades} />
            <TradingGoalsCard />
          </div>
        </section>

        <section className="mt-8">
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
                <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">Trade Log</h2>
                <p className="text-[11px] text-muted-foreground">
                  {trades.length} entr{trades.length === 1 ? "y" : "ies"} · last 3 shown · tap to open full log
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-1.5">
              {sorted.slice(0, 3).map((t) => (
                <div
                  key={t.id}
                  className="flex w-full items-center gap-3 rounded-xl bg-foreground/[0.04] px-3.5 py-2.5 text-left transition-colors hover:bg-foreground/[0.08]"
                >
                  <span className="metric-num w-16 shrink-0 text-[11px] text-muted-foreground">
                    {new Date(t.datetime).toLocaleDateString(undefined, { month: "short", day: "2-digit" })}
                  </span>
                  <span className="w-14 shrink-0 truncate text-sm font-semibold text-foreground">{t.ticker}</span>
                  <span className={`w-12 shrink-0 text-[11px] font-semibold ${t.direction === "Long" ? "text-primary" : "text-destructive"}`}>
                    {t.direction}
                  </span>
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                      t.status === "Win"
                        ? "border-primary/40 text-primary"
                        : t.status === "Loss"
                          ? "border-destructive/40 text-destructive"
                          : "border-border text-muted-foreground"
                    }`}
                  >
                    {t.status === "Break-Even" ? "BE" : t.status === "Partials" ? "PART" : t.status}
                  </span>
                  <span className="flex-1 truncate text-[11px] text-muted-foreground">{t.session ?? ""}</span>
                  <span className={`metric-num shrink-0 text-sm font-bold ${t.returned >= 0 ? "text-primary" : "text-destructive"}`}>
                    {fmtMoney(t.returned)}
                  </span>
                </div>
              ))}
              {!trades.length && (
                <p className="py-6 text-center text-xs text-muted-foreground">No trades logged yet.</p>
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


      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-h-[92vh] w-[min(96vw,760px)] max-w-none overflow-y-auto border-border/60 bg-card/95 p-6 backdrop-blur-xl sm:rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight">Log Trade</DialogTitle>
          </DialogHeader>
          <AddTradeForm
            onAdd={(t) => {
              const next = [t, ...allTrades];
              saveTrades(next);
              setAllTrades(next);
              setAddOpen(false);
              setReviewTrade(t);
            }}
            onAddMulti={(many) => {
              if (!many.length) return;
              const next = [...many, ...allTrades];
              saveTrades(next);
              setAllTrades(next);
              setAddOpen(false);
              setReviewTrade(many[0]);
            }}
          />
        </DialogContent>
      </Dialog>

      <RecapShareDialog trades={trades} open={recapOpen} onClose={() => setRecapOpen(false)} />

      <PostTradeChecklist
        trade={reviewTrade}
        onClose={() => {
          const id = reviewTrade?.id;
          setReviewTrade(null);
          if (!id) return;
          if (redirectTimer.current) window.clearTimeout(redirectTimer.current);
          redirectTimer.current = window.setTimeout(
            () => navigate({ to: "/trade/$id", params: { id }, replace: true }),
            140,
          );
        }}
      />
    </div>
  );

}
