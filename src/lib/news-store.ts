import { useCallback, useSyncExternalStore } from "react";
import { getBreakingNews, getMarketPulse, getNewsEvents, type BreakingItem, type NewsEvent, type NewsImpact, type Quote } from "@/lib/news.functions";
import { nsGet, nsSet } from "@/lib/storage";

/* ------------------------------------------------------------------ prefs */
export interface NewsPrefs {
  impacts: Record<NewsImpact, boolean>;
  notify: boolean;
  /** Minutes before the release to alert (0 = at release). */
  leads: number[];
  /** Alert on unscheduled headlines (Fed speakers, tariffs, breaking news). */
  breaking: boolean;
  /** Breaking tab shows only market-moving headlines (default on). */
  hotOnly: boolean;
}
export const LEAD_OPTIONS = [30, 15, 5, 1, 0] as const;
const PREFS_KEY = "ts-news-prefs-v1";
const PEVT = "ts-news-prefs-change";
const DEFAULT_PREFS: NewsPrefs = { impacts: { High: true, Medium: false, Low: false }, notify: false, leads: [5, 0], breaking: true, hotOnly: true };

let prefsRaw: string | null = null;
let prefsCache: NewsPrefs = DEFAULT_PREFS;
function readPrefs(): NewsPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  const raw = nsGet(PREFS_KEY);
  if (raw === prefsRaw) return prefsCache;
  prefsRaw = raw;
  try {
    const p = JSON.parse(raw || "null") as Partial<NewsPrefs> | null;
    prefsCache = {
      impacts: { High: p?.impacts?.High ?? true, Medium: p?.impacts?.Medium ?? false, Low: p?.impacts?.Low ?? false },
      notify: !!p?.notify,
      breaking: p?.breaking ?? true,
      hotOnly: p?.hotOnly ?? true,
      leads: Array.isArray(p?.leads) ? p!.leads!.filter((n) => LEAD_OPTIONS.includes(n as 0)) : DEFAULT_PREFS.leads,
    };
  } catch {
    prefsCache = DEFAULT_PREFS;
  }
  return prefsCache;
}
const subPrefs = (cb: () => void) => {
  window.addEventListener(PEVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(PEVT, cb);
    window.removeEventListener("storage", cb);
  };
};
export function useNewsPrefs() {
  const prefs = useSyncExternalStore(subPrefs, readPrefs, () => DEFAULT_PREFS);
  const update = useCallback((patch: Partial<NewsPrefs>) => {
    const next = { ...readPrefs(), ...patch };
    nsSet(PREFS_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(PEVT));
  }, []);
  return { prefs, update };
}
export const getNewsPrefs = readPrefs;

/* ------------------------------------------------------------------- feed */
interface FeedState {
  events: NewsEvent[];
  status: "idle" | "loading" | "ready" | "error";
  fetchedAt: number;
}
let feed: FeedState = { events: [], status: "idle", fetchedAt: 0 };
const feedSubs = new Set<() => void>();
const setFeed = (next: FeedState) => {
  feed = next;
  feedSubs.forEach((f) => f());
};
let inflight: Promise<void> | null = null;

/** The last good calendar is kept on this device: when the free feed is rate-limited the page still shows it (with its age). */
const EV_KEY = "ts-news-events-v1";
function readCachedEvents(): { events: NewsEvent[]; at: number } | null {
  try {
    const c = JSON.parse(nsGet(EV_KEY) || "null") as { events?: NewsEvent[]; at?: number } | null;
    if (c && Array.isArray(c.events) && c.events.length && typeof c.at === "number" && Date.now() - c.at < 10 * 86_400_000) return { events: c.events, at: c.at };
  } catch { /* ignore */ }
  return null;
}
const failed = () => {
  if (feed.events.length) return setFeed({ ...feed, status: "ready" });
  const c = readCachedEvents();
  setFeed(c ? { events: c.events, status: "ready", fetchedAt: c.at } : { ...feed, status: "error" });
};

