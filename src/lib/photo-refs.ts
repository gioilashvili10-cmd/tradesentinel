/**
 * Rules for a trade's list of screenshots, kept free of imports so they can be tested on their own.
 *
 * A screenshot is either a `data:` string (loaded, or not uploaded yet) or its storage reference `sb:<path>`.
 * The one rule that matters: a stored reference is NEVER dropped just because the picture could not be loaded.
 * It keeps its place in the list as the reference itself, so saving the list writes it back unchanged.
 */

export const REF_PREFIX = "sb:";

export const isStoredRef = (v: unknown): v is `sb:${string}` => typeof v === "string" && v.startsWith(REF_PREFIX);

export type TradeImageSet = { chartImage?: string; chartImages?: string[]; imageKeys?: string[] };

/** What a database row holds, as one ordered list (old rows only filled `chart_image`). */
export function storedList(row: { chart_image?: string | null; chart_images?: string[] | null }): string[] {
  if (row.chart_images && row.chart_images.length > 0) return row.chart_images;
  return row.chart_image ? [row.chart_image] : [];
}

/** Short identity of a stored value: the reference itself, or a fingerprint of an old inline photo. */
export const photoKey = (v: string): string =>
  isStoredRef(v) ? v : `${v.length}:${v.slice(0, 40)}:${v.slice(-40)}`;

/** Loads every entry, keeping length and order. An entry that cannot be loaded stays as it is (its reference). */
export function resolveList(list: string[], load: (v: string) => Promise<string | null>): Promise<string[]> {
  return Promise.all(
    list.map(async (v) => {
      try {
        return (await load(v)) || v;
      } catch {
        return v;
      }
    }),
  );
}

/** True while any entry is still only a reference, i.e. the set is not completely loaded. */
export const hasUnresolved = (imgs: TradeImageSet): boolean =>
  isStoredRef(imgs.chartImage) || (imgs.chartImages ?? []).some(isStoredRef);

/**
 * The list to write when a trade's screenshots are saved.
 *
 * `next`   – what the user's copy of the trade holds (already uploaded where possible)
 * `stored` – what the database holds right now
 * `had`    – keys of the stored values that copy was loaded with
 *
 * A stored value that is missing from `next` was removed by the user only if their copy ever had it. Otherwise (not
 * loaded yet, added on another device, stripped from a full local cache) it is put back where it was.
 */
export function mergeStored(next: string[], stored: string[], had: ReadonlySet<string>): string[] {
  const out = [...next];
  let at = 0;
  for (const v of stored) {
    const k = photoKey(v);
    const i = out.findIndex((x) => photoKey(x) === k);
    if (i >= 0) {
      at = i + 1;
      continue;
    }
    if (had.has(k)) continue;
    out.splice(at, 0, v);
    at += 1;
  }
  return out;
}
