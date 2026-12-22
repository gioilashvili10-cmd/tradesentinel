import { useEffect, useMemo, useState } from "react";
import { Glyph } from "@/components/Glyph";
import { Card } from "@/components/ui/card";
import { Check, Pencil, Plus } from "lucide-react";
import { GoalMark } from "@/components/GoalMark";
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
    void pullGoalsFromCloud().then(setGoals).catch(() => {});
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
      <Card className="dashboard-widget goals-card relative overflow-hidden p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
              <GoalMark className="h-[1.25rem] w-[1.25rem]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[0.9375rem] font-semibold leading-tight tracking-tight">Trading Goals</h3>
              <p className="mt-0.5 text-[0.75rem] text-muted-foreground">
                {goals.length === 0 ? "Nothing set yet" : `${rows.filter((r) => r.pct >= 1).length} of ${goals.length} reached`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-4 text-[0.78125rem] font-medium transition-colors hover:bg-white/[0.09]"
          >
            {goals.length === 0 ? <Plus className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
            {goals.length === 0 ? "Add goal" : "Edit"}
          </button>
        </div>

        {goals.length === 0 ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="mt-5 flex w-full flex-col items-center gap-1.5 rounded-2xl border border-dashed border-white/12 py-9 text-center transition-colors hover:border-white/25 hover:bg-white/[0.02]"
          >
            <span className="text-[0.875rem] font-semibold">Set your first goal</span>
            <span className="max-w-[16.25rem] text-[0.75rem] text-muted-foreground">Profit, win rate, discipline — track what matters.</span>
          </button>
        ) : (
          <ul className="mt-5 divide-y divide-white/[0.07]">
            {rows.map(({ goal, current, pct }, idx) => {
              const p = Math.floor(pct * 100);
              const done = pct >= 1;
              return (
                <li key={goal.id} className="goals-row py-3.5 first:pt-0 last:pb-0" style={{ animationDelay: `${idx * 60}ms` }}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mt-px flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]"><Glyph value={goal.icon} fallback="target" className="h-[1.0625rem] w-[1.0625rem]" /></span>
                      <div className="min-w-0">
                        <div className="truncate text-[0.875rem] font-semibold leading-tight">{goal.title}</div>
                        <div className="mt-1 flex items-center gap-2 text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
                          <span>{goal.timeframe}</span>
                          {done && (
                            <span className="inline-flex items-center gap-1 normal-case tracking-normal" style={{ color: "var(--theme-metric-accent)" }}>
                              <Check className="h-3 w-3" strokeWidth={3} /> Reached
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="metric-num text-[0.9375rem] font-bold leading-tight" style={{ color: "var(--theme-metric-accent)" }}>
                        {formatVal(current, goal.type)}
                      </div>
                      <div className="metric-num mt-1 text-[0.71875rem] text-muted-foreground">of {formatVal(goal.target, goal.type)}</div>
                    </div>
                  </div>
                  <div className="mt-3 h-[0.3125rem] overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full transition-[width] duration-700 ease-out"
                      style={{ width: `${p}%`, background: "var(--theme-metric-accent)" }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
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
  if (type === "PnL Target" || type === "Max Drawdown") return `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (type === "Win Rate") return `${n.toFixed(0)}%`;
  if (type === "Risk/Reward") return `${n.toFixed(2)}R`;
  return String(Math.round(n));
}
