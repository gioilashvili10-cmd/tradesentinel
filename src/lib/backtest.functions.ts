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

const cache = new Map<string, { at: number; bars: Raw[]; interval: number }>();

async function chunk(sym: string, interval: "1m" | "5m" | "1d", from: number, to: number): Promise<Raw[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${Math.floor(from / 1000)}&period2=${Math.floor(to / 1000)}&interval=${interval}&includePrePost=true`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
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
    out.push({ t: ts * 1000, o, h, l, c, v: q.volume?.[i] ?? undefined });
  });
  return out;
}

/** Historical candles for the replay: stitches several Yahoo requests into one series. */
export const fetchBacktestBars = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ symbol: z.string().regex(/^[A-Za-z0-9.=^_-]{1,20}$/), range: z.enum(["5d", "2w", "4w", "8w"]) }))
  .handler(async ({ data }) => {
    const key = `${data.symbol}|${data.range}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60_000) return { ok: true as const, bars: hit.bars, intervalMin: hit.interval };
    const { days, interval } = RANGES[data.range];
    const step = interval === "1m" ? 7 * DAY : 58 * DAY;
    const now = Date.now();
    const start = now - days * DAY;
    const parts: Promise<Raw[]>[] = [];
    for (let a = start; a < now; a += step) parts.push(chunk(data.symbol, interval, a, Math.min(now, a + step)));
    let all: Raw[] = [];
    try {
      all = (await Promise.all(parts)).flat();
    } catch {
      return { ok: false as const, error: "source_error" as const };
    }
    all.sort((x, y) => x.t - y.t);
    const bars = all.filter((b, i) => i === 0 || b.t !== all[i - 1].t);
    if (bars.length < 100) return { ok: false as const, error: "no_data" as const };
    const intervalMin = interval === "1m" ? 1 : 5;
    cache.set(key, { at: Date.now(), bars, interval: intervalMin });
    return { ok: true as const, bars, intervalMin };
  });

const dailyCache = new Map<string, { at: number; bars: Raw[] }>();

/**
 * Daily candles from the start of Yahoo's history (Nasdaq futures: Sept 2000) up to `to` (exclusive) —
 * the oldest tier of the chart's history, for years before the minute/hour data begins.
 */
export const fetchDailyHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ symbol: z.string().regex(/^[A-Za-z0-9.=^_-]{1,20}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
  .handler(async ({ data }) => {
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
