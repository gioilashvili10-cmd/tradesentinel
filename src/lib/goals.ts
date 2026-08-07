import { nsGet, nsSet } from "./storage";
import type { Trade } from "./trades";
import { computeMetrics } from "./trades";

export type GoalType =
  | "PnL Target"
  | "Win Rate"
  | "Trade Count"
  | "Profitable Days"
  | "Risk/Reward"
  | "Max Drawdown"
  | "Custom";

export type Timeframe = "Daily" | "Weekly" | "Monthly" | "All-Time";

export interface Goal {
  id: string;
  type: GoalType;
  title: string;
  target: number;
  icon?: string;
  autoTrack: boolean;
  description?: string;
  timeframe: Timeframe;
  category?: string;
  manualProgress?: number;
  createdAt: string;
}

const KEY = "ts-goals-v1";
const EVT = "ts-goals-change";

/** Goal types whose progress can be derived automatically from logged trades. */
export const AUTO_TRACKABLE_TYPES: GoalType[] = [
  "PnL Target",
  "Win Rate",
  "Trade Count",
  "Profitable Days",
  "Risk/Reward",
  "Max Drawdown",
];

export function isAutoTrackable(type: GoalType): boolean {
  return AUTO_TRACKABLE_TYPES.includes(type);
}

/** Goals where a LOWER current value is better (progress inverts). */
export function isInverseGoal(type: GoalType): boolean {
  return type === "Max Drawdown";
}

export function goalUnit(type: GoalType): string {
  if (type === "PnL Target" || type === "Max Drawdown") return "$";
  if (type === "Win Rate") return "%";
  if (type === "Risk/Reward") return "R";
  return "";
}


export function loadGoals(): Goal[] {
  try {
    return JSON.parse(nsGet(KEY) || "[]") as Goal[];
  } catch {
    return [];
  }
}

export function saveGoals(list: Goal[]) {
  nsSet(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(EVT));
}

export function onGoalsChange(handler: () => void): () => void {
  window.addEventListener(EVT, handler);
  return () => window.removeEventListener(EVT, handler);
}

function inTimeframe(date: Date, tf: Timeframe): boolean {
  const now = new Date();
  if (tf === "All-Time") return true;
  if (tf === "Daily")
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    );
  if (tf === "Monthly")
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  if (tf === "Weekly") {
    const start = new Date(now);
    start.setDate(now.getDate() - now.getDay());
    start.setHours(0, 0, 0, 0);
    return date >= start && date <= now;
  }
  return true;
}

export function computeGoalProgress(goal: Goal, trades: Trade[]): { current: number; pct: number } {
  const clamp = (n: number) => Math.max(0, Math.min(1, n));

  // Manual goals (and auto goals whose type can't be derived) use manual progress.
  if (!goal.autoTrack || !isAutoTrackable(goal.type)) {
    const cur = goal.manualProgress ?? 0;
    return { current: cur, pct: clamp(cur / Math.max(0.0001, goal.target)) };
  }

  const scoped = trades.filter((t) => inTimeframe(new Date(t.datetime), goal.timeframe));
  const m = computeMetrics(scoped);
  let cur = 0;
  switch (goal.type) {
    case "PnL Target":
      cur = m.netPnL;
      break;
    case "Win Rate":
      cur = m.winRate;
      break;
    case "Trade Count":
      cur = m.total;
      break;
    case "Profitable Days": {
      const days = new Map<string, number>();
      for (const t of scoped) {
        const d = new Date(t.datetime);
        const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        days.set(k, (days.get(k) ?? 0) + t.returned);
      }
      cur = Array.from(days.values()).filter((v) => v > 0).length;
      break;
    }
    case "Risk/Reward":
      cur = m.avgRR;
      break;
    case "Max Drawdown": {
      // Largest peak-to-trough drawdown of the running equity curve.
      const ordered = [...scoped].sort(
        (a, b) => new Date(a.datetime).getTime() - new Date(b.datetime).getTime(),
      );
      let equity = 0;
      let peak = 0;
      let dd = 0;
      for (const t of ordered) {
        equity += t.returned;
        if (equity > peak) peak = equity;
        dd = Math.max(dd, peak - equity);
      }
      cur = dd;
      break;
    }
  }

  const target = Math.max(0.0001, goal.target);
  // Lower is better → full progress while under target, degrading as it approaches/exceeds.
  const pct = isInverseGoal(goal.type) ? clamp(1 - cur / target) : clamp(cur / target);
  return { current: cur, pct };

}
