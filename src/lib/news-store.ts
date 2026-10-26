import { useCallback, useSyncExternalStore } from "react";
import { getNewsEvents, type NewsEvent, type NewsImpact } from "@/lib/news.functions";
import { nsGet, nsSet } from "@/lib/storage";

/* ------------------------------------------------------------------ prefs */
export interface NewsPrefs {
  impacts: Record<NewsImpact, boolean>;
  notify: boolean;
  /** Minutes before the release to alert (0 = at release). */
  leads: number[];
}
export const LEAD_OPTIONS = [30, 15, 5, 1, 0] as const;
const PREFS_KEY = "ts-news-prefs-v1";
const PEVT = "ts-news-prefs-change";
const DEFAULT_PREFS: NewsPrefs = { impacts: { High: true, Medium: false, Low: false }, notify: false, leads: [5, 0] };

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

export function refreshNews(): Promise<void> {
  if (inflight) return inflight;
  if (feed.status !== "ready") setFeed({ ...feed, status: "loading" });
  inflight = (async () => {
    try {
      const r = await getNewsEvents();
      if (r.ok) setFeed({ events: r.events, status: "ready", fetchedAt: Date.now() });
      else setFeed({ ...feed, status: feed.events.length ? "ready" : "error" });
    } catch {
      setFeed({ ...feed, status: feed.events.length ? "ready" : "error" });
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
