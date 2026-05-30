import { nsGet, nsSet } from "./storage";

export interface BacktestSession {
  id: string;
  datetime: string;
  strategy: string;
  totalTrades: number;
  winRate: number;
  notes?: string;
}

const KEY = "trading-journal-backtests-v1";

export function loadBacktests(): BacktestSession[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = nsGet(KEY);
    return raw ? (JSON.parse(raw) as BacktestSession[]) : [];
  } catch {
    return [];
  }
}

export function saveBacktests(s: BacktestSession[]) {
  if (typeof window === "undefined") return;
  nsSet(KEY, JSON.stringify(s));
}
