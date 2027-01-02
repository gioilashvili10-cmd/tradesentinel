// Resilient localStorage cache writer for trades.
//
// Inline base64 chart screenshots can easily blow past the ~5MB localStorage
// quota. When that happens the old code threw inside saveTrades(), which meant
// the trade was never cached AND never pushed to the cloud — the trade simply
// vanished. This module always gets a write through: full payload first, then a
// slimmed payload with inline images stripped (kept in memory for the session,
// and always safe in the cloud).

import { nsSet } from "./storage";
import type { Trade } from "./trades";

const KEY = "trading-journal-trades-v1";

type Images = { chartImage?: string; chartImages?: string[]; imageKeys?: string[] };
const imageMem = new Map<string, Images>();

function isInline(v?: string) {
  return !!v && v.startsWith("data:");
}

function slim(t: Trade): Trade {
  const hasInline = isInline(t.chartImage) || (t.chartImages ?? []).some(isInline);
  if (!hasInline) return t;
  imageMem.set(t.id, { chartImage: t.chartImage, chartImages: t.chartImages, imageKeys: t.imageKeys });
  // all or nothing: a shortened list would look complete and could be saved over the full one. A copy without the
  // pictures must not claim to have had them either, or saving it would remove them.
  return { ...t, chartImage: undefined, chartImages: undefined, imageKeys: undefined, hasImages: true };
}

/**
 * Store screenshots fetched on demand (they are deliberately excluded from the
 * bulk trade list query, which used to ship tens of megabytes on every load).
 */
export function setTradeImages(id: string, imgs: Images) {
  imageMem.set(id, imgs);
}

/** Drop the in-memory screenshots of a trade, so they are read again. */
export function forgetTradeImages(id: string) {
  imageMem.delete(id);
}

/** Screenshots already fetched for this trade in this session, if any. */
export function getTradeImages(id: string) {
  return imageMem.get(id);
}

/** Re-attach in-memory screenshots that were stripped from the cache. */
export function hydrateTradeImages(list: Trade[]): Trade[] {
  if (imageMem.size === 0) return list;
  return list.map((t) => {
    const mem = imageMem.get(t.id);
    if (!mem) return t;
    // a trade that already lists screenshots (pictures or references) keeps its own list; an empty list means "removed"
    if (t.chartImage || t.chartImages) return t;
    return { ...t, chartImage: mem.chartImage ?? t.chartImage, chartImages: mem.chartImages ?? t.chartImages, imageKeys: mem.imageKeys };
  });
}

// In-memory mirror of the last successfully written cache. Every read path
// (loadTrades) prefers this over localStorage so edits/delete/add reflect
// INSTANTLY on all stats — even when the localStorage write had to degrade
// (quota) or a storage event races the UI update.
let lastCache: Trade[] | null = null;

/** The exact list currently in the cache (image-slimmed variant included). */
export function readCachedTrades(): Trade[] | null {
  return lastCache;
}

/** Write the trade cache, degrading gracefully instead of throwing. Returns success. */
export function cacheTrades(list: Trade[]): boolean {
  try {
    nsSet(KEY, JSON.stringify(list));
    lastCache = list;
    return true;
  } catch {
    /* quota — fall through */
  }
  try {
    const slimmed = list.map(slim);
    nsSet(KEY, JSON.stringify(slimmed));
    lastCache = slimmed;
    return true;
  } catch (e) {
    console.error("trade cache write failed", e);
    // Even with no localStorage at all, keep the session mirror so the UI
    // never reverts to stale stats.
    lastCache = list;
    return false;
  }
}
