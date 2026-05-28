import { computeMetrics, type Trade } from "./trades";

export interface PerfDimension {
  key: string;
  label: string;
  value: number; // 0..100
}

export interface PerfScore {
  dimensions: PerfDimension[];
  score: number; // 0..100
}

export function computePerformanceScore(trades: Trade[]): PerfScore {
  const m = computeMetrics(trades);
  const wins = trades.filter((t) => t.status === "Win");
  const losses = trades.filter((t) => t.status === "Loss");

  // Win %
  const winPct = m.winRate;

  // Profit factor = gross profit / gross loss
  const gp = wins.reduce((s, t) => s + Math.max(0, t.returned), 0);
  const gl = Math.abs(losses.reduce((s, t) => s + Math.min(0, t.returned), 0));
  const pf = gl > 0 ? gp / gl : gp > 0 ? 3 : 0;
  const profitFactor = Math.min(100, (pf / 3) * 100);

  // Avg win / avg loss
  const aw = wins.length ? gp / wins.length : 0;
  const al = losses.length ? gl / losses.length : 0;
  const awl = al > 0 ? aw / al : aw > 0 ? 3 : 0;
  const avgWinLoss = Math.min(100, (awl / 3) * 100);

  // Consistency: 100 - normalized std dev of returns
  const returns = trades.map((t) => t.returned);
  const mean = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
  const variance = returns.length
    ? returns.reduce((s, r) => s + (r - mean) ** 2, 0) / returns.length
    : 0;
  const std = Math.sqrt(variance);
  const scale = Math.max(Math.abs(mean), 1);
  const consistency = trades.length
    ? Math.max(0, Math.min(100, 100 - (std / (scale * 2)) * 100))
    : 0;

  // Max drawdown: running equity drawdown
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

  // Recovery factor = net profit / max drawdown
  const rf = mdd > 0 ? m.netPnL / mdd : m.netPnL > 0 ? 3 : 0;
  const recovery = Math.max(0, Math.min(100, (rf / 3) * 100));

  const dimensions: PerfDimension[] = [
    { key: "win", label: "Win %", value: winPct },
    { key: "pf", label: "Profit Factor", value: profitFactor },
    { key: "awl", label: "Avg Win/Loss", value: avgWinLoss },
    { key: "rec", label: "Recovery Factor", value: recovery },
    { key: "dd", label: "Max Drawdown", value: maxDrawdown },
    { key: "cons", label: "Consistency", value: consistency },
  ];

  const score = trades.length
    ? dimensions.reduce((s, d) => s + d.value, 0) / dimensions.length
    : 0;

  return { dimensions, score };
}
