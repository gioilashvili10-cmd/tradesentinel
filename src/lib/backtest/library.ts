import type { Bar } from "./core";
import { supabase } from "@/integrations/supabase/client";

/**
 * The admin's own market-data library: 1-minute futures candles (ES, NQ, GC) imported from per-year parquet files
 * (`es_1min_2011.parquet` ...). The original files are kept as they are in this browser (IndexedDB, compressed, ~120 MB for
 * everything) and one year is decoded only when a replay needs it, so nothing is uploaded and nothing is paid for.
 *
 * The files hold naive `Date` ("YYYY-MM-DD") and `Time` ("HH:MM:SS") strings in UTC, plus Open/High/Low/Close/Volume.
 */
export type LibRoot = "es" | "nq" | "gc";
export type LibFile = { key: string; root: LibRoot; year: number; name: string; size: number; bars: number; from: number; to: number; addedAt: number; /** saved in the cloud bucket */ cloud?: boolean; /** a copy is in this browser */ local?: boolean };

const DB = "ts-market-library";
const META = "meta";
const BLOB = "blobs";
/** Private Supabase Storage bucket (admin-only policies): the permanent home of the files; this browser keeps a fast copy. */
const BUCKET = "market-data";

/** Yahoo-style symbols used by the backtest -> library root (micros track the full-size contract's price). */
const ROOT_OF: Record<string, LibRoot> = { "ES=F": "es", "MES=F": "es", "NQ=F": "nq", "MNQ=F": "nq", "GC=F": "gc", "MGC=F": "gc" };
export const libraryRoot = (symbol: string): LibRoot | null => ROOT_OF[symbol] ?? null;

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(META);
        req.result.createObjectStore(BLOB);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const wrap = <T,>(r: IDBRequest<T>): Promise<T | undefined> => new Promise((res) => { r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); });

let metaCache: LibFile[] | null = null;

async function localIndex(): Promise<LibFile[]> {
  const db = await open();
  if (!db) return [];
  try {
    return ((await wrap(db.transaction(META, "readonly").objectStore(META).getAll())) as LibFile[] | undefined) ?? [];
  } catch {
    return [];
  } finally {
    db.close();
  }
}

/** Files that live in the cloud bucket (name + size only; the year's span is a safe estimate until it is opened here). */
async function remoteIndex(): Promise<LibFile[]> {
  try {
    const { data, error } = await supabase.storage.from(BUCKET).list("", { limit: 1000 });
    if (error || !data) return [];
    const out: LibFile[] = [];
    for (const o of data) {
      const id = parseFileName(o.name);
      if (!id) continue;
      const size = Number((o.metadata as { size?: number } | null)?.size ?? 0);
      out.push({ key: `${id.root}_${id.year}`, root: id.root, year: id.year, name: o.name, size, bars: 0, from: Date.UTC(id.year, 0, 1), to: Date.UTC(id.year + 1, 0, 1) - 1, addedAt: Date.parse(o.created_at ?? "") || 0, cloud: true });
    }
    return out;
  } catch {
    return [];
  }
}

/** Everything the library holds: the cloud files, with the exact figures where this browser has already read them. */
export async function libraryIndex(force = false): Promise<LibFile[]> {
  if (metaCache && !force) return metaCache;
  const [loc, rem] = await Promise.all([localIndex(), remoteIndex()]);
  const map = new Map<string, LibFile>();
  for (const r of rem) map.set(r.key, r);
  for (const l of loc) map.set(l.key, { ...l, cloud: map.has(l.key) || l.cloud, local: true });
  for (const r of rem) { const m = map.get(r.key)!; if (!m.local) m.local = false; }
  metaCache = [...map.values()].sort((a, b) => a.root.localeCompare(b.root) || a.year - b.year);
  return metaCache;
}

const dayCache = new Map<string, number>();
function dayMs(s: string): number {
  let v = dayCache.get(s);
  if (v === undefined) {
    const y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
    v = Date.UTC(y, m - 1, d);
    if (dayCache.size > 5000) dayCache.clear();
    dayCache.set(s, v);
  }
  return v;
}

