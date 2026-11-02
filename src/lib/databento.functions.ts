import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resample, type Bar } from "@/lib/backtest/core";
import { DATABENTO_DATASET, databentoSymbol, parseOhlcvCsv, windowFor } from "@/lib/backtest/databento";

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

const cache = new Map<string, { at: number; bars: Bar[] }>();

/**
 * Minute candles for CME futures from Databento, for a window you pick (e.g. 4 weeks starting 2021-03-01).
 * The API key lives only in the server environment (DATABENTO_API_KEY) and never reaches the browser.
 */
export const fetchFuturesBars = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      symbol: z.string().regex(/^[A-Za-z0-9.=^_-]{1,20}$/),
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      days: z.number().int().min(3).max(190),
      /** Aggregate the minute candles on the server (5/15/60) so years of history stay light. */
      aggMin: z.number().int().refine((v) => v === 1 || v === 5 || v === 15 || v === 60).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const key = process.env.DATABENTO_API_KEY;
    if (!key) return { ok: false as const, error: "no_key" as const };
    const sym = databentoSymbol(data.symbol);
    if (!sym) return { ok: false as const, error: "unsupported" as const };
    // Databento serves history up to ~yesterday on historical-only plans
    const win = windowFor(data.from, data.days, Date.now() - 2 * 86_400_000);
    if (!win) return { ok: false as const, error: "bad_range" as const };

    const agg = data.aggMin ?? 1;
    const ck = `${sym}|${win.start}|${win.end}|${agg}`;
    const hit = cache.get(ck);
    if (hit && Date.now() - hit.at < 30 * 60_000) return { ok: true as const, packed: packBars(hit.bars) };

    const body = new URLSearchParams({
      dataset: DATABENTO_DATASET,
      symbols: sym,
      schema: "ohlcv-1m",
      stype_in: "continuous",
      start: win.start,
      end: win.end,
      encoding: "csv",
      pretty_px: "true",
      pretty_ts: "true",
    });
    let res: Response;
    try {
      res = await fetch("https://hist.databento.com/v0/timeseries.get_range", {
        method: "POST",
        headers: { Authorization: "Basic " + Buffer.from(`${key}:`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
    } catch {
      return { ok: false as const, error: "source_error" as const };
    }
    if (res.status === 401 || res.status === 403) return { ok: false as const, error: "bad_key" as const };
    if (!res.ok) {
      const msg = (await res.text().catch(() => "")).slice(0, 300);
      console.error("databento error", res.status, msg);
      return { ok: false as const, error: res.status === 422 ? ("bad_range" as const) : ("source_error" as const) };
    }
    const bars = parseOhlcvCsv(await res.text());
    if (bars.length < 100) return { ok: false as const, error: "no_data" as const };
    const out = agg > 1 ? resample(bars, agg) : bars;
    cache.set(ck, { at: Date.now(), bars: out });
    return { ok: true as const, packed: packBars(out) };
  });
