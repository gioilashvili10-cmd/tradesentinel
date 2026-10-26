import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Fetches 1m (last ~7 days) or 5m (last ~58 days) bars for a symbol from Yahoo Finance on the server
 * (browsers can't call it directly — no CORS). Used only to draw the price line on share cards.
 */
export const fetchMarketBars = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ symbol: z.string().regex(/^[A-Za-z0-9.=^_-]{1,20}$/), fromMs: z.number().finite().min(0), toMs: z.number().finite().min(0) }))
  .handler(async ({ data }) => {
    const now = Date.now();
    // A share card never needs more than a week of bars; refuse anything wider so this can't be used as an open proxy.
    if (data.toMs < data.fromMs || data.toMs - data.fromMs > 8 * 86_400_000) return { ok: false as const, error: "no_data" as const };
    const age = now - data.fromMs;
    const day = 86_400_000;
    // Yahoo keeps 1-minute bars for ~30 days (each request ≤ 7 days) and 5-minute bars for ~60 days.
    const intervals: Array<"1m" | "5m"> = age < 28 * day ? ["1m", "5m"] : age < 58 * day ? ["5m"] : [];
    if (!intervals.length) return { ok: false as const, error: "too_old" as const };
    const p1 = Math.floor((data.fromMs - 6 * 3_600_000) / 1000);
    const p2 = Math.floor(Math.min(now, data.toMs + 6 * 3_600_000) / 1000);
    let lastErr: "source_error" | "no_data" = "no_data";
    // If a micro contract feed is missing, fall back to its full-size twin (same price, different contract id).
    const FALLBACK: Record<string, string> = { "MNQ=F": "NQ=F", "MES=F": "ES=F", "MYM=F": "YM=F", "M2K=F": "RTY=F", "MGC=F": "GC=F", "MCL=F": "CL=F" };
    const syms = [data.symbol, ...(FALLBACK[data.symbol] ? [FALLBACK[data.symbol]] : [])];
    for (const sym of syms)
    for (const interval of intervals) {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${p1}&period2=${p2}&interval=${interval}&includePrePost=true`;
      try {
        const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
        if (!res.ok) {
          lastErr = "source_error";
          continue;
        }
        const json = (await res.json()) as {
          chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: Array<{ open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[] }> } }> };
        };
        const r = json.chart?.result?.[0];
        const q = r?.indicators?.quote?.[0];
        if (!r?.timestamp || !q) continue;
        const bars: { t: number; o: number; h: number; l: number; c: number }[] = [];
        r.timestamp.forEach((ts, i) => {
          const c = q.close[i];
          if (c == null) return;
          bars.push({ t: ts * 1000, o: q.open[i] ?? c, h: q.high[i] ?? c, l: q.low[i] ?? c, c });
        });
        if (bars.length < 8) continue;
        return { ok: true as const, bars, interval: interval === "1m" ? 60_000 : 300_000 };
      } catch {
        lastErr = "source_error";
      }
    }
    return { ok: false as const, error: lastErr };
  });
