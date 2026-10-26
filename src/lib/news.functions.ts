import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type NewsImpact = "High" | "Medium" | "Low";
export interface NewsEvent {
  id: string;
  title: string;
  /** ISO timestamp with offset, as published by the feed. */
  date: string;
  /** Epoch ms for easy comparison. */
  ts: number;
  impact: NewsImpact;
  forecast: string;
  previous: string;
  /** Released figure, when the feed supplies one. */
  actual: string;
}

const FEEDS = [
  "https://nfs.faireconomy.media/ff_calendar_thisweek.json",
  "https://nfs.faireconomy.media/ff_calendar_nextweek.json",
];

type Cache = { at: number; events: NewsEvent[] };
let cache: Cache | null = null;
const TTL = 3 * 60_000; // the free feed rate-limits aggressively — never hit it more than every few minutes

function norm(raw: unknown): NewsEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: NewsEvent[] = [];
  for (const r of raw as Array<Record<string, unknown>>) {
    if (String(r.country ?? "").toUpperCase() !== "USD") continue;
    const impact = String(r.impact ?? "");
    if (impact !== "High" && impact !== "Medium" && impact !== "Low") continue; // drops holidays / "None"
    const date = String(r.date ?? "");
    const ts = Date.parse(date);
    if (!Number.isFinite(ts)) continue;
    const title = String(r.title ?? "").trim();
    if (!title) continue;
    out.push({
      id: `${ts}-${title}`,
      title,
      date,
      ts,
      impact,
      forecast: String(r.forecast ?? "").trim(),
      previous: String(r.previous ?? "").trim(),
      actual: String(r.actual ?? "").trim(),
    });
  }
  return out;
}

async function load(): Promise<NewsEvent[]> {
  const all: NewsEvent[] = [];
  let ok = 0;
  for (const url of FEEDS) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
      if (!res.ok) continue;
      all.push(...norm(await res.json()));
      ok += 1;
    } catch {
      /* try the next feed */
    }
  }
  if (!ok) throw new Error("feed_unavailable");
  const seen = new Set<string>();
  return all.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true))).sort((a, b) => a.ts - b.ts);
}

/** USD economic events for this week and next. Served from a short server cache; falls back to the last good copy. */
export const getNewsEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const now = Date.now();
    if (cache && now - cache.at < TTL) return { ok: true as const, events: cache.events, fetchedAt: cache.at };
    try {
      const events = await load();
      cache = { at: now, events };
      return { ok: true as const, events, fetchedAt: now };
    } catch {
      if (cache) return { ok: true as const, events: cache.events, fetchedAt: cache.at, stale: true as const };
      return { ok: false as const, error: "feed_unavailable" as const };
    }
  });