export function refreshNews(): Promise<void> {
  if (inflight) return inflight;
  if (feed.status !== "ready") {
    const c = feed.events.length ? null : readCachedEvents();
    setFeed(c ? { events: c.events, status: "ready", fetchedAt: c.at } : { ...feed, status: "loading" });
  }
  inflight = (async () => {
    try {
      const r = await getNewsEvents();
      if (r.ok) {
        const at = "stale" in r && r.stale ? r.fetchedAt : Date.now();
        setFeed({ events: r.events, status: "ready", fetchedAt: at });
        if (!("stale" in r && r.stale)) { try { nsSet(EV_KEY, JSON.stringify({ events: r.events, at })); } catch { /* quota: fine */ } }
      } else failed();
    } catch {
      failed();
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Shared by the page and the background notifier so the feed is only fetched once. */
export function useNewsFeed(): FeedState {
  return useSyncExternalStore(
    (cb) => {
      feedSubs.add(cb);
      return () => feedSubs.delete(cb);
    },
    () => feed,
    () => feed,
  );
}

/* --------------------------------------------------------------- dedupe */
const FIRED_KEY = "ts-news-fired-v1";
export function wasFired(key: string): boolean {
  try {
    return (JSON.parse(nsGet(FIRED_KEY) || "[]") as string[]).includes(key);
  } catch {
    return false;
  }
}
export function markFired(key: string) {
  try {
    const cur = JSON.parse(nsGet(FIRED_KEY) || "[]") as string[];
    cur.push(key);
    nsSet(FIRED_KEY, JSON.stringify(cur.slice(-300)));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------ breaking feed */
interface BreakingState {
  items: BreakingItem[];
  status: "idle" | "loading" | "ready" | "error";
  sources: string[];
  /** Ids already present when the feed first loaded — never alerted. */
  baseline: boolean;
}
let breaking: BreakingState = { items: [], status: "idle", sources: [], baseline: false };
const bSubs = new Set<() => void>();
const setBreaking = (n: BreakingState) => {
  breaking = n;
  bSubs.forEach((f) => f());
};
let bInflight: Promise<BreakingItem[]> | null = null;

/* Last seen headlines and quotes, shown at once on the next visit (only while recent enough to still mean something). */
const BK_KEY = "ts-news-breaking-v1";
const MK_KEY = "ts-news-markets-v1";
function recent<T extends { at: number }>(key: string, maxAgeMs: number): T | null {
  try {
    const c = JSON.parse(nsGet(key) || "null") as T | null;
    return c && typeof c.at === "number" && Date.now() - c.at < maxAgeMs ? c : null;
  } catch { return null; }
}
const keep = (key: string, value: unknown) => { try { nsSet(key, JSON.stringify(value)); } catch { /* quota: fine */ } };

/** Fetch headlines; resolves with the full current list (dedupe of alerts is the notifier's job). */
export function refreshBreaking(): Promise<BreakingItem[]> {
  if (bInflight) return bInflight;
  if (breaking.status !== "ready") {
    const c = breaking.items.length ? null : recent<{ at: number; items: BreakingItem[]; sources: string[] }>(BK_KEY, 6 * 3_600_000);
    // baseline stays false: the first real answer is still the one nothing is alerted from
    setBreaking(c?.items?.length ? { items: c.items, sources: c.sources ?? [], status: "ready", baseline: false } : { ...breaking, status: "loading" });
  }
  bInflight = (async () => {
    try {
      const r = await getBreakingNews();
      if (!r.ok) {
        setBreaking({ ...breaking, status: breaking.items.length ? "ready" : "error" });
        return [];
      }
      setBreaking({ items: r.items, status: "ready", sources: r.sources, baseline: true });
      keep(BK_KEY, { at: Date.now(), items: r.items.slice(0, 60), sources: r.sources });
      return r.items;
    } catch {
      setBreaking({ ...breaking, status: breaking.items.length ? "ready" : "error" });
      return [];
    } finally {
      bInflight = null;
    }
  })();
  return bInflight;
}

export function useBreaking(): BreakingState {
  return useSyncExternalStore(
    (cb) => {
      bSubs.add(cb);
      return () => bSubs.delete(cb);
    },
    () => breaking,
    () => breaking,
  );
}

/** Current brand mark for notifications (query string defeats icons the OS cached from older logos). */
export const NOTIFY_ICON = "/icon-192.png?v=5";

/* ------------------------------------------------------------- market pulse */
interface MarketState {
  quotes: Quote[];
  status: "idle" | "loading" | "ready" | "error";
  at: number;
}
let markets: MarketState = { quotes: [], status: "idle", at: 0 };
const mSubs = new Set<() => void>();
const setMarkets = (n: MarketState) => {
  markets = n;
  mSubs.forEach((f) => f());
};
let mInflight: Promise<void> | null = null;

export function refreshMarkets(): Promise<void> {
  if (mInflight) return mInflight;
  if (markets.status !== "ready") {
    const c = markets.quotes.length ? null : recent<{ at: number; quotes: Quote[] }>(MK_KEY, 15 * 60_000);
    setMarkets(c?.quotes?.length ? { quotes: c.quotes, status: "ready", at: c.at } : { ...markets, status: "loading" });
  }
  mInflight = (async () => {
    try {
      const r = await getMarketPulse();
      if (r.ok) { setMarkets({ quotes: r.quotes, status: "ready", at: Date.now() }); keep(MK_KEY, { at: Date.now(), quotes: r.quotes }); }
      else setMarkets({ ...markets, status: markets.quotes.length ? "ready" : "error" });
    } catch {
      setMarkets({ ...markets, status: markets.quotes.length ? "ready" : "error" });
    } finally {
      mInflight = null;
    }
  })();
  return mInflight;
}

export function useMarkets(): MarketState {
  return useSyncExternalStore(
    (cb) => {
      mSubs.add(cb);
      return () => mSubs.delete(cb);
    },
    () => markets,
    () => markets,
  );
}
