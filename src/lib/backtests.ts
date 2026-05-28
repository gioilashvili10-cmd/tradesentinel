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
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as BacktestSession[]) : [];
  } catch {
    return [];
  }
}

export function saveBacktests(s: BacktestSession[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify(s));
}
