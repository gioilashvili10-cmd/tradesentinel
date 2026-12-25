/** Every number on the dashboard, worked out from the journal's own trades. Nothing here is a placeholder: when there is
 *  not enough data for a figure it is `null`, and the card shows a dash. */
import { buildCompliance, loadDisciplineSettings, loadReviews, loadRules } from "@/lib/discipline";
import { tradeStrategy, tradeTimeframe, type Trade } from "@/lib/trades";

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function money(n: number, opts: { signed?: boolean; cents?: boolean } = {}): string {
  const d = opts.cents ? 2 : 0;
  const body = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  return `${n < 0 ? "−" : opts.signed && n > 0 ? "+" : ""}$${body}`;
}
export const compactMoney = (n: number) => (Math.abs(n) >= 1000 ? `${n < 0 ? "−" : ""}$${(Math.abs(n) / 1000).toFixed(1)}K` : money(n));

const time = (t: Trade) => new Date(t.datetime).getTime();
const pad = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKeyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

const decided = (list: Trade[]) => list.filter((t) => t.status === "Win" || t.status === "Loss");
const sum = (list: Trade[]) => list.reduce((s, t) => s + t.returned, 0);

export function profitFactor(trades: Trade[]) {
  const win = sum(trades.filter((t) => t.returned > 0));
  const loss = Math.abs(sum(trades.filter((t) => t.returned < 0)));
  return { win, loss, value: loss > 0 ? win / loss : null };
}

export function winRate(trades: Trade[]) {
  const all = decided(trades);
  const wins = all.filter((t) => t.status === "Win").length;
  const today = decided(trades.filter((t) => dayKey(new Date(t.datetime)) === dayKey(new Date())));
  const todayWins = today.filter((t) => t.status === "Win").length;
  return { value: all.length ? (wins / all.length) * 100 : null, wins, total: all.length, todayWins, todayTotal: today.length };
}

export function narrative(trades: Trade[]) {
  const tagged = trades.filter((t) => typeof t.narrativeCorrect === "boolean");
  const right = tagged.filter((t) => t.narrativeCorrect).length;
  return { value: tagged.length ? (right / tagged.length) * 100 : null, right, total: tagged.length };
}

export function riskReward(trades: Trade[]) {
  const wins = trades.filter((t) => t.returned > 0);
  const losses = trades.filter((t) => t.returned < 0);
  const avgWin = wins.length ? sum(wins) / wins.length : null;
  const avgLoss = losses.length ? Math.abs(sum(losses)) / losses.length : null;
  return { avgWin, avgLoss, ratio: avgWin !== null && avgLoss ? avgWin / avgLoss : null };
}

/** How many of the reviewed trades kept the rules (Discipline page). */
export function ruleKeeping(trades: Trade[]): number | null {
  const items = buildCompliance(trades, loadReviews(), loadRules(), loadDisciplineSettings().strictMode).filter((i) => i.state !== "unreviewed");
  return items.length ? (items.filter((i) => i.state === "compliant").length / items.length) * 100 : null;
}

const HOT_HEADS = /fomo|greed|anxi|revenge|tilt|impuls|fear/i;

export type RadarAxis = { label: [string, string?]; value: number | null; hint: string };

export function radarAxes(trades: Trade[]): RadarAxis[] {
  // discipline: from rule reviews; without any, from the psychology tags
  let discipline = ruleKeeping(trades);
  if (discipline === null) {
    const tagged = trades.filter((t) => t.emotion || t.psychTags?.length);
    if (tagged.length) discipline = (tagged.filter((t) => ![t.emotion ?? "", ...(t.psychTags ?? [])].some((s) => HOT_HEADS.test(s))).length / tagged.length) * 100;
  }

  const risked = trades.filter((t) => t.risked > 0 && t.returned < 0);
  const anyRisk = trades.some((t) => t.risked > 0);
  const risk = risked.length ? (risked.filter((t) => -t.returned <= t.risked * 1.05).length / risked.length) * 100 : anyRisk ? 100 : null;

  const days = new Map<string, Trade[]>();
  for (const t of trades) {
    const k = dayKey(new Date(t.datetime));
    days.set(k, [...(days.get(k) ?? []), t]);
  }
  const perDay = [...days.values()];
  const consistency = perDay.length ? (perDay.filter((d) => sum(d) > 0).length / perDay.length) * 100 : null;

  const ideas = decided(trades.filter((t) => t.narrativeCorrect === true));
  const execution = ideas.length ? (ideas.filter((t) => t.status === "Win").length / ideas.length) * 100 : null;

  const counts = perDay.map((d) => d.length).sort((a, b) => a - b);
  const limit = Math.max(3, Math.round((counts[Math.floor(counts.length / 2)] ?? 0) * 1.5));
  const volume = counts.length ? (counts.filter((n) => n <= limit).length / counts.length) * 100 : null;

  return [
    { label: ["Discipline"], value: discipline, hint: "Trades that kept your rules (or had no FOMO / greed tag)" },
    { label: ["Risk", "Management"], value: risk, hint: "Losses that stayed within the amount you risked" },
    { label: ["Consistency"], value: consistency, hint: "Trading days that closed green" },
    { label: ["Execution Quality"], value: execution, hint: "Correct ideas that became winning trades" },
    { label: ["Volume", "Control"], value: volume, hint: `Days with no more than ${limit} trades` },
  ];
}

