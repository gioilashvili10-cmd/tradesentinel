/** Prop-firm evaluation rules for a backtest session (data + presets; the checks live in engine.ts). */
export type TrailMode = "intraday" | "eod" | "static";

export interface PropRules {
  enabled: boolean;
  preset: string;
  /** Profit needed to pass ($ above the starting balance; 0 = none). */
  target: number;
  /** Max loss / max drawdown ($). */
  maxLoss: number;
  /** trailing on unrealised peak, trailing on end-of-day balance, or fixed from the start balance. */
  trail: TrailMode;
  /** Trailing stops once the floor reaches the starting balance. */
  lock: boolean;
  /** Daily loss limit ($; 0 = none). */
  dll: number;
  /** What a breach of the daily loss limit does. */
  dllAction: "lock" | "fail";
  /** Max position size (contracts; 0 = no limit). */
  maxContracts: number;
  /** After a pass or a fail: start a fresh account and keep replaying instead of stopping. */
  autoRestart: boolean;
  /** Where the new attempt begins: right here, the next trading day or the next week. */
  restartSkip: "none" | "day" | "week";
}

export interface AttemptRec {
  n: number;
  result: "passed" | "failed";
  reason: string;
  from: number;
  to: number;
  profit: number;
}

export interface PropState {
  /** Highest equity (or end-of-day balance) the trailing floor follows. */
  peak: number;
  /** Trading day (17:00 New York rollover) the counters belong to. */
  dayKey: string;
  /** Balance at the start of the trading day. */
  dayStart: number;
  status: "active" | "locked" | "passed" | "failed";
  reason?: string;
  at?: number;
  /** When this attempt began. */
  since?: number;
}

export const DEFAULT_RULES: PropRules = { enabled: false, preset: "custom", target: 3000, maxLoss: 2000, trail: "eod", lock: true, dll: 0, dllAction: "lock", maxContracts: 0, autoRestart: false, restartSkip: "none" };

const r50 = (n: number) => Math.round(n / 50) * 50;

export const PRESETS: { id: string; name: string; make: (balance: number) => Omit<PropRules, "enabled" | "preset"> }[] = [
  { id: "topstep", name: "Topstep Combine", make: (b) => ({ target: r50(b * 0.06), maxLoss: r50(b * 0.04), trail: "eod", lock: true, dll: r50(b * 0.02), dllAction: "lock", maxContracts: 0, autoRestart: false, restartSkip: "none" }) },
  { id: "apex", name: "Apex Trader Funding", make: (b) => ({ target: r50(b * 0.06), maxLoss: r50(b * 0.05), trail: "intraday", lock: true, dll: 0, dllAction: "lock", maxContracts: 0, autoRestart: false, restartSkip: "none" }) },
  { id: "ftmo", name: "FTMO Challenge", make: (b) => ({ target: r50(b * 0.1), maxLoss: r50(b * 0.1), trail: "static", lock: false, dll: r50(b * 0.05), dllAction: "fail", maxContracts: 0, autoRestart: false, restartSkip: "none" }) },
];

export function applyPreset(id: string, balance: number, cur: PropRules): PropRules {
  const p = PRESETS.find((x) => x.id === id);
  return p ? { ...cur, ...p.make(balance), autoRestart: cur.autoRestart, restartSkip: cur.restartSkip, preset: id } : { ...cur, preset: "custom" };
}

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
/** Trading-day key: the day rolls at 17:00 New York time (CME futures session). */
export function dayKeyOf(t: number): string {
  const parts = fmt.formatToParts(new Date(t));
  const g = (k: string) => Number(parts.find((p) => p.type === k)?.value ?? 0);
  const y = g("year"), m = g("month"), d = g("day"), h = g("hour");
  return new Date(Date.UTC(y, m - 1, d + (h >= 17 ? 1 : 0))).toISOString().slice(0, 10);
}

/** Current liquidation floor for the account. */
export function floorOf(r: PropRules, start: number, peak: number): number {
  if (r.trail === "static") return start - r.maxLoss;
  const f = peak - r.maxLoss;
  return r.lock ? Math.min(f, start) : f;
}
