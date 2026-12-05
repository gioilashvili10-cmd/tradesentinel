import { nsGet, nsSet } from "./storage";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/lib/island-toast";
import type { Trade } from "./trades";
import { computeMetrics } from "./trades";
import { currentStreakValue } from "./discipline";

export type GoalType =
  | "PnL Target"
  | "Win Rate"
  | "Trade Count"
  | "Profitable Days"
  | "Risk/Reward"
  | "Max Drawdown"
  | "Discipline Streak"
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
let cloudGoalIds = new Set<string>();

type GoalRow = {
  id: string;
  user_id: string;
  goal_type: GoalType;
  title: string;
  target: number;
  icon: string | null;
  auto_track: boolean;
  description: string | null;
  timeframe: Timeframe;
  category: string | null;
  manual_progress: number | null;
  created_at: string;
};

function rowToGoal(row: GoalRow): Goal {
  return {
    id: row.id,
    type: row.goal_type,
    title: row.title,
    target: Number(row.target) || 0,
    icon: row.icon ?? undefined,
    autoTrack: row.auto_track,
    description: row.description ?? undefined,
    timeframe: row.timeframe,
    category: row.category ?? undefined,
    manualProgress: row.manual_progress === null ? undefined : Number(row.manual_progress),
    createdAt: row.created_at,
  };
}

function goalToRow(goal: Goal, userId: string) {
  return {
    id: goal.id,
    user_id: userId,
    goal_type: goal.type,
    title: goal.title,
    target: goal.target,
    icon: goal.icon ?? null,
    auto_track: goal.autoTrack,
    description: goal.description ?? null,
    timeframe: goal.timeframe,
    category: goal.category ?? null,
    manual_progress: goal.manualProgress ?? null,
    created_at: goal.createdAt,
  };
}

/** Goal types whose progress can be derived automatically from logged trades. */
export const AUTO_TRACKABLE_TYPES: GoalType[] = [
  "PnL Target",
  "Win Rate",
  "Trade Count",
  "Profitable Days",
  "Risk/Reward",
  "Max Drawdown",
  "Discipline Streak",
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
  if (type === "Discipline Streak") return " trades";
  return "";
}


export function loadGoals(): Goal[] {
  try {
    return JSON.parse(nsGet(KEY) || "[]") as Goal[];
  } catch {
    return [];
  }
}

/** Ids the user deleted that the cloud may not have confirmed yet — they must never come back. */
const TOMB = "ts-goals-deleted-v1";
function tombs(): Set<string> {
  try {
    return new Set(JSON.parse(nsGet(TOMB) || "[]") as string[]);
  } catch {
    return new Set();
  }
}
function setTombs(t: Set<string>) {
  nsSet(TOMB, JSON.stringify([...t]));
}

/** Bumped on every local edit, so a cloud read that started earlier can tell its answer is already out of date. */
let rev = 0;

export function saveGoals(list: Goal[]) {
  rev += 1;
  const keepIds = new Set(list.map((g) => g.id));
  const t = tombs();
  for (const g of loadGoals()) if (!keepIds.has(g.id)) t.add(g.id);
  for (const id of keepIds) t.delete(id);
  setTombs(t);
  nsSet(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(EVT));
  void syncGoalsToCloud(list);
}

let pending = 0;
let chain: Promise<void> = Promise.resolve();

/** Serialised so rapid edits can never race each other (or an in-flight pull). */
function syncGoalsToCloud(list: Goal[]) {
  pending += 1;
  chain = chain
    .then(() => doSync(list))
    .catch((e) => console.error("Goal sync failed", e))
    .finally(() => {
      pending -= 1;
    });
  return chain;
}