export type Grain = "month" | "week" | "day";
export type Bucket = { key: string; label: string; title: string; pnl: number; n: number };

const weekStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));

/** The last seven months, weeks (from Monday) or days, oldest first. */
export function buckets(trades: Trade[], grain: Grain, now = new Date()): Bucket[] {
  const keyOf = (d: Date) => (grain === "month" ? monthKeyOf(d) : grain === "week" ? dayKey(weekStart(d)) : dayKey(d));
  const list = Array.from({ length: 7 }, (_, i) => {
    const back = 6 - i;
    const start =
      grain === "month" ? new Date(now.getFullYear(), now.getMonth() - back, 1)
      : grain === "week" ? new Date(weekStart(now).getFullYear(), weekStart(now).getMonth(), weekStart(now).getDate() - back * 7)
      : new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    const short = `${MONTHS[start.getMonth()]} ${start.getDate()}`;
    return {
      key: keyOf(start),
      label: grain === "month" ? MONTHS[start.getMonth()] : grain === "week" ? short : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][start.getDay()],
      title: grain === "month" ? `${MONTHS[start.getMonth()]} ${start.getFullYear()}` : grain === "week" ? `Week of ${short}` : short,
      pnl: 0,
      n: 0,
    };
  });
  const byKey = new Map(list.map((b) => [b.key, b]));
  for (const t of trades) {
    const d = new Date(t.datetime);
    if (Number.isNaN(d.getTime())) continue;
    const b = byKey.get(keyOf(d));
    if (b) { b.pnl += t.returned; b.n += 1; }
  }
  return list;
}

export type Strategy = { name: string; sub: string; winRate: number | null; pnl: number; n: number };

export function strategies(trades: Trade[]): Strategy[] {
  const by = new Map<string, Trade[]>();
  for (const t of trades) {
    const s = tradeStrategy(t);
    if (s) by.set(s, [...(by.get(s) ?? []), t]);
  }
  return [...by.entries()]
    .map(([name, list]) => {
      const d = decided(list);
      const frames = [...new Set(list.map((t) => tradeTimeframe(t)).filter(Boolean))];
      return { name, sub: frames.join(", "), winRate: d.length ? (d.filter((t) => t.status === "Win").length / d.length) * 100 : null, pnl: sum(list), n: list.length };
    })
    .sort((a, b) => b.pnl - a.pnl)
    .slice(0, 4);
}

/** The line under the big figure: the run you are on, the deepest dip inside the period, and its best trade. */
export function periodFacts(all: Trade[], inPeriod: Trade[]) {
  const newest = decided(all).sort((a, b) => time(b) - time(a));
  let streak = 0;
  while (streak < newest.length && newest[streak].status === newest[0].status) streak += 1;
  let run = 0, peak = 0, drawdown = 0;
  for (const t of [...inPeriod].sort((a, b) => time(a) - time(b))) {
    run += t.returned;
    peak = Math.max(peak, run);
    drawdown = Math.max(drawdown, peak - run);
  }
  const top = inPeriod.reduce<Trade | null>((best, t) => (t.returned > 0 && (!best || t.returned > best.returned) ? t : best), null);
  return { streak, streakWon: newest[0]?.status === "Win", drawdown, top };
}
