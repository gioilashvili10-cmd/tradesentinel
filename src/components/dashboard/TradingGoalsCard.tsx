import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Target, Sparkles, TrendingUp } from "lucide-react";
import { computeGoalProgress, loadGoals, onGoalsChange, pullGoalsFromCloud, saveGoals, type Goal } from "@/lib/goals";
import { loadTrades, type Trade } from "@/lib/trades";
import { onAccountsChange } from "@/lib/accounts";
import { GoalsModal } from "./GoalsModal";

export function TradingGoalsCard() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const sync = () => {
      setGoals(loadGoals());
      setTrades(loadTrades(true));
    };
    sync();
    void pullGoalsFromCloud().then(setGoals);
    const off = onGoalsChange(sync);
    const offAccounts = onAccountsChange(sync);
    window.addEventListener("ts-trades-change", sync);
    return () => {
      off();
      offAccounts();
      window.removeEventListener("ts-trades-change", sync);
    };
  }, []);

  const rows = useMemo(
    () => goals.map((g) => ({ goal: g, ...computeGoalProgress(g, trades) })),
    [goals, trades],
  );

  return (
    <>
      <Card className="dashboard-widget goals-card relative overflow-hidden p-5">
        {/* Ambient aura */}
        <div className="pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full bg-primary/15 blur-3xl goals-aura" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-primary/10 blur-3xl goals-aura-2" />
        {/* Scan line */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent goals-scan" />

        <div className="relative flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-primary/50 bg-primary/10 text-primary shadow-[0_0_28px_rgba(var(--theme-ui-rgb),calc(0.45*var(--glow)))] goals-icon-halo">
              <Target className="h-5 w-5 goals-target-spin" />
              <span className="absolute inset-0 rounded-xl ring-1 ring-primary/40 goals-icon-pulse" />
            </div>
            <div>
              <h3 className="text-base font-semibold tracking-tight">
                Trading Goals
              </h3>
              <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                <Sparkles className="h-2.5 w-2.5 text-primary/70" />
                Track your progress
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setOpen(true)}
            className="relative border-primary/30 bg-primary/5 text-primary hover:bg-primary/15 hover:text-primary hover:shadow-[0_0_18px_rgba(var(--theme-ui-rgb),calc(0.4*var(--glow)))] transition-all"
          >
            Edit Goals
          </Button>
        </div>

        {goals.length === 0 ? (
          <div className="relative mt-5 flex flex-col items-center overflow-hidden rounded-xl border border-dashed border-primary/30 bg-gradient-to-b from-background/40 to-primary/[0.03] py-9 text-center">
            {/* Rotating conic behind target */}
            <div className="pointer-events-none absolute left-1/2 top-8 -translate-x-1/2 h-24 w-24 rounded-full opacity-30 blur-2xl goals-conic" />
            <div className="relative">
              <div className="absolute inset-0 -m-3 rounded-full bg-primary/20 blur-xl goals-empty-glow" />
              <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-primary/50 bg-primary/10 shadow-[0_0_30px_rgba(var(--theme-ui-rgb),calc(0.4*var(--glow)))]">
                <Target className="h-7 w-7 text-primary goals-target-spin" />
              </div>
              {/* Orbit dots */}
              <div className="pointer-events-none absolute inset-0 goals-orbit">
                <span className="absolute left-1/2 top-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-primary shadow-[0_0_10px_rgba(var(--theme-ui-rgb),calc(0.9*var(--glow)))]" />
              </div>
            </div>
            <div className="mt-4 text-sm font-semibold text-foreground">No Goals Set</div>
            <div className="mt-1 max-w-[260px] text-xs text-muted-foreground">
              Create your first trading goal to start tracking your progress
            </div>
            <Button
              onClick={() => setOpen(true)}
              className="relative mt-5 gap-2 overflow-hidden bg-primary text-primary-foreground shadow-[0_0_28px_rgba(var(--theme-ui-rgb),calc(0.5*var(--glow)))] hover:shadow-[0_0_40px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))] hover:bg-primary transition-all goals-cta"
            >
              <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent goals-cta-shine" />
              <Target className="h-4 w-4" />
              Set Your First Goal
            </Button>
          </div>
        ) : (
          <div className="relative mt-4 space-y-2.5">
            {rows.map(({ goal, current, pct }, idx) => {
              const p = Math.round(pct * 100);
              const done = p >= 100;
              return (
                <div
                  key={goal.id}
                  className="group relative overflow-hidden rounded-lg border border-border/60 bg-background/40 px-3 py-2.5 transition-all hover:border-primary/40 hover:bg-background/60 hover:shadow-[0_0_20px_rgba(var(--theme-ui-rgb),calc(0.15*var(--glow)))] goals-row"
                  style={{ animationDelay: `${idx * 60}ms` }}
                >
                  <div className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 skew-x-12 bg-gradient-to-r from-transparent via-primary/10 to-transparent opacity-0 group-hover:opacity-100 group-hover:animate-[goalShine_1s_ease-out]" />
                  <div className="relative flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-base leading-none">{goal.icon ?? "🎯"}</span>
                      <span className="font-semibold text-foreground">{goal.title}</span>
                      <span className="rounded-full border border-border/60 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-muted-foreground">
                        {goal.timeframe}
                      </span>
                      {done && (
                        <span className="flex items-center gap-0.5 rounded-full border border-primary/50 bg-primary/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-primary shadow-[0_0_10px_rgba(var(--theme-ui-rgb),calc(0.4*var(--glow)))]">
                          <TrendingUp className="h-2.5 w-2.5" />
                          Done
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-foreground/90">
                      {formatVal(current, goal.type)} <span className="text-muted-foreground/60">/</span> {formatVal(goal.target, goal.type)}
                    </div>
                  </div>
                  <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-border/30">
                    <div
                      className="relative h-full rounded-full bg-gradient-to-r from-primary via-primary to-primary shadow-[0_0_14px_rgba(var(--theme-ui-rgb),calc(0.8*var(--glow)))] transition-all duration-700 ease-out"
                      style={{ width: `${p}%` }}
                    >
                      <span className="absolute inset-0 overflow-hidden rounded-full">
                        <span className="absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-white/50 to-transparent goals-bar-shine" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <GoalsModal
        open={open}
        onOpenChange={setOpen}
        goals={goals}
        onChange={(g) => {
          saveGoals(g);
          setGoals(g);
        }}
      />
    </>
  );
}

function formatVal(n: number, type: Goal["type"]) {
  if (type === "PnL Target" || type === "Max Drawdown") return `$${n.toFixed(0)}`;
  if (type === "Win Rate") return `${n.toFixed(0)}%`;
  if (type === "Risk/Reward") return `${n.toFixed(2)}R`;
  return String(Math.round(n));
}
