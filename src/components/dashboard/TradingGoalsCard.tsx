import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Target } from "lucide-react";
import { computeGoalProgress, loadGoals, onGoalsChange, saveGoals, type Goal } from "@/lib/goals";
import { loadTrades, type Trade } from "@/lib/trades";
import { GoalsModal } from "./GoalsModal";

export function TradingGoalsCard() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const sync = () => {
      setGoals(loadGoals());
      setTrades(loadTrades());
    };
    sync();
    const off = onGoalsChange(sync);
    window.addEventListener("ts-trades-change", sync);
    return () => {
      off();
      window.removeEventListener("ts-trades-change", sync);
    };
  }, []);

  const rows = useMemo(
    () => goals.map((g) => ({ goal: g, ...computeGoalProgress(g, trades) })),
    [goals, trades],
  );

  return (
    <>
      <Card className="border-border/60 bg-card/80 p-5 backdrop-blur">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary shadow-[0_0_22px_rgba(0,255,102,0.3)]">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold tracking-tight">Trading Goals</h3>
              <p className="text-[11px] text-muted-foreground">Track your progress</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setOpen(true)} className="border-border/60">
            Edit Goals
          </Button>
        </div>

        {goals.length === 0 ? (
          <div className="mt-5 flex flex-col items-center rounded-lg border border-dashed border-border/60 bg-background/40 py-8 text-center">
            <Target className="h-9 w-9 text-muted-foreground/60" />
            <div className="mt-3 text-sm font-semibold text-foreground">No Goals Set</div>
            <div className="mt-1 max-w-[260px] text-xs text-muted-foreground">
              Create your first trading goal to start tracking your progress
            </div>
            <Button
              onClick={() => setOpen(true)}
              className="mt-4 gap-2 bg-primary text-primary-foreground shadow-[0_0_22px_rgba(0,255,102,0.35)] hover:bg-primary/90"
            >
              <Target className="h-4 w-4" />
              Set Your First Goal
            </Button>
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {rows.map(({ goal, current, pct }) => (
              <div key={goal.id} className="rounded-md border border-border/60 bg-background/40 px-3 py-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-base leading-none">{goal.icon ?? "🎯"}</span>
                    <span className="font-semibold text-foreground">{goal.title}</span>
                    <span className="rounded-full border border-border/60 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-muted-foreground">
                      {goal.timeframe}
                    </span>
                  </div>
                  <div className="font-mono text-foreground/80">
                    {formatVal(current, goal.type)} / {formatVal(goal.target, goal.type)}
                  </div>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border/40">
                  <div
                    className="h-full rounded-full bg-primary shadow-[0_0_8px_rgba(0,255,102,0.6)] transition-all"
                    style={{ width: `${Math.round(pct * 100)}%` }}
                  />
                </div>
              </div>
            ))}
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