async function doSync(list: Goal[]) {
  const { data: authData } = await supabase.auth.getUser();
  const userId = authData.user?.id;
  if (!userId) return;

  // Ask the database what it actually holds, so a deletion can never be missed.
  const { data: existing, error: listError } = await supabase.from("trading_goals").select("id").eq("user_id", userId);
  if (listError) {
    console.error("Failed to read goals", listError);
    return;
  }
  const keep = new Set(list.map((goal) => goal.id));
  const t = tombs();
  const removedIds = [
    ...new Set([...(existing ?? []).map((r) => r.id as string).filter((id) => !keep.has(id)), ...t]),
  ].filter((id) => !keep.has(id));

  if (removedIds.length > 0) {
    const { data: gone, error } = await supabase
      .from("trading_goals")
      .delete()
      .eq("user_id", userId)
      .in("id", removedIds)
      .select("id");
    if (error) {
      console.error("Failed to delete goals", error);
      toast.error("Couldn't delete the goal on the server — will retry.");
    } else {
      // Confirm: anything still there after the delete means it was blocked.
      const { data: left } = await supabase.from("trading_goals").select("id").eq("user_id", userId).in("id", removedIds);
      const stillIds = new Set((left ?? []).map((r) => r.id as string));
      if (stillIds.size > 0) {
        console.error("Goal delete was blocked", gone);
        toast.error("Server refused to delete the goal. Please reload and try again.");
      }
      // The tombstone stays: a cloud read that began before this delete may still arrive with the old list.
      // It is dropped later, by a read that confirms the goal is really gone (see pullGoalsFromCloud).
    }
  }
  if (list.length > 0) {
    const { error } = await supabase.from("trading_goals").upsert(list.map((goal) => goalToRow(goal, userId)));
    if (error) console.error("Failed to save goals", error);
  }
  cloudGoalIds = keep;
}

/** Load authoritative goals and migrate any older browser-only goals once. */
export async function pullGoalsFromCloud(): Promise<Goal[]> {
  // Never overwrite local edits that are still being written to the cloud.
  if (pending > 0) await chain;
  const { data: authData } = await supabase.auth.getUser();
  const userId = authData.user?.id;
  if (!userId) return loadGoals();

  const rev0 = rev;
  const { data, error } = await supabase
    .from("trading_goals")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) {
    console.error("Failed to load goals", error);
    return loadGoals();
  }
  // Something was added, edited or deleted here while this read was on its way: its answer is stale, keep the local list.
  if (rev !== rev0 || pending > 0) return loadGoals();

  const dead = tombs();
  const inCloud = new Set(((data ?? []) as GoalRow[]).map((r) => r.id));
  const stillThere = new Set([...dead].filter((id) => inCloud.has(id)));
  if (stillThere.size !== dead.size) setTombs(stillThere); // drop tombstones the cloud has confirmed gone; keep (and retry) the rest
  const cloudGoals = ((data ?? []) as GoalRow[]).map(rowToGoal).filter((g) => !dead.has(g.id));
  if (stillThere.size > 0) void syncGoalsToCloud(cloudGoals); // finish any delete that never reached the server
  const localGoals = loadGoals();
  if (cloudGoals.length === 0 && localGoals.length > 0) {
    cloudGoalIds = new Set(localGoals.map((goal) => goal.id));
    const { error: migrationError } = await supabase
      .from("trading_goals")
      .upsert(localGoals.map((goal) => goalToRow(goal, userId)));
    if (!migrationError) return localGoals;
    console.error("Failed to migrate local goals", migrationError);
  }

  cloudGoalIds = new Set(cloudGoals.map((goal) => goal.id));
  nsSet(KEY, JSON.stringify(cloudGoals));
  window.dispatchEvent(new Event(EVT));
  return cloudGoals;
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

  const scoped = trades
    .filter((t) => {
      const date = new Date(t.datetime);
      return !Number.isNaN(date.getTime()) && inTimeframe(date, goal.timeframe);
    })
    .map((trade) => ({
      ...trade,
      // Older imports occasionally stored losses as positive values. Goal math
      // must always treat a loss as negative and a break-even as zero.
      returned:
        trade.status === "Loss"
          ? -Math.abs(trade.returned)
          : trade.status === "Break-Even"
            ? 0
            : trade.returned,
    }));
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
    case "Discipline Streak":
      // Streak is inherently all-time (consecutive clean trades), not scoped.
      cur = currentStreakValue(trades);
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
