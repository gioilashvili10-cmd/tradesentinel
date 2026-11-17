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

/* ====================================================================== Breaking headlines */
export interface BreakingItem {
  id: string;
  title: string;
  source: string;
  url: string;
  ts: number;
  /** True when the headline matches a market-moving keyword. */
  hot: boolean;
}

const HOT = [
  "fed", "fomc", "powell", "rate cut", "rate hike", "interest rate", "inflation", "cpi", "pce", "ppi", "nonfarm", "payroll", "jobs report", "unemployment",
  "gdp", "recession", "treasury", "yield", "tariff", "trump", "white house", "sanction", "china", "war", "missile", "attack", "ceasefire", "iran", "israel",
  "russia", "ukraine", "opec", "oil", "default", "shutdown", "debt ceiling", "bank failure", "emergency", "halt", "downgrade", "bessent", "waller", "jefferson",
  "strike", "strikes", "invasion", "nuclear", "troops", "drone", "gaza", "hamas", "hezbollah", "taiwan", "north korea", "hormuz", "explosion", "airstrike", "blockade", "coup", "assassination", "tariffs", "stocks", "wall street", "dow", "nasdaq", "s&p", "crash", "selloff", "plunge", "surge", "bitcoin", "williams", "bowman", "musalem", "hammack", "goolsbee", "kashkari", "logan",
];
const isHot = (t: string) => {
  const s = t.toLowerCase();
  return HOT.some((k) => (k.length <= 4 ? new RegExp(`\\b${k}\\b`).test(s) : s.includes(k)));
};

/** `official` sources are always relevant; news outlets are filtered by market-moving keywords. */
const RSS_SOURCES: Array<{ name: string; url: string; official?: boolean }> = [
  { name: "Federal Reserve", url: "https://www.federalreserve.gov/feeds/press_all.xml", official: true },
  { name: "Fed speeches", url: "https://www.federalreserve.gov/feeds/speeches.xml", official: true },
  { name: "BLS", url: "https://www.bls.gov/feed/bls_latest.rss", official: true },
  { name: "CNBC", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html" },
  { name: "CNBC World", url: "https://www.cnbc.com/id/100727362/device/rss/rss.html" },
  { name: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
  { name: "MarketWatch", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories" },
];

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, "")
    .trim();
const tag = (block: string, name: string) => {
  const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(block);
  return m ? decode(m[1]) : "";
};

async function fromRss(src: { name: string; url: string; official?: boolean }): Promise<BreakingItem[]> {
  const res = await fetch(src.url, { headers: { "User-Agent": "Mozilla/5.0 TradeSentinel", Accept: "application/rss+xml, application/xml, text/xml" } });
  if (!res.ok) return [];
  const xml = await res.text();
  const out: BreakingItem[] = [];
  for (const m of [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].slice(0, 40)) {
    const b = m[0];
    const title = tag(b, "title");
    const link = tag(b, "link");
    const ts = Date.parse(tag(b, "pubDate") || tag(b, "dc:date"));
    if (!title || !Number.isFinite(ts)) continue;
    out.push({ id: `${src.name}|${link || title}`, title, source: src.name, url: link, ts, hot: src.official ? true : isHot(title) });
  }
  return out;
}

async function fromFinnhub(key: string): Promise<BreakingItem[]> {
  const res = await fetch(`https://finnhub.io/api/v1/news?category=general&token=${encodeURIComponent(key)}`, { headers: { Accept: "application/json" } });
  if (!res.ok) return [];
  const arr = (await res.json()) as Array<{ id?: number; headline?: string; source?: string; url?: string; datetime?: number }>;
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((a) => a.headline && a.datetime)
    .map((a) => ({
      id: `fh|${a.id ?? a.url ?? a.headline}`,
      title: String(a.headline).trim(),
      source: a.source || "Market news",
      url: a.url || "",
      ts: Number(a.datetime) * 1000,
      hot: isHot(String(a.headline)),
    }));
}

let bCache: { at: number; items: BreakingItem[]; sources: string[] } | null = null;
const B_TTL = 20_000;

/** Unscheduled headlines: official US sources always, plus a market-news API when a key is configured. Newest first. */
export const getBreakingNews = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const now = Date.now();
    if (bCache && now - bCache.at < B_TTL) return { ok: true as const, items: bCache.items, sources: bCache.sources };
    const jobs: Array<{ name: string; run: Promise<BreakingItem[]> }> = RSS_SOURCES.map((s) => ({ name: s.name, run: fromRss(s) }));
    const key = process.env.FINNHUB_API_KEY;
    if (key) jobs.push({ name: "Market news", run: fromFinnhub(key) });
    const settled = await Promise.allSettled(jobs.map((j) => j.run));
    const items: BreakingItem[] = [];
    const sources: string[] = [];
    settled.forEach((r, i) => {
      if (r.status === "fulfilled" && r.value.length) {
        items.push(...r.value);
        sources.push(jobs[i].name);
      }
    });
    if (!items.length) {
      if (bCache) return { ok: true as const, items: bCache.items, sources: bCache.sources };
      return { ok: false as const, error: "feed_unavailable" as const };
    }
    const seen = new Set<string>();
    const unique = items
      .filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)))
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 120);
    bCache = { at: now, items: unique, sources };
    return { ok: true as const, items: unique, sources, keyed: !!key };
  });

