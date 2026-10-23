import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Fetches 1m (last ~7 days) or 5m (last ~58 days) bars for a symbol from Yahoo Finance on the server
 * (browsers can't call it directly — no CORS). Used only to draw the price line on share cards.
 */
export const fetchMarketBars = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ symbol: z.string().min(1).max(20), fromMs: z.number(), toMs: z.number() }))
  .handler(async ({ data }) => {
    const now = Date.now();
    const age = now - data.fromMs;
    const day = 86_400_000;
    let interval: "1m" | "5m";
    if (age < 7 * day) interval = "1m";
    else if (age < 58 * day) interval = "5m";
    else return { ok: false as const, error: "too_old" as const };
    const p1 = Math.floor((data.fromMs - 6 * 3_600_000) / 1000);
    const p2 = Math.floor(Math.min(now, data.toMs + 6 * 3_600_000) / 1000);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(data.symbol)}?period1=${p1}&period2=${p2}&interval=${interval}&includePrePost=true`;
    try {
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
      if (!res.ok) return { ok: false as const, error: "source_error" as const };
      const json = (await res.json()) as {
        chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: Array<{ open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[] }> } }> };
      };
      const r = json.chart?.result?.[0];
      const q = r?.indicators?.quote?.[0];
      if (!r?.timestamp || !q) return { ok: false as const, error: "no_data" as const };
      const bars: { t: number; o: number; h: number; l: number; c: number }[] = [];
      r.timestamp.forEach((ts, i) => {
        const c = q.close[i];
        if (c == null) return;
        bars.push({ t: ts * 1000, o: q.open[i] ?? c, h: q.high[i] ?? c, l: q.low[i] ?? c, c });
      });
      if (bars.length < 8) return { ok: false as const, error: "no_data" as const };
      return { ok: true as const, bars, interval: interval === "1m" ? 60_000 : 300_000 };
    } catch {
      return { ok: false as const, error: "source_error" as const };
    }
  });
