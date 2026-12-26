/**
 * REALM SIGNATURE: the numbers. Same definitions as the dashboard (computeMetrics), plus profit factor, drawdown and the
 * "genome" that shapes the 3D form. Everything is deterministic: the same trades always give the same signature.
 */
import { computeMetrics, type Trade } from "@/lib/trades";

export type PeriodKind = "all" | "year" | "month" | "custom";
export type Period = { kind: PeriodKind; year: number; month: number; from: string; to: string };

export type MetricKey = "netPnL" | "winRate" | "trades" | "profitFactor" | "avgR" | "best" | "maxDD" | "period";
export const METRICS: { key: MetricKey; label: string }[] = [
  { key: "netPnL", label: "Net P&L" },
  { key: "winRate", label: "Win rate" },
  { key: "trades", label: "Total trades" },
  { key: "profitFactor", label: "Profit factor" },
  { key: "avgR", label: "Average R" },
  { key: "best", label: "Best trade" },
  { key: "maxDD", label: "Max drawdown" },
  { key: "period", label: "Trading period" },
];

export type SignatureStats = {
  netPnL: number;
  winRate: number;
  trades: number;
  profitFactor: number; // Infinity when there are wins and no losses, NaN when undefined
  avgR: number;
  best: number;
  maxDD: number; // zero or negative, money
  from: Date | null;
  to: Date | null;
  /** Cumulative P&L after each trade, oldest first. */
  curve: number[];
  /** R multiple (or sign) of each trade, oldest first. */
  rs: number[];
};

export function filterByPeriod(trades: Trade[], p: Period): Trade[] {
  if (p.kind === "all") return trades;
  return trades.filter((t) => {
    const d = new Date(t.datetime);
    if (p.kind === "year") return d.getFullYear() === p.year;
    if (p.kind === "month") return d.getFullYear() === p.year && d.getMonth() === p.month;
    const day = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    return (!p.from || day >= p.from) && (!p.to || day <= p.to);
  });
}

export function computeSignature(input: Trade[]): SignatureStats {
  const trades = [...input].sort((a, b) => +new Date(a.datetime) - +new Date(b.datetime) || a.id.localeCompare(b.id));
  const m = computeMetrics(trades);
  let gain = 0;
  let loss = 0;
  let run = 0;
  let peak = 0;
  let dd = 0;
  const curve: number[] = [];
  const rs: number[] = [];
  for (const t of trades) {
    const v = Number(t.returned) || 0;
    if (v > 0) gain += v;
    else loss -= v;
    run += v;
    peak = Math.max(peak, run);
    dd = Math.min(dd, run - peak);
    curve.push(run);
    rs.push(t.risked > 0 ? v / t.risked : Math.sign(v));
  }
  return {
    netPnL: m.netPnL,
    winRate: m.winRate,
    trades: m.total,
    profitFactor: loss > 0 ? gain / loss : gain > 0 ? Infinity : NaN,
    avgR: m.avgRR,
    best: m.maxWin,
    maxDD: dd,
    from: trades.length ? new Date(trades[0].datetime) : null,
    to: trades.length ? new Date(trades[trades.length - 1].datetime) : null,
    curve,
    rs,
  };
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export type Genome = {
  seed: number;
  serial: string;
  p: number; // knot windings
  q: number;
  m: number; // harmonic lobes
  n: number;
  strands: number;
  twist: number;
  coherence: number; // win rate: how tight the lines are
  turbulence: number; // drawdown: how disturbed the field is
  stretch: number; // average R: how tall the form is
  warmth: number; // 0 cyan/blue led, 1 violet led (net negative)
  particles: number; // grows with the number of trades
  equity: number[]; // 64 samples of the equity curve, 0..1
};

/** FNV-1a over the trades themselves, so any change in history changes the identity. */
function hash(trades: Trade[]): number {
  let h = 2166136261;
  const s = [...trades]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((t) => `${t.id}|${t.datetime}|${t.returned}|${t.risked}`)
    .join(";");
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function buildGenome(trades: Trade[], s: SignatureStats): Genome {
  const seed = hash(trades);
  const pf = Number.isFinite(s.profitFactor) ? s.profitFactor : s.profitFactor === Infinity ? 4 : 0;
  const gross = Math.max(1, ...s.curve.map(Math.abs));
  const pts = [0, ...s.curve];
  const lo = Math.min(...pts);
  const span = Math.max(1e-9, Math.max(...pts) - lo);
  const equity = Array.from({ length: 64 }, (_, i) => {
    const x = (i / 63) * (pts.length - 1);
    const a = Math.floor(x);
    const b = Math.min(pts.length - 1, a + 1);
    return (pts[a] + (pts[b] - pts[a]) * (x - a) - lo) / span;
  });
  const p = 2 + Math.floor(clamp(pf, 0, 3.99));
  let q = 3 + (seed % 5);
  if (q % p === 0) q += 1; // keeps the knot from collapsing onto itself
  return {
    seed,
    serial: seed.toString(16).toUpperCase().padStart(8, "0").replace(/^(.{4})/, "$1-"),
    p,
    q,
    m: 3 + ((seed >>> 8) % 5),
    n: 2 + ((seed >>> 12) % 5),
    strands: 18 + ((seed >>> 16) % 22),
    twist: 1 + ((seed >>> 20) % 4),
    coherence: clamp(s.winRate / 100, 0, 1),
    turbulence: clamp(Math.abs(s.maxDD) / gross, 0, 1),
    stretch: clamp((s.avgR + 1) / 3, 0, 1),
    warmth: s.netPnL < 0 ? 1 : 0,
    particles: Math.round(clamp(36000 + Math.log2(1 + s.trades) * 9000, 36000, 100000)),
    equity,
  };
}

export const money = (v: number) => {
  const a = Math.abs(v);
  const body = a >= 1e6 ? `${(a / 1e6).toFixed(2)}M` : a.toLocaleString("en-US", { maximumFractionDigits: a >= 1000 ? 0 : 2 });
  return `${v < 0 ? "−" : v > 0 ? "+" : ""}$${body}`;
};
export const dayLabel = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
