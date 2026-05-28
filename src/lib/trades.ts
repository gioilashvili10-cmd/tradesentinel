export type TradeStatus = "Win" | "Loss" | "Break-Even";
export type Direction = "Long" | "Short";
export type Emotion = "Patient" | "FOMO" | "Anxious" | "Disciplined" | "Confident" | "Greedy";

export interface Trade {
  id: string;
  datetime: string;
  ticker: string;
  direction: Direction;
  status: TradeStatus;
  risked: number;
  returned: number; // signed P/L in $
  notes?: string;
  emotion?: Emotion;
}

export interface Metrics {
  winRate: number;
  maxWin: number;
  maxLoss: number;
  avgRR: number;
  netPnL: number;
  total: number;
  wins: number;
  losses: number;
}

export function computeMetrics(trades: Trade[]): Metrics {
  const closed = trades.filter((t) => t.status !== "Break-Even");
  const wins = trades.filter((t) => t.status === "Win");
  const losses = trades.filter((t) => t.status === "Loss");
  const winRate = closed.length ? (wins.length / closed.length) * 100 : 0;
  const maxWin = trades.reduce((m, t) => Math.max(m, t.returned), 0);
  const maxLoss = trades.reduce((m, t) => Math.min(m, t.returned), 0);
  const rrValues = closed
    .filter((t) => t.risked > 0)
    .map((t) => Math.abs(t.returned) / t.risked);
  const avgRR = rrValues.length ? rrValues.reduce((a, b) => a + b, 0) / rrValues.length : 0;
  const netPnL = trades.reduce((s, t) => s + t.returned, 0);
  return {
    winRate,
    maxWin,
    maxLoss,
    avgRR,
    netPnL,
    total: trades.length,
    wins: wins.length,
    losses: losses.length,
  };
}

const KEY = "trading-journal-trades-v1";

export function loadTrades(): Trade[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Trade[]) : [];
  } catch {
    return [];
  }
}

export function saveTrades(trades: Trade[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify(trades));
}
