import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Bar } from "@/lib/backtest/core";
import { DATABENTO_DATASET, databentoSymbol, readOhlcvCsv, windowFor } from "@/lib/backtest/databento";

/** Big bar arrays overflow the server-function serializer, so bars travel as one compact string. */
function packBars(bars: Bar[]): string {
  return bars.map((b) => `${b.t},${b.o},${b.h},${b.l},${b.c},${b.v ?? ""}`).join(";");
}

export function unpackBars(s: string): Bar[] {
  if (!s) return [];
  return s.split(";").map((row) => {
    const [t, o, h, l, c, v] = row.split(",");
    const bar: Bar = { t: +t, o: +o, h: +h, l: +l, c: +c };
    if (v) bar.v = +v;
    return bar;
  });
}

const cache = new Map<string, { at: number; csv: string }>();
const CACHE_MAX = 16;
const CACHE_MAX_CHARS = 2_000_000;

type Fail = { ok: false; error: "no_key" | "bad_key" | "unsupported" | "bad_range" | "no_data" | "source_error"; detail: string };
const fail = (error: Fail["error"], detail = ""): Fail => ({ ok: false, error, detail });

/**
 * Candles for CME futures from Databento, for a window you pick (e.g. 45 days starting 2021-03-01).
 *  - default: 1-minute data, optionally aggregated to 5/15/60 minutes on the server (that rare path is parsed there so the answer stays small)
 *  - tier "hour": hourly candles straight from the provider — years in one call (the long-history tier for high timeframes)
 * The server forwards the provider's CSV untouched and the browser parses it (csvToBars).
 * The API key lives only in the server environment (DATABENTO_API_KEY) and never reaches the browser.
 */
export const fetchFuturesBars = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      symbol: z.string().regex(/^[A-Za-z0-9.=^_-]{1,20}$/),
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      days: z.number().int().min(3).max(1700),
      /** Aggregate the minute candles on the server (5/15/60) so years of history stay light. */
      aggMin: z.number().int().refine((v) => v === 1 || v === 5 || v === 15 || v === 60).optional(),
      tier: z.enum(["fine", "hour"]).optional(),
    }),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; csv: string; agg: number } | { ok: true; packed: string } | Fail> => {
    // Candles from the paid data provider are for the admin only
    const { isAdminUser } = await import("@/lib/admin-role.server");
    if (!(await isAdminUser(context.userId))) throw new Error("Forbidden: admin role required");
    const key = process.env.DATABENTO_API_KEY;
    if (!key) return fail("no_key");
    const sym = databentoSymbol(data.symbol);
    if (!sym) return fail("unsupported");
    const hour = data.tier === "hour";
    if (!hour && data.days > 190) return fail("bad_range", "minute data: at most 190 days per request");
    // Databento serves history up to ~yesterday on historical-only plans
    const win = windowFor(data.from, data.days, Date.now() - 2 * 86_400_000);
    if (!win) return fail("bad_range");

    const schema = hour ? "ohlcv-1h" : "ohlcv-1m";
    const agg = hour ? 1 : data.aggMin ?? 1;
    const ck = `${sym}|${schema}|${win.start}|${win.end}`;
    const hit = cache.get(ck);
    if (hit && Date.now() - hit.at < 30 * 60_000) return { ok: true, csv: hit.csv, agg };

    const body = new URLSearchParams({
      dataset: DATABENTO_DATASET,
      symbols: sym,
      schema,
      stype_in: "continuous",
      start: win.start,
      end: win.end,
      encoding: "csv",
      pretty_px: "true",
      pretty_ts: "true",
    });
    let res: Response | null = null;
    let netErr = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        res = await fetch("https://hist.databento.com/v0/timeseries.get_range", {
          method: "POST",
          headers: { Authorization: "Basic " + Buffer.from(`${key}:`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
          body,
        });
        if (res.status !== 429 && res.status < 500) break; // rate limit / provider hiccup: try again
        await res.body?.cancel().catch(() => {});
      } catch (e) {
        netErr = `network: ${e instanceof Error ? e.message : String(e)}`.slice(0, 160);
        res = null;
      }
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
    if (!res) return fail("source_error", netErr || "no response");
    if (res.status === 401 || res.status === 403) return fail("bad_key", `HTTP ${res.status}`);
    if (!res.ok) {
      const msg = (await res.text().catch(() => "")).slice(0, 300);
      console.error("databento error", res.status, msg);
      return fail(res.status === 422 ? "bad_range" : "source_error", `Databento HTTP ${res.status}: ${msg.replace(/\s+/g, " ").slice(0, 140)}`);
    }
    if (agg > 1) {
      // coarser candles over a long span: aggregating here keeps the answer small (the CSV would be many MB)
      try {
        if (!res.body) return fail("source_error", "empty response");
        const bars = await readOhlcvCsv(res.body, agg);
        if (bars.length < 100) return fail("no_data");
        return { ok: true, packed: packBars(bars) };
      } catch (e) {
        return fail("source_error", `stream: ${e instanceof Error ? e.message : String(e)}`.slice(0, 160));
      }
    }
    // The server only forwards the CSV (a Worker has a tiny CPU budget); the browser turns it into candles.
    let csv = "";
    try {
      csv = await res.text();
    } catch (e) {
      return fail("source_error", `stream: ${e instanceof Error ? e.message : String(e)}`.slice(0, 160));
    }
    if (csv.length < (hour ? 2_000 : 10_000)) return fail("no_data");
    if (csv.length <= CACHE_MAX_CHARS) {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
      cache.set(ck, { at: Date.now(), csv });
    }
    return { ok: true, csv, agg };
  });
