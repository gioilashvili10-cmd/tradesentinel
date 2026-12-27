import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Raw = { t: number; o: number; h: number; l: number; c: number; v?: number };
const DAY = 86_400_000;

/** Yahoo keeps 1-minute bars ~30 days (max 7 per request) and 5-minute bars ~60 days (max 60 per request). */
const RANGES = {
  "5d": { days: 5, interval: "1m" as const },
  "2w": { days: 14, interval: "1m" as const },
  "4w": { days: 28, interval: "1m" as const },
  "8w": { days: 58, interval: "5m" as const },
};

const cache = new Map<string, { at: number; bars: Raw[]; interval: number; pointValue?: number }>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One Yahoo request. "No data in this window" (weekend, holiday, 404) is an empty list; a rate limit, a server error or a
 * network failure is retried and then thrown, so a failed piece can never silently leave a hole in the candles.
 */
async function chunk(sym: string, interval: "1m" | "5m" | "1h" | "1d", from: number, to: number): Promise<Raw[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${Math.floor(from / 1000)}&period2=${Math.floor(to / 1000)}&interval=${interval}&includePrePost=true`;
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) return [];
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) return [];
      const json = (await res.json()) as {
        chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: Array<{ open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[]; volume?: (number | null)[] }> } }> };
      };
      const r = json.chart?.result?.[0];
      const q = r?.indicators?.quote?.[0];
      if (!r?.timestamp || !q) return [];
      const out: Raw[] = [];
      r.timestamp.forEach((ts, i) => {
        const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
        if (o == null || h == null || l == null || c == null) return;
        if (!(o > 0 && h > 0 && l > 0 && c > 0)) return;
        // Yahoo sometimes returns a close above the high (or open below the low): make the candle consistent
        out.push({ t: ts * 1000, o, h: Math.max(h, o, c, l), l: Math.min(l, o, c, h), c, v: q.volume?.[i] ?? undefined });
      });
      return out;
    } catch (e) {
      lastErr = e;
      await sleep(700 * (attempt + 1));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Yahoo request failed");
}

/** Run the pieces a few at a time (Yahoo rate-limits bursts). */
async function pool<T>(jobs: (() => Promise<T>)[], size = 3): Promise<T[]> {
  const out: T[] = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, async () => {
    while (next < jobs.length) { const k = next++; out[k] = await jobs[k](); }
  }));
  return out;
}

const FX_CONV: Record<string, { pair: string; inv: boolean }> = {
  JPY: { pair: "USDJPY=X", inv: true }, CAD: { pair: "USDCAD=X", inv: true }, CHF: { pair: "USDCHF=X", inv: true },
  EUR: { pair: "EURUSD=X", inv: false }, GBP: { pair: "GBPUSD=X", inv: false }, AUD: { pair: "AUDUSD=X", inv: false }, NZD: { pair: "NZDUSD=X", inv: false },
};
const fxCache = new Map<string, { at: number; v: number }>();
/** $ per 1.0 price move of a standard lot (100,000 units) of a forex pair = 100,000 × USD value of one quote-currency unit. */
async function fxPointValue(sym: string): Promise<number | null> {
  const m = /^([A-Z]{3})([A-Z]{3})=X$/.exec(sym);
  if (!m) return null;
  if (m[2] === "USD") return 100_000;
  const conv = FX_CONV[m[2]];
  if (!conv) return null;
  const hit = fxCache.get(conv.pair);
  if (hit && Date.now() - hit.at < 3_600_000) return Math.round(100_000 * hit.v * 100) / 100;
  try {
    const d = await chunk(conv.pair, "1d", Date.now() - 10 * DAY, Date.now());
    const last = d[d.length - 1]?.c;
    if (!last || !(last > 0)) return null;
    const v = conv.inv ? 1 / last : last;
    fxCache.set(conv.pair, { at: Date.now(), v });
    return Math.round(100_000 * v * 100) / 100;
  } catch {
    return null;
  }
}

/** Historical candles for the replay: stitches several Yahoo requests into one series. */
export const fetchBacktestBars = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ symbol: z.string().regex(/^[A-Za-z0-9.=^_-]{1,20}$/), range: z.enum(["5d", "2w", "4w", "8w"]) }))
  .handler(async ({ data }) => {
    const key = `${data.symbol}|${data.range}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60_000) return { ok: true as const, bars: hit.bars, intervalMin: hit.interval, pointValue: hit.pointValue };
    const { days, interval } = RANGES[data.range];
    const step = interval === "1m" ? 7 * DAY : 58 * DAY;
    const now = Date.now();
    const start = now - days * DAY;
    const jobs: (() => Promise<Raw[]>)[] = [];
    for (let a = start; a < now; a += step) {
      const from = a, to = Math.min(now, a + step);
      jobs.push(() => chunk(data.symbol, interval, from, to));
    }
    let all: Raw[] = [];
    try {
      all = (await pool(jobs)).flat();
    } catch {
      return { ok: false as const, error: "source_error" as const };
    }
    all.sort((x, y) => x.t - y.t);
    const bars = all.filter((b, i) => i === 0 || b.t !== all[i - 1].t);
    if (bars.length < 100) return { ok: false as const, error: "no_data" as const };
    const intervalMin = interval === "1m" ? 1 : 5;
    const pointValue = data.symbol.endsWith("=X") ? (await fxPointValue(data.symbol)) ?? undefined : undefined;
    cache.set(key, { at: Date.now(), bars, interval: intervalMin, pointValue });
    return { ok: true as const, bars, intervalMin, pointValue };
  });

