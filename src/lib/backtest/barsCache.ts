import type { Bar } from "./core";

/**
 * Keeps the candles of a session in the browser (IndexedDB) so it can be resumed instantly and offline,
 * even when the data source can no longer serve that period. Candles are packed into one Float64Array
 * (t,o,h,l,c,v per bar) — 260k bars is ~12 MB instead of hundreds of thousands of objects.
 */
const DB = "ts-backtest-bars";
const STORE = "bars";

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function packBars(bars: Bar[]): Float64Array {
  const a = new Float64Array(bars.length * 6);
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    a[i * 6] = b.t; a[i * 6 + 1] = b.o; a[i * 6 + 2] = b.h; a[i * 6 + 3] = b.l; a[i * 6 + 4] = b.c; a[i * 6 + 5] = b.v ?? 0;
  }
  return a;
}
export function unpackBars(a: Float64Array): Bar[] {
  const out: Bar[] = new Array(a.length / 6);
  for (let i = 0; i < out.length; i++) out[i] = { t: a[i * 6], o: a[i * 6 + 1], h: a[i * 6 + 2], l: a[i * 6 + 3], c: a[i * 6 + 4], v: a[i * 6 + 5] };
  return out;
}

const key = (sessionId: string, symbol: string) => `${sessionId}::${symbol}`;

let asked = false;
export async function putSessionBars(sessionId: string, data: Record<string, Bar[]>): Promise<boolean> {
  // ask the browser not to evict these candles when it is short of disk space (a no-op where unsupported)
  if (!asked) { asked = true; try { void navigator.storage?.persist?.(); } catch { /* ignore */ } }
  const db = await open();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      const os = tx.objectStore(STORE);
      for (const [sym, bars] of Object.entries(data)) os.put(packBars(bars), key(sessionId, sym));
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = tx.onabort = () => { db.close(); resolve(false); };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

/** Returns the candles of the requested symbols, or null if any is missing. */
export async function getSessionBars(sessionId: string, symbols: string[]): Promise<Record<string, Bar[]> | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const os = tx.objectStore(STORE);
      const out: Record<string, Bar[]> = {};
      let missing = false;
      let left = symbols.length;
      for (const sym of symbols) {
        const r = os.get(key(sessionId, sym));
        r.onsuccess = () => {
          const v = r.result as Float64Array | undefined;
          if (v && v.length >= 6) out[sym] = unpackBars(v);
          else missing = true;
          if (--left === 0) { db.close(); resolve(missing ? null : out); }
        };
        r.onerror = () => { db.close(); resolve(null); };
      }
      if (symbols.length === 0) { db.close(); resolve({}); }
    } catch {
      db.close();
      resolve(null);
    }
  });
}

/** Whichever of `keys` are stored (the optional earlier-years tiers: missing ones are simply left out). */
export async function getSessionBarsLoose(sessionId: string, keys: string[]): Promise<Record<string, Bar[]>> {
  const db = await open();
  if (!db || keys.length === 0) { db?.close(); return {}; }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const os = tx.objectStore(STORE);
      const out: Record<string, Bar[]> = {};
      let left = keys.length;
      for (const k of keys) {
        const r = os.get(key(sessionId, k));
        r.onsuccess = () => {
          const v = r.result as Float64Array | undefined;
          if (v && v.length >= 6) out[k] = unpackBars(v);
          if (--left === 0) { db.close(); resolve(out); }
        };
        r.onerror = () => { if (--left === 0) { db.close(); resolve(out); } };
      }
    } catch {
      db.close();
      resolve({});
    }
  });
}

export async function deleteSessionBars(sessionId: string): Promise<void> {
  const db = await open();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      const os = tx.objectStore(STORE);
      const req = os.openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c) {
          if (String(c.key).startsWith(`${sessionId}::`)) c.delete();
          c.continue();
        }
      };
      tx.oncomplete = tx.onerror = tx.onabort = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}
