import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Bar } from "@/lib/backtest/core";
import { DATABENTO_DATASET, MICRO_START, readOhlcvCsv } from "@/lib/backtest/databento";
import { etToUtc, familyFor, movesFor, type ImpactRow } from "@/lib/news-impact";

type Fail = { ok: false; error: "no_fred_key" | "bad_fred_key" | "no_data_key" | "bad_data_key" | "unsupported" | "no_data" | "source_error" };
type Ok = { ok: true; id: string; label: string; rows: ImpactRow[] };

const cache = new Map<string, { at: number; res: Ok }>();
const TTL = 12 * 3_600_000;
/** The data centre's shared cache: every visitor (and every new server instance) reuses one answer instead of asking the providers again. */
const edgeReq = (id: string) => new Request(`https://essence.invalid/news-impact/v1/${id}`);
async function edgeGet(id: string): Promise<Ok | null> {
  try {
    const store = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
    const hit = await store?.match(edgeReq(id));
    if (!hit) return null;
    const j = (await hit.json()) as Ok;
    return j?.ok && Array.isArray(j.rows) ? j : null;
  } catch {
    return null;
  }
}
async function edgePut(id: string, res: Ok): Promise<void> {
  try {
    const store = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
    await store?.put(edgeReq(id), new Response(JSON.stringify(res), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=43200" } }));
  } catch {
    /* no shared cache here: the next request simply asks again */
  }
}
const iso = (t: number) => new Date(t).toISOString().slice(0, 19) + "Z";

/** The release days of this data series (past ones only), newest first. Needs the FRED_API_KEY secret. */
async function releaseDays(release: number, key: string): Promise<string[] | "bad_key" | null> {
  try {
    const url = `https://api.stlouisfed.org/fred/release/dates?release_id=${release}&file_type=json&sort_order=desc&limit=30&api_key=${encodeURIComponent(key)}`;
    const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    if (res.status === 400 || res.status === 401 || res.status === 403) return "bad_key";
    if (!res.ok) return null;
    const j = (await res.json()) as { release_dates?: { date?: string }[] };
    const latest = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10); // the data provider lags by about a day
    return (j.release_dates ?? []).map((x) => String(x.date ?? "")).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= latest && d >= "2019-06-01");
  } catch {
    return null;
  }
}

async function minuteBars(day: string, t: number, key: string): Promise<Bar[] | "bad_key" | null> {
  const body = new URLSearchParams({
    dataset: DATABENTO_DATASET,
    symbols: day >= MICRO_START ? "MNQ.c.0" : "NQ.c.0",
    schema: "ohlcv-1m",
    stype_in: "continuous",
    start: iso(t - 7 * 60_000),
    end: iso(t + 67 * 60_000),
    encoding: "csv",
    pretty_px: "true",
    pretty_ts: "true",
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch("https://hist.databento.com/v0/timeseries.get_range", {
        method: "POST",
        headers: { Authorization: "Basic " + Buffer.from(`${key}:`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: AbortSignal.timeout(12_000),
      });
      if (res.status === 401 || res.status === 403) return "bad_key";
      if (res.status === 429 || res.status >= 500) { await res.body?.cancel().catch(() => {}); await new Promise((r) => setTimeout(r, 700)); continue; }
      if (!res.ok || !res.body) return null;
      return await readOhlcvCsv(res.body, 1);
    } catch {
      /* try once more */
    }
  }
  return null;
}

/**
 * How the Nasdaq (MNQ) reacted the last 10 times this release came out: % move 1 / 5 / 15 / 60 minutes after it.
 * Release days come from FRED (secret FRED_API_KEY), prices from Databento (DATABENTO_API_KEY); neither key reaches the browser.
 */
export const getNewsImpact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ title: z.string().min(1).max(160) }))
  .handler(async ({ data }): Promise<Ok | Fail> => {
    const fam = familyFor(data.title);
    if (!fam) return { ok: false, error: "unsupported" };
    const hit = cache.get(fam.id);
    if (hit && Date.now() - hit.at < TTL) return hit.res;
    const shared = await edgeGet(fam.id);
    if (shared) { cache.set(fam.id, { at: Date.now(), res: shared }); return shared; }
    const fred = process.env.FRED_API_KEY;
    if (!fred) return { ok: false, error: "no_fred_key" };
    const dbKey = process.env.DATABENTO_API_KEY;
    if (!dbKey) return { ok: false, error: "no_data_key" };

    const days = await releaseDays(fam.release, fred);
    if (days === "bad_key") return { ok: false, error: "bad_fred_key" };
    if (!days) return { ok: false, error: "source_error" };
    const cand = days.slice(0, 12);
    const rows: (ImpactRow | null)[] = cand.map(() => null);
    let bad = false;
    let next = 0;
    // each request is tiny (a 74-minute window), so most go out together: the wait is about one round trip, not twelve
    await Promise.all(
      [0, 1, 2, 3, 4, 5, 6, 7].map(async () => {
        while (next < cand.length && !bad) {
          const k = next++;
          const t = etToUtc(cand[k], fam.h, fam.m);
          const bars = await minuteBars(cand[k], t, dbKey);
          if (bars === "bad_key") { bad = true; return; }
          if (!bars || bars.length < 5) continue;
          const mv = movesFor(bars, t);
          if (mv) rows[k] = { d: cand[k], t, ...mv };
        }
      }),
    );
    if (bad) return { ok: false, error: "bad_data_key" };
    const got = rows.filter((r): r is ImpactRow => !!r).slice(0, 10).reverse();
    if (got.length < 3) return { ok: false, error: "no_data" };
    const res: Ok = { ok: true, id: fam.id, label: fam.label, rows: got };
    cache.set(fam.id, { at: Date.now(), res });
    await edgePut(fam.id, res);
    return res;
  });
