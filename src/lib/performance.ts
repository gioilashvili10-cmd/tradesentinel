import { computeMetrics, countsInRR, type Trade, type TradeStatus } from "./trades";

export interface PerfDimension {
  key: string;
  label: string;
  value: number;
  /** the real number behind the 0–100 score, e.g. "1.82" or "-$420" */
  detail?: string;
  /** short caption under the number, e.g. "12 W · 9 L" */
  note?: string;
}

export interface PerfScore {
  dimensions: PerfDimension[];
  score: number;
}

const usd = (n: number) => `${n < 0 ? "-" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;

export function computePerformanceScore(trades: Trade[]): PerfScore {
  const m = computeMetrics(trades);
  const wins = trades.filter((t) => t.status === "Win");
  const losses = trades.filter((t) => t.status === "Loss");

  const winPct = m.winRate;
  const gp = wins.reduce((s, t) => s + Math.max(0, t.returned), 0);
  const gl = Math.abs(losses.reduce((s, t) => s + Math.min(0, t.returned), 0));
  const pf = gl > 0 ? gp / gl : gp > 0 ? 3 : 0;
  const profitFactor = Math.min(100, (pf / 3) * 100);
  const aw = wins.length ? gp / wins.length : 0;
  const al = losses.length ? gl / losses.length : 0;
  const awl = al > 0 ? aw / al : aw > 0 ? 3 : 0;
  const avgWinLoss = Math.min(100, (awl / 3) * 100);

  // Consistency = how many of your trading days finished green (a std/mean ratio is ~0 for almost every real trader, which made this axis meaningless).
  const dayNet = new Map<string, number>();
  for (const t of trades) {
    const day = (t.datetime || "").slice(0, 10);
    dayNet.set(day, (dayNet.get(day) ?? 0) + t.returned);
  }
  const days = [...dayNet.values()];
  const consistency = days.length ? (days.filter((v) => v > 0).length / days.length) * 100 : 0;

  let peak = 0;
  let equity = 0;
  let mdd = 0;
  for (const t of [...trades].sort((a, b) => a.datetime.localeCompare(b.datetime))) {
    equity += t.returned;
    peak = Math.max(peak, equity);
    mdd = Math.max(mdd, peak - equity);
  }
  const totalGain = Math.max(1, m.netPnL > 0 ? m.netPnL : gp);
  const maxDrawdown = trades.length
    ? Math.max(0, Math.min(100, 100 - (mdd / totalGain) * 100))
    : 0;

  const rf = mdd > 0 ? m.netPnL / mdd : m.netPnL > 0 ? 3 : 0;
  const recovery = Math.max(0, Math.min(100, (rf / 3) * 100));

  const greenDays = days.filter((v) => v > 0).length;
  const dimensions: PerfDimension[] = [
    { key: "win", label: "Win %", value: winPct, detail: trades.length ? `${winPct.toFixed(0)}%` : "—", note: `${wins.length}W · ${losses.length}L` },
    { key: "pf", label: "Profit Factor", value: profitFactor, detail: gl > 0 ? pf.toFixed(2) : gp > 0 ? "∞" : "—", note: gl > 0 ? "profit per $1 lost" : "no losses yet" },
    { key: "awl", label: "Avg Win/Loss", value: avgWinLoss, detail: al > 0 ? `${awl.toFixed(2)}×` : aw > 0 ? "∞" : "—", note: wins.length || losses.length ? `${usd(aw)} / ${usd(-al)}` : "" },
    { key: "rec", label: "Recovery Factor", value: recovery, detail: mdd > 0 ? rf.toFixed(2) : m.netPnL > 0 ? "∞" : "—", note: "net P&L ÷ drawdown" },
    { key: "dd", label: "Max Drawdown", value: maxDrawdown, detail: trades.length ? usd(-mdd) : "—", note: "peak to trough" },
    { key: "cons", label: "Consistency", value: consistency, detail: days.length ? `${consistency.toFixed(0)}%` : "—", note: `${greenDays} of ${days.length} days green` },
  ];

  const score = trades.length
    ? dimensions.reduce((s, d) => s + d.value, 0) / dimensions.length
    : 0;

  return { dimensions, score };
}

/* ---------- Holding time efficiency ---------- */

function minutesBetween(entry?: string, exit?: string): number | null {
  if (!entry || !exit) return null;
  const [eh, em] = entry.split(":").map(Number);
  const [xh, xm] = exit.split(":").map(Number);
  if ([eh, em, xh, xm].some((v) => Number.isNaN(v))) return null;
  let diff = xh * 60 + xm - (eh * 60 + em);
  if (diff < 0) diff += 24 * 60;
  return diff;
}

export function avgHoldMinutes(trades: Trade[], status: TradeStatus): number | null {
  const samples: number[] = [];
  for (const t of trades) {
    if (t.status !== status) continue;
    const m = minutesBetween(t.entryTime, t.exitTime);
    if (m !== null && m > 0) samples.push(m);
  }
  if (!samples.length) return null;
  return samples.reduce((a, b) => a + b, 0) / samples.length;
}

export function formatHoldMinutes(min: number | null): string {
  if (min === null) return "—";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

/* ---------- Day-of-week breakdown ---------- */

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export interface WeekdayStat {
  day: Weekday;
  count: number;
  netPnL: number;
  winRate: number;
}

export function weekdayBreakdown(trades: Trade[]): WeekdayStat[] {
  const buckets: Record<Weekday, Trade[]> = {
    Mon: [], Tue: [], Wed: [], Thu: [], Fri: [],
  };
  for (const t of trades) {
    const d = new Date(t.datetime);
    const idx = d.getDay(); // 0=Sun..6=Sat
    if (idx < 1 || idx > 5) continue;
    const key = WEEKDAYS[idx - 1];
    buckets[key].push(t);
  }
  return WEEKDAYS.map((day) => {
    const list = buckets[day];
    const closed = list.filter((t) => countsInRR(t.status));
    const wins = list.filter((t) => t.status === "Win").length;
    return {
      day,
      count: list.length,
      netPnL: list.reduce((s, t) => s + t.returned, 0),
      winRate: closed.length ? (wins / closed.length) * 100 : 0,
    };
  });
}

/* ---------- Risk-Reward Realization Score ---------- */
// Compares actual P/L on wins to the planned R (using avg of all closed-trade R:R as baseline)
// Score = (avgActualR on wins) / (target 2R baseline) × 100. Capped 0–200.
export function rrRealizationScore(trades: Trade[]): number {
  const wins = trades.filter((t) => t.status === "Win" && t.risked > 0);
  if (!wins.length) return 0;
  const actualR = wins.map((t) => t.returned / t.risked);
  const avg = actualR.reduce((a, b) => a + b, 0) / actualR.length;
  // Anchor: planned R for a quality setup is 2R. >100% means cutting fat winners.
  const score = (avg / 2) * 100;
  return Math.max(0, Math.min(200, score));
}