/** How many days back Yahoo keeps each candle size. */
const KEPT = { "1m": 29, "5m": 59, "1h": 729, "1d": 20_000 } as const;
const windowCache = new Map<string, { at: number; bars: Raw[] }>();

/** Candles of one size around a given moment: the chart of a logged trade. */
export const fetchWindowBars = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ symbol: z.string().regex(/^[A-Za-z0-9.=^_-]{1,20}$/), interval: z.enum(["1m", "5m", "1h", "1d"]), from: z.number().finite(), to: z.number().finite() }))
  .handler(async ({ data }) => {
    const now = Date.now();
    const from = Math.max(data.from, now - KEPT[data.interval] * DAY);
    const to = Math.min(data.to, now);
    if (!(to - from >= 60_000) || to - from > 400 * DAY) return { ok: true as const, bars: [] as Raw[] };
    const key = `${data.symbol}|${data.interval}|${Math.floor(data.from / 60_000)}|${Math.floor(data.to / 60_000)}`;
    const hit = windowCache.get(key);
    if (hit && now - hit.at < 10 * 60_000) return { ok: true as const, bars: hit.bars };
    const step = data.interval === "1m" ? 7 * DAY : to - from;
    const jobs: (() => Promise<Raw[]>)[] = [];
    for (let a = from; a < to; a += step) {
      const x = a, y = Math.min(to, a + step);
      jobs.push(() => chunk(data.symbol, data.interval, x, y));
    }
    let all: Raw[] = [];
    try {
      all = (await pool(jobs)).flat();
    } catch {
      return { ok: false as const, bars: [] as Raw[] };
    }
    all.sort((x, y) => x.t - y.t);
    const bars = all.filter((b, i) => i === 0 || b.t !== all[i - 1].t);
    if (windowCache.size > 200) windowCache.clear();
    windowCache.set(key, { at: now, bars });
    return { ok: true as const, bars };
  });

const dailyCache = new Map<string, { at: number; bars: Raw[] }>();

/**
 * Daily candles from the start of Yahoo's history (Nasdaq futures: Sept 2000) up to `to` (exclusive) —
 * the oldest tier of the chart's history, for years before the minute/hour data begins.
 */
export const fetchDailyHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ symbol: z.string().regex(/^[A-Za-z0-9.=^_-]{1,20}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
  .handler(async ({ data, context }) => {
    // The backtester is admin-only
    const { isAdminUser } = await import("@/lib/admin-role.server");
    if (!(await isAdminUser(context.userId))) throw new Error("Forbidden: admin role required");
    const to = Date.parse(`${data.to}T00:00:00Z`);
    if (!Number.isFinite(to)) return { ok: false as const, error: "bad_range" as const };
    const key = `${data.symbol}|${data.to}`;
    const hit = dailyCache.get(key);
    if (hit && Date.now() - hit.at < 6 * 3_600_000) return { ok: true as const, bars: hit.bars };
    let all: Raw[] = [];
    try {
      all = await chunk(data.symbol, "1d", Date.UTC(1990, 0, 1), to);
    } catch {
      return { ok: false as const, error: "source_error" as const };
    }
    all.sort((x, y) => x.t - y.t);
    const bars = all.filter((b, i) => b.t < to && (i === 0 || b.t !== all[i - 1].t) && b.h >= b.l && b.o > 0 && b.c > 0);
    if (bars.length < 200) return { ok: false as const, error: "no_data" as const };
    dailyCache.set(key, { at: Date.now(), bars });
    return { ok: true as const, bars };
  });
