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

const imageMem = new Map<string, { chartImage?: string; chartImages?: string[] }>();

function isInline(v?: string) {
  return !!v && v.startsWith("data:");
}

function slim(t: Trade): Trade {
  const hasInline = isInline(t.chartImage) || (t.chartImages ?? []).some(isInline);
  if (!hasInline) return t;
  imageMem.set(t.id, { chartImage: t.chartImage, chartImages: t.chartImages });
  const images = (t.chartImages ?? []).filter((v) => !isInline(v));
  return {
    ...t,
    chartImage: isInline(t.chartImage) ? undefined : t.chartImage,
    chartImages: images.length ? images : undefined,
  };
}

/** Re-attach in-memory screenshots that were stripped from the cache. */
export function hydrateTradeImages(list: Trade[]): Trade[] {
  if (imageMem.size === 0) return list;
  return list.map((t) => {
    const mem = imageMem.get(t.id);
    if (!mem) return t;
    const hasImages = isInline(t.chartImage) || (t.chartImages ?? []).some(isInline);
    if (hasImages) return t;
    return { ...t, chartImage: mem.chartImage ?? t.chartImage, chartImages: mem.chartImages ?? t.chartImages };
  });
}

/** Write the trade cache, degrading gracefully instead of throwing. Returns success. */
export function cacheTrades(list: Trade[]): boolean {
  try {
    nsSet(KEY, JSON.stringify(list));
    return true;
  } catch {
    /* quota — fall through */
  }
  try {
    nsSet(KEY, JSON.stringify(list.map(slim)));
    return true;
  } catch (e) {
    console.error("trade cache write failed", e);
    return false;
  }
}