/** Decode one parquet file into candles (sorted, de-duplicated, no broken OHLC). Throws a readable message when the format is wrong. */
export async function parseParquet(buf: ArrayBuffer): Promise<Bar[]> {
  const [{ parquetReadObjects }, { compressors }] = await Promise.all([import("hyparquet"), import("hyparquet-compressors")]);
  const rows = (await parquetReadObjects({ file: buf, compressors, columns: ["Date", "Time", "Open", "High", "Low", "Close", "Volume"] })) as Record<string, unknown>[];
  if (!rows.length) throw new Error("the file has no rows");
  const first = rows[0];
  for (const c of ["Date", "Time", "Open", "High", "Low", "Close"]) if (!(c in first)) throw new Error(`column "${c}" is missing`);
  const out: Bar[] = [];
  for (const r of rows) {
    const d = r.Date, tm = r.Time;
    if (typeof d !== "string" || typeof tm !== "string") continue;
    const t = dayMs(d) + (+tm.slice(0, 2)) * 3_600_000 + (+tm.slice(3, 5)) * 60_000 + (+tm.slice(6, 8)) * 1000;
    const o = Number(r.Open), h = Number(r.High), l = Number(r.Low), c = Number(r.Close);
    if (!(t > 0) || !(o > 0) || !(h > 0) || !(l > 0) || !(c > 0) || h < l) continue;
    out.push({ t, o, h, l, c, v: r.Volume == null ? 0 : Number(r.Volume) });
  }
  if (!out.length) throw new Error("no valid candles in the file");
  out.sort((a, b) => a.t - b.t);
  const clean: Bar[] = [];
  for (const b of out) if (!clean.length || clean[clean.length - 1].t !== b.t) clean.push(b);
  return clean;
}

const FILE_RE = /^(es|nq|gc)_1min_(\d{4})\.parquet$/i;
export const parseFileName = (name: string): { root: LibRoot; year: number } | null => {
  const m = FILE_RE.exec(name.trim());
  return m ? { root: m[1].toLowerCase() as LibRoot, year: +m[2] } : null;
};

/** Validate a file by decoding it, then keep the original bytes. Returns the stored summary. */
export async function importParquet(file: File): Promise<LibFile> {
  const id = parseFileName(file.name);
  if (!id) throw new Error("name must look like es_1min_2011.parquet");
  const buf = await file.arrayBuffer();
  // quick check of the file's footer (columns + row count) instead of decoding every candle: a year is decoded only when a replay needs it
  const { parquetMetadata } = await import("hyparquet");
  const md = parquetMetadata(buf) as { num_rows: bigint | number; schema: { name: string }[] };
  const cols = new Set(md.schema.map((c) => c.name));
  for (const c of ["Date", "Time", "Open", "High", "Low", "Close"]) if (!cols.has(c)) throw new Error(`column "${c}" is missing`);
  const rowsN = Number(md.num_rows);
  if (!(rowsN > 0)) throw new Error("the file has no rows");
  const db = await open();
  if (!db) throw new Error("this browser can't store the library (IndexedDB is unavailable)");
  const key = `${id.root}_${id.year}`;
  const meta: LibFile = { key, root: id.root, year: id.year, name: file.name, size: file.size, bars: rowsN, from: Date.UTC(id.year, 0, 1), to: Date.UTC(id.year + 1, 0, 1) - 1, addedAt: Date.now() };
  try { void navigator.storage?.persist?.(); } catch { /* ignore */ }
  // the permanent copy first (so it is there from any device), then the fast copy in this browser
  let cloudErr = "";
  const up = await supabase.storage.from(BUCKET).upload(`${id.root}_1min_${id.year}.parquet`, new Blob([buf]), { upsert: true, contentType: "application/octet-stream" });
  if (up.error) cloudErr = up.error.message;
  else meta.cloud = true;
  await new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction([META, BLOB], "readwrite");
      tx.objectStore(BLOB).put(buf, key);
      tx.objectStore(META).put(meta, key);
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(new Error("the browser refused to store the file (out of space?)"));
    } catch (e) {
      reject(e instanceof Error ? e : new Error("store failed"));
    }
  }).finally(() => db.close());
  parsed.delete(key);
  metaCache = null;
  if (cloudErr) throw new Error(`kept in this browser only; the cloud save failed (${cloudErr})`);
  return meta;
}

