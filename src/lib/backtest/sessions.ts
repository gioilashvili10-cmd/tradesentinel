import { getActiveUserId, nsGet, nsSet } from "@/lib/storage";
import type { ClosedTrade } from "./engine";

export interface SavedSession {
  id: string;
  savedAt: string;
  symbol: string;
  name: string;
  startBalance: number;
  endBalance: number;
  trades: ClosedTrade[];
  /** Replay window covered, epoch ms. */
  from: number;
  to: number;
}

const KEY = "ts-backtest-sessions-v1";

export function loadSessions(): SavedSession[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(nsGet(KEY) || "[]");
    return Array.isArray(v) ? (v as SavedSession[]) : [];
  } catch {
    return [];
  }
}
export function saveSession(s: SavedSession) {
  nsSet(KEY, JSON.stringify([s, ...loadSessions().filter((x) => x.id !== s.id)].slice(0, 50)));
}
export function deleteSession(id: string) {
  nsSet(KEY, JSON.stringify(loadSessions().filter((x) => x.id !== id)));
}

/* ------------------------------------------------------------------ resumable sessions */
import type { State } from "./engine";
import type { Instrument } from "./core";

/** A backtest you can leave and come back to: where the replay is, your account and every trade so far. */
export interface SessionRec {
  id: string;
  name: string;
  strategy: string;
  createdAt: number;
  updatedAt: number;
  /** Trading symbol first, then the extra charts. */
  symbols: string[];
  /** Ad-hoc tickers the user added, so their names/point values survive. */
  customs: Record<string, Instrument>;
  pointValue: number;
  decimals: number;
  commission: number;
  startBalance: number;
  /** First and last candle of the loaded data, epoch ms. */
  dataFrom: number;
  dataTo: number;
  /** Where the replay started and where it is now. */
  startT: number;
  cursorT: number;
  state: State;
}

const REC_KEY = "ts-backtest-sessions-v2";

/**
 * Sessions live in localStorage (fast, synchronous) and are mirrored to IndexedDB (roomy). When localStorage is full the
 * oldest sessions no longer fit there: they are never thrown away any more, they stay in memory and in the mirror, and
 * come back on the next visit. (Before, a full disk quota silently deleted older sessions.)
 */
const overflow = new Map<string, SessionRec>();

function readLocal(): SessionRec[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(nsGet(REC_KEY) || "[]");
    return Array.isArray(v) ? (v as SessionRec[]).filter((r) => r && r.id && r.state) : [];
  } catch {
    return [];
  }
}

export function loadSessionRecs(): SessionRec[] {
  const local = readLocal();
  if (!overflow.size) return local;
  const ids = new Set(local.map((r) => r.id));
  return [...local, ...[...overflow.values()].filter((r) => !ids.has(r.id))].sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Writes as many sessions (newest first) as the quota allows; the rest stay in `overflow`. */
function writeLocal(list: SessionRec[]): boolean {
  const keeps = [...new Set([list.length, 39, 25, 15, 8, 4, 2, 1])].filter((k) => k <= list.length).sort((a, b) => b - a);
  for (const keep of keeps) {
    try {
      nsSet(REC_KEY, JSON.stringify(list.slice(0, keep)));
      list.slice(0, keep).forEach((r) => overflow.delete(r.id));
      list.slice(keep).forEach((r) => overflow.set(r.id, r));
      return true;
    } catch {
      /* try with fewer */
    }
  }
  list.forEach((r) => overflow.set(r.id, r));
  return false; // storage blocked or full: the replay keeps working and the IndexedDB mirror still holds every session
}

export function saveSessionRec(r: SessionRec): boolean {
  void mirrorPut(r);
  const others = loadSessionRecs().filter((x) => x.id !== r.id);
  return writeLocal([r, ...others]);
}
export function deleteSessionRec(id: string) {
  overflow.delete(id);
  void mirrorDel(id);
  try {
    nsSet(REC_KEY, JSON.stringify(readLocal().filter((x) => x.id !== id)));
  } catch {
    /* ignore */
  }
}

/* ---- IndexedDB mirror ---- */
const MDB = "ts-backtest-recs";
const MST = "recs";
const mkey = (id: string) => `${getActiveUserId() ?? ""}|${id}`;
function mopen(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(MDB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(MST);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
async function mirrorPut(r: SessionRec): Promise<void> {
  const db = await mopen();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(MST, "readwrite");
      tx.objectStore(MST).put(r, mkey(r.id));
      tx.oncomplete = tx.onerror = tx.onabort = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}
async function mirrorDel(id: string): Promise<void> {
  const db = await mopen();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(MST, "readwrite");
      tx.objectStore(MST).delete(mkey(id));
      tx.oncomplete = tx.onerror = tx.onabort = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}
async function mirrorAll(): Promise<SessionRec[]> {
  const db = await mopen();
  if (!db) return [];
  const uid = getActiveUserId() ?? "";
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MST, "readonly");
      const req = tx.objectStore(MST).getAll(IDBKeyRange.bound(`${uid}|`, `${uid}|\uffff`));
      req.onsuccess = () => { db.close(); resolve(((req.result as SessionRec[]) ?? []).filter((r) => r && r.id && r.state)); };
      req.onerror = () => { db.close(); resolve([]); };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

/**
 * Call once when the page opens: brings back every session the mirror knows about that localStorage lost
 * (older ones pushed out by a full quota, or a cleared key), and backfills the mirror with sessions saved before it existed.
 */
export async function restoreSessionRecs(): Promise<SessionRec[]> {
  const local = readLocal();
  const mirror = await mirrorAll();
  const mine = new Map(mirror.map((r) => [r.id, r]));
  const have = new Map(local.map((r) => [r.id, r]));
  for (const m of mirror) {
    const l = have.get(m.id);
    if (!l || m.updatedAt > l.updatedAt) overflow.set(m.id, m);
  }
  for (const l of local) if (!mine.has(l.id)) void mirrorPut(l);
  // try to bring everything back into localStorage (newest first); whatever does not fit stays in memory + the mirror
  const all = loadSessionRecs();
  if (all.length > local.length) writeLocal(all);
  return loadSessionRecs();
}
