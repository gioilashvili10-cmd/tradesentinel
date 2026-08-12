import { nsGet, nsSet } from "./storage";
import { loadTrades, type Confluence, type Direction, type Session, type Trade } from "./trades";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface Strategy {
  id: string;
  name: string;
  icon?: string;
  ticker?: string;
  direction?: Direction;
  session?: Session;
  defaultRisk?: number;
  defaultRR?: number;
  confluences?: Confluence[];
  tags?: string[];
  notes?: string;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}


export interface StrategyMetrics {
  totalTrades: number;
  wins: number;
  losses: number;
  breakEvens: number;
  winRate: number;
  netPnL: number;
  avgRR: number;
  profitFactor: number;
  maxWin: number;
  maxLoss: number;
  lastUsedAt?: string;
}

const KEY = "ts-strategies-v1";

export const STRATEGY_EMOJIS = [
  "⚡", "🎯", "🔥", "🚀", "📈", "📉", "💎", "🥇", "🐂", "🐻",
  "🧠", "🧲", "🧿", "🔮", "🌊", "🏔️", "🌙", "☀️", "⏰", "🔔",
  "🛡️", "⚔️", "🔑", "🧩", "🎲", "🎰", "🧪", "🌱", "🌿", "🍀",
] as const;

export function loadStrategies(): Strategy[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = nsGet(KEY);
    const parsed = raw ? (JSON.parse(raw) as Strategy[]) : [];
    return parsed.filter((s) => s && s.id && s.name).sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export function saveStrategies(list: Strategy[]) {
  if (typeof window === "undefined") return;
  nsSet(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event("ts-strategies-change"));
}

export function createStrategy(partial: Omit<Strategy, "id" | "createdAt" | "active">): Strategy {
  const now = new Date().toISOString();
  const strategy: Strategy = {
    ...partial,
    id: crypto.randomUUID(),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  const next = [strategy, ...loadStrategies()];
  saveStrategies(next);
  syncStrategiesToCloud();
  return strategy;
}

export function updateStrategy(id: string, changes: Partial<Strategy>): Strategy | null {
  const list = loadStrategies();
  const idx = list.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  const updated = { ...list[idx], ...changes, updatedAt: new Date().toISOString() };
  list[idx] = updated;
  saveStrategies(list);
  syncStrategiesToCloud();
  return updated;
}

export function deleteStrategy(id: string): boolean {
  const list = loadStrategies();
  const next = list.filter((s) => s.id !== id);
  if (next.length === list.length) return false;
  saveStrategies(next);
  syncStrategiesToCloud();
  return true;
}

export function getStrategyById(id: string): Strategy | undefined {
  return loadStrategies().find((s) => s.id === id);
}

export function duplicateStrategy(id: string): Strategy | null {
  const source = getStrategyById(id);
  if (!source) return null;
  const { id: _, createdAt: __, updatedAt: ___, name, ...rest } = source;
  return createStrategy({ ...rest, name: `${name} (Copy)` });
}

export function tradeCountForStrategy(strategyId: string): number {
  return loadTrades(false).filter((t) => t.strategyId === strategyId).length;
}

export function computeStrategyMetrics(strategyId: string, trades?: Trade[]): StrategyMetrics {
  const list = (trades ?? loadTrades(false)).filter((t) => t.strategyId === strategyId);
  const wins = list.filter((t) => t.status === "Win");
  const losses = list.filter((t) => t.status === "Loss");
  const breakEvens = list.filter((t) => t.status === "Break-Even");
  const closed = wins.length + losses.length;

  const winRate = list.length ? (wins.length / list.length) * 100 : 0;
  const netPnL = list.reduce((sum, t) => sum + t.returned, 0);

  const rrValues = wins
    .filter((t) => t.risked > 0)
    .map((t) => t.returned / t.risked);
  const avgRR = rrValues.length ? rrValues.reduce((a, b) => a + b, 0) / rrValues.length : 0;

  const grossProfit = wins.reduce((sum, t) => sum + Math.max(0, t.returned), 0);
  const grossLoss = Math.abs(losses.reduce((sum, t) => sum + Math.min(0, t.returned), 0));
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;

  const maxWin = list.reduce((m, t) => Math.max(m, t.returned), 0);
  const maxLoss = list.reduce((m, t) => Math.min(m, t.returned), 0);

  const last = [...list].sort((a, b) => b.datetime.localeCompare(a.datetime))[0];

  return {
    totalTrades: list.length,
    wins: wins.length,
    losses: losses.length,
    breakEvens: breakEvens.length,
    winRate,
    netPnL,
    avgRR,
    profitFactor,
    maxWin,
    maxLoss,
    lastUsedAt: last?.datetime,
  };
}

export function buildTradeFromStrategy(strategy: Strategy): Partial<Trade> {
  return {
    ticker: strategy.ticker ?? "",
    direction: strategy.direction ?? "Long",
    session: strategy.session ?? "London",
    risked: strategy.defaultRisk ?? 0,
    confluences: strategy.confluences?.length ? strategy.confluences : undefined,
    psychTags: strategy.tags?.length ? strategy.tags : undefined,
    notes: strategy.notes ?? undefined,
    strategyId: strategy.id,
  };
}

export function onStrategiesChange(callback: () => void) {
  const handler = () => callback();
  window.addEventListener("ts-strategies-change", handler);
  return () => window.removeEventListener("ts-strategies-change", handler);
}

export function strategyName(id: string | undefined): string | undefined {
  if (!id) return undefined;
  return getStrategyById(id)?.name;
}

// Cloud sync helpers (parallels cloudSync.ts)
const STRATEGY_KEY = "ts-strategies-v1";
let prevStrategyIds = new Set<string>();
let strategiesCloudInit = false;

type StrategyRow = {
  id: string;
  user_id: string;
  name: string;
  icon: string | null;
  ticker: string | null;
  direction: string | null;
  session: string | null;
  default_risk: number;
  default_rr: number;
  confluences: string[] | null;
  tags: string[] | null;
  notes: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};

function rowToStrategy(r: StrategyRow): Strategy {
  return {
    id: r.id,
    name: r.name,
    icon: r.icon ?? undefined,
    ticker: r.ticker ?? undefined,
    direction: (r.direction as Direction) ?? undefined,
    session: (r.session as Session) ?? undefined,
    defaultRisk: Number(r.default_risk) || 0,
    defaultRR: Number(r.default_rr) || 0,
    confluences: (r.confluences as Confluence[]) ?? undefined,
    tags: r.tags ?? undefined,
    notes: r.notes ?? undefined,
    active: r.active,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}


function strategyToRow(s: Strategy, userId: string): StrategyRow {
  return {
    id: s.id,
    user_id: userId,
    name: s.name,
    icon: s.icon ?? null,
    ticker: s.ticker ?? null,
    direction: s.direction ?? null,
    session: s.session ?? null,
    default_risk: s.defaultRisk ?? 0,
    default_rr: s.defaultRR ?? 0,
    confluences: s.confluences ?? null,
    tags: s.tags ?? null,
    notes: s.notes ?? null,
    active: s.active,
    created_at: s.createdAt,
    updated_at: s.updatedAt ?? s.createdAt,
  };
}

export async function pullStrategiesFromCloud(userId: string) {
  if (typeof window === "undefined") return;
  try {
    const { data, error } = await supabase.from("strategies").select("*").eq("user_id", userId);
    if (error) {
      console.error("pull strategies", error);
      return;
    }
    const rows = (data ?? []) as StrategyRow[];
    const cloud = rows.map(rowToStrategy);
    const local = loadStrategies();

    // Backfill only if cloud empty and local has data
    if (cloud.length === 0 && local.length > 0) {
      const { error: upsertErr } = await supabase
        .from("strategies")
        .upsert(local.map((s) => strategyToRow(s, userId)));
      if (upsertErr) console.error("backfill strategies", upsertErr);
      else {
        cloud.push(...local);
      }
    }

    prevStrategyIds = new Set(cloud.map((s) => s.id));
    saveStrategies(cloud);
    strategiesCloudInit = true;
  } catch (e) {
    console.error("pull strategies failed", e);
  }
}

export async function syncStrategiesToCloud() {
  try {
    const { data } = await supabase.auth.getUser();
    const userId = data.user?.id;
    if (!userId) return;

    const list = loadStrategies();
    const nextIds = new Set(list.map((s) => s.id));
    const toDelete = [...prevStrategyIds].filter((id) => !nextIds.has(id));
    prevStrategyIds = nextIds;

    if (list.length > 0) {
      const { error } = await supabase
        .from("strategies")
        .upsert(list.map((s) => strategyToRow(s, userId)));
      if (error) {
        console.error("push strategies upsert", error);
        toast.error(`Strategy sync failed: ${error.message}`);
      }
    }
    if (toDelete.length > 0) {
      const { error } = await supabase.from("strategies").delete().in("id", toDelete);
      if (error) {
        console.error("push strategies delete", error);
        toast.error(`Strategy delete failed: ${error.message}`);
      }
    }
  } catch (e) {
    console.error("push strategies failed", e);
    toast.error("Couldn't sync strategies to cloud");
  }
}

export function clearStrategyCloudState() {
  prevStrategyIds = new Set();
  strategiesCloudInit = false;
}