/** Removes this browser's copies only. The files in the cloud bucket are never touched here. */
export async function clearLibrary(root?: LibRoot): Promise<void> {
  const db = await open();
  if (!db) return;
  const keys = (await localIndex()).filter((f) => !root || f.root === root).map((f) => f.key);
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([META, BLOB], "readwrite");
      for (const k of keys) { tx.objectStore(META).delete(k); tx.objectStore(BLOB).delete(k); }
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch { resolve(); }
  }).finally(() => db.close());
  for (const k of keys) parsed.delete(k);
  metaCache = null;
}

/** Keep a downloaded file in this browser (with its exact figures) so the next replay doesn't download it again. */
async function keepLocal(f: LibFile, buf: ArrayBuffer, bars: Bar[]): Promise<void> {
  const db = await open();
  if (!db) return;
  const meta: LibFile = { ...f, bars: bars.length, from: bars[0].t, to: bars[bars.length - 1].t, cloud: true, local: true };
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([META, BLOB], "readwrite");
      tx.objectStore(BLOB).put(buf, f.key);
      tx.objectStore(META).put(meta, f.key);
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch { resolve(); }
  }).finally(() => db.close());
  metaCache = null;
}

/** The last few decoded years stay in memory (a replay walks forward through one or two of them). */
const parsed = new Map<string, Bar[]>();
async function yearBars(f: LibFile): Promise<Bar[] | null> {
  const hit = parsed.get(f.key);
  if (hit) { parsed.delete(f.key); parsed.set(f.key, hit); return hit; }
  const db = await open();
  if (!db) return null;
  try {
    let buf = (await wrap(db.transaction(BLOB, "readonly").objectStore(BLOB).get(f.key))) as ArrayBuffer | undefined;
    let fromCloud = false;
    if (!buf) {
      const dl = await supabase.storage.from(BUCKET).download(`${f.root}_1min_${f.year}.parquet`);
      if (dl.error || !dl.data) return null;
      buf = await dl.data.arrayBuffer();
      fromCloud = true;
    }
    const bars = await parseParquet(buf);
    if (fromCloud) await keepLocal(f, buf, bars);
    parsed.set(f.key, bars);
    while (parsed.size > 3) parsed.delete(parsed.keys().next().value as string);
    return bars;
  } catch {
    return null;
  } finally {
    db.close();
  }
}

function lowerBound(a: Bar[], t: number): number {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].t < t) lo = m + 1; else hi = m; }
  return lo;
}

/** Merge 1-minute candles into `aggMin`-minute candles (UTC-aligned, same as the provider path). */
export function aggregate(bars: Bar[], aggMin: number): Bar[] {
  if (aggMin <= 1) return bars;
  const ms = aggMin * 60_000;
  const out: Bar[] = [];
  let cur: Bar | null = null;
  for (const b of bars) {
    const k = Math.floor(b.t / ms) * ms;
    if (cur && cur.t === k) {
      if (b.h > cur.h) cur.h = b.h;
      if (b.l < cur.l) cur.l = b.l;
      cur.c = b.c;
      cur.v = (cur.v ?? 0) + (b.v ?? 0);
    } else {
      if (cur) out.push(cur);
      cur = { t: k, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v ?? 0 };
    }
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Candles of `symbol` in [from, to) from the library, merged to `aggMin` minutes, or null when the library holds nothing
 * for that instrument and period (the caller then falls back to the provider).
 */
export async function libraryBars(symbol: string, from: number, to: number, aggMin = 1): Promise<Bar[] | null> {
  const root = libraryRoot(symbol);
  if (!root) return null;
  const files = (await libraryIndex()).filter((f) => f.root === root && f.to >= from && f.from < to);
  if (!files.length) return null;
  const parts: Bar[] = [];
  for (const f of files) {
    const all = await yearBars(f);
    if (!all) continue;
    const a = lowerBound(all, from), b = lowerBound(all, to);
    for (let i = a; i < b; i++) parts.push(all[i]);
  }
  return parts.length ? aggregate(parts, aggMin) : null;
}