/* ====================================================================== Market pulse */
export interface Quote {
  id: string;
  /** Short ticker shown in the UI. */
  label: string;
  name: string;
  /** "yield" quotes are shown as a change in basis points, everything else as a percentage. */
  kind: "index" | "yield";
  price: number;
  prev: number;
  /** Change against the previous close: percent, or basis points for yields. */
  chg: number;
  hi: number;
  lo: number;
  /** Intraday closes, thinned to at most ~40 points. */
  spark: number[];
  /** Epoch ms of the last bar. */
  ts: number;
}

const QUOTES: Array<{ id: string; sym: string; label: string; name: string; kind: Quote["kind"] }> = [
  { id: "nq", sym: "NQ=F", label: "NQ", name: "Nasdaq 100", kind: "index" },
  { id: "es", sym: "ES=F", label: "ES", name: "S&P 500", kind: "index" },
  { id: "ym", sym: "YM=F", label: "YM", name: "Dow Jones", kind: "index" },
  { id: "rty", sym: "RTY=F", label: "RTY", name: "Russell 2k", kind: "index" },
  { id: "vix", sym: "^VIX", label: "VIX", name: "Volatility", kind: "index" },
  { id: "dxy", sym: "DX-Y.NYB", label: "DXY", name: "US Dollar", kind: "index" },
  { id: "tnx", sym: "^TNX", label: "10Y", name: "Yield", kind: "yield" },
  { id: "gold", sym: "GC=F", label: "GOLD", name: "Gold", kind: "index" },
];

async function oneQuote(q: (typeof QUOTES)[number]): Promise<Quote | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(q.sym)}?range=1d&interval=5m&includePrePost=true`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    chart?: { result?: Array<{ meta?: Record<string, number | undefined>; timestamp?: number[]; indicators?: { quote?: Array<{ close?: (number | null)[] }> } }> };
  };
  const r = json.chart?.result?.[0];
  if (!r?.meta) return null;
  const ts = r.timestamp ?? [];
  const closes = r.indicators?.quote?.[0]?.close ?? [];
  const pts: Array<{ t: number; c: number }> = [];
  closes.forEach((c, i) => {
    if (c != null && Number.isFinite(c) && c > 0 && ts[i]) pts.push({ t: ts[i] * 1000, c });
  });
  const price = r.meta.regularMarketPrice ?? pts[pts.length - 1]?.c;
  const prev = r.meta.chartPreviousClose ?? r.meta.previousClose;
  if (!price || !prev || !(price > 0) || !(prev > 0)) return null;
  const vals = pts.map((p) => p.c);
  const step = Math.max(1, Math.ceil(vals.length / 40));
  const spark = vals.filter((_, i) => i % step === 0 || i === vals.length - 1);
  const hi = Math.max(r.meta.regularMarketDayHigh ?? 0, ...vals, price);
  const lo = Math.min(r.meta.regularMarketDayLow ?? Infinity, ...vals, price);
  return {
    id: q.id,
    label: q.label,
    name: q.name,
    kind: q.kind,
    price,
    prev,
    chg: q.kind === "yield" ? (price - prev) * 100 : ((price - prev) / prev) * 100,
    hi,
    lo,
    spark,
    ts: pts[pts.length - 1]?.t ?? (r.meta.regularMarketTime ? r.meta.regularMarketTime * 1000 : Date.now()),
  };
}

let qCache: { at: number; quotes: Quote[] } | null = null;
const Q_TTL = 20_000;

/** Daily move of the index futures and a few macro gauges. Short server cache; falls back to the last good copy. */
export const getMarketPulse = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const now = Date.now();
    if (qCache && now - qCache.at < Q_TTL) return { ok: true as const, quotes: qCache.quotes, at: qCache.at };
    const settled = await Promise.allSettled(QUOTES.map((q) => oneQuote(q)));
    const fresh = settled.map((s) => (s.status === "fulfilled" ? s.value : null));
    // keep the last good value for any symbol that failed this round, so one flaky request never blanks a row
    const quotes = QUOTES.map((q, i) => fresh[i] ?? qCache?.quotes.find((x) => x.id === q.id) ?? null).filter((x): x is Quote => !!x);
    if (!quotes.length) return { ok: false as const, error: "quotes_unavailable" as const };
    qCache = { at: now, quotes };
    return { ok: true as const, quotes, at: now };
  });
