// Mirrors the settings and small work data that used to live only in this browser (backtest chart style, templates,
// saved replay sessions, news filters, favourites ...) into the `user_kv` table, so they follow the account to every device.
//
// localStorage stays the fast synchronous copy every screen already reads. Writes are pushed (debounced) to the cloud;
// the cloud is pulled on sign-in and whenever the tab comes back to the foreground. A missing table or a network error
// never breaks the app: the data simply stays on this device until the next successful sync.

import { supabase } from "@/integrations/supabase/client";
import { getActiveUserId, ns, setStorageWriteHook } from "./storage";

/** Keys stored under the signed-in user's namespace (nsGet/nsSet). */
const NS_EXACT = new Set([
  "ts-backtest-sessions-v1",
  "ts-backtest-sessions-v2",
  "ts-backtest-speed-v2",
  "ts-backtest-step-v1",
  "ts-backtest-split-v1",
  "ts-backtest-style-v1",
  "ts-backtest-inds-v3",
  "ts-backtest-layout-v1",
  "ts-backtest-drawdef-v1",
  "ts-backtest-inddef-v1",
  "ts-backtest-chart-tpl-v1",
  "trading-journal-backtests-v1",
  "ts-news-prefs-v1",
  "ts-discipline-settings-v1",
  "ts-trial-choice-v1",
  "ts-welcome-trial-seen-v1",
  "trading-journal-tilt-until",
  "trading-journal-breath-count-v1",
  "trading-journal-rules-streak-v1",
  "ts-log-execmarks-v1",
  "ts-log-tz-v1",
  "ts-log-inds-v1",
  "ts-photo-cleanup-v1",
]);
const NS_PREFIX = ["ts-backtest-draw-", "ts-log-draw-"];
/** Device-wide keys (plain localStorage). */
const RAW_EXACT = new Set([
  "bt.favTools",
  "bt.favTf",
  "bt.favBarOn",
  "bt.indAll",
  "ts.customColors",
  "ts-journal-view",
  "ts-sharecard-variant",
  "ts:app-bg:v1",
  "ts:board:prefs:v2",
  "trade-sentinel-vision-v1",
  "ts-journal-layout",
  "ts-pnl-period",
  "ts-trajectory-grain",
  "ts-reviews-tab",
  "ts-reviews-view",
  "ts-analyses-view-v1",
  "ts-analyses-pins-v1",
  "ts-folder-names-v1",
  "ts-review-graph-pos-v2",
  "ts-cal-share-opts-v1",
  "ts-cal-share-bg-v1",
  "ts:aff-mine",
  "essence:lang",
]);
const RAW_PREFIX = ["bt.drawTpl."];
/** backtest/persist.ts also keeps a `ts-device:` copy of these. */
const DEVICE_COPY = new Set([
  "ts-backtest-speed-v2",
  "ts-backtest-step-v1",
  "ts-backtest-split-v1",
  "ts-backtest-style-v1",
  "ts-backtest-inds-v3",
  "ts-backtest-layout-v1",
  "ts-backtest-drawdef-v1",
  "ts-backtest-inddef-v1",
  "ts-backtest-chart-tpl-v1",
  "ts-log-execmarks-v1",
  "ts-log-tz-v1",
  "ts-log-inds-v1",
]);
/** Collections the user builds up by hand: when a browser meets the account for the first time, nothing on either side is dropped. */
const UNION = new Set([
  "ts-backtest-chart-tpl-v1", "ts-backtest-drawdef-v1", "ts-backtest-inddef-v1",
  "ts.customColors", "bt.favTools", "bt.favTf", "ts-analyses-pins-v1", "ts-folder-names-v1", "ts-review-graph-pos-v2",
  "ts-photo-cleanup-v1",
]);
const UNION_PREFIX = ["bt.drawTpl.", "ts-backtest-draw-", "ts-log-draw-"];
/** The only keys the app ever removes: everything else is kept here even if its row on the account is gone. */
const REMOVABLE = new Set(["ts-review-graph-pos-v2", "ts-cal-share-bg-v1", "trading-journal-tilt-until"]);
/** Lists of records with an id: if two devices both have some, keep the union instead of dropping one side. */
const MERGE_BY_ID = new Set(["ts-backtest-sessions-v1", "ts-backtest-sessions-v2"]);

const MAX_VALUE = 1_500_000; // characters; bigger values stay on this device
const PUSH_DELAY = 1200;
const EVT = "ts-kv-updated";

const isRaw = (k: string) => RAW_EXACT.has(k) || RAW_PREFIX.some((p) => k.startsWith(p));
const isNs = (k: string) => NS_EXACT.has(k) || NS_PREFIX.some((p) => k.startsWith(p));
export const isSyncedKey = (k: string) => isRaw(k) || isNs(k);

const localKey = (k: string) => (isRaw(k) ? k : ns(k));
const readLocal = (k: string): string | null => { try { return localStorage.getItem(localKey(k)); } catch { return null; } };
function writeLocal(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(localKey(k));
    else localStorage.setItem(localKey(k), v);
    if (DEVICE_COPY.has(k)) {
      if (v === null) localStorage.removeItem(`ts-device:${k}`);
      else localStorage.setItem(`ts-device:${k}`, v);
    }
  } catch { /* storage blocked / full */ }
}

/* ---- bookkeeping: when each key last changed here and when it was last in step with the cloud ---- */
type Meta = Record<string, { changed: number; synced: number }>;
const metaKey = (uid: string) => `ts-kv-meta:${uid}`;
const OWNER_KEY = "ts-kv-owner";
function readMeta(uid: string): Meta {
  try { return JSON.parse(localStorage.getItem(metaKey(uid)) || "{}") as Meta; } catch { return {}; }
}
function writeMeta(uid: string, m: Meta) {
  try { localStorage.setItem(metaKey(uid), JSON.stringify(m)); } catch { /* ignore */ }
}

let pulling = false;
let pulledFor: string | null = null;
const pending = new Map<string, string | null>();
let timer: ReturnType<typeof setTimeout> | null = null;
let warned = false;

const warnOnce = (msg: string, e?: unknown) => {
  if (warned) return;
  warned = true;
  console.warn(`[kvSync] ${msg}`, e ?? "");
};

async function flush() {
  timer = null;
  firstPendingAt = 0;
  const uid = getActiveUserId();
  if (!uid || pending.size === 0) return;
  const batch = [...pending];
  pending.clear();
  const now = new Date().toISOString();
  const up = batch.filter(([, v]) => v !== null && v.length <= MAX_VALUE).map(([key, v]) => ({ user_id: uid, key, value: v as string, updated_at: now }));
  const del = batch.filter(([, v]) => v === null).map(([k]) => k);
  try {
    if (up.length) {
      const { error } = await supabase.from("user_kv").upsert(up, { onConflict: "user_id,key" });
      if (error) throw error;
    }
    if (del.length) {
      const { error } = await supabase.from("user_kv").delete().eq("user_id", uid).in("key", del);
      if (error) throw error;
    }
    const meta = readMeta(uid);
    const t = Date.parse(now);
    for (const r of up) meta[r.key] = { changed: meta[r.key]?.changed ?? t, synced: t };
    for (const k of del) delete meta[k];
    writeMeta(uid, meta);
  } catch (e) {
    warnOnce("could not save to the account (kept on this device, will retry)", e);
    for (const [k, v] of batch) if (!pending.has(k)) pending.set(k, v);
    timer = setTimeout(() => void flush(), 15_000);
  }
}

let firstPendingAt = 0;
const MAX_WAIT = 20_000; // under a constant stream of writes (replaying) still save at least this often

function onLocalWrite(key: string, val: string | null, prev: string | null) {
  if (!isSyncedKey(key) || val === prev) return; // screens re-write unchanged values when they mount
  const uid = getActiveUserId();
  // before the first pull of this session the browser may still hold stale or default values: never push those over the account
  if (!uid || pulledFor !== uid) return;
  const meta = readMeta(uid);
  meta[key] = { changed: Date.now(), synced: meta[key]?.synced ?? 0 };
  writeMeta(uid, meta);
  pending.set(key, val);
  if (!firstPendingAt) firstPendingAt = Date.now();
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(), Math.max(0, Math.min(PUSH_DELAY, firstPendingAt + MAX_WAIT - Date.now())));
}

function mergeById(a: string, b: string): string | null {
  try {
    const A = JSON.parse(a) as Array<Record<string, unknown>>;
    const B = JSON.parse(b) as Array<Record<string, unknown>>;
    if (!Array.isArray(A) || !Array.isArray(B)) return null;
    const stamp = (x: Record<string, unknown>) => Number(x.updatedAt ?? (typeof x.savedAt === "string" ? Date.parse(x.savedAt) : x.savedAt) ?? 0) || 0;
    const byId = new Map<string, Record<string, unknown>>();
    for (const x of [...B, ...A]) {
      const id = String(x.id);
      const cur = byId.get(id);
      if (!cur || stamp(x) >= stamp(cur)) byId.set(id, x);
    }
    return JSON.stringify([...byId.values()].sort((x, y) => stamp(y) - stamp(x)).slice(0, 50));
  } catch { return null; }
}

/** Both sides of a list or a name->value map together; the account wins where they disagree. Null when they are neither. */
function unionOf(local: string, cloud: string): string | null {
  try {
    const a = JSON.parse(local) as unknown, b = JSON.parse(cloud) as unknown;
    if (Array.isArray(a) && Array.isArray(b)) {
      const idOf = (x: unknown) => {
        const o = x as { id?: unknown; name?: unknown } | null;
        return o && typeof o === "object" ? String(o.id ?? o.name ?? JSON.stringify(o)) : String(x);
      };
      const by = new Map<string, unknown>();
      for (const x of [...a, ...b]) by.set(idOf(x), x);
      return JSON.stringify([...by.values()]);
    }
    const plain = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x);
    return plain(a) && plain(b) ? JSON.stringify({ ...(a as object), ...(b as object) }) : null;
  } catch { return null; }
}

type Row = { key: string; value: string; updated_at: string };
/** Every row of the account: the server hands out at most 1000 at a time, and drawings add up. */
async function allRows(uid: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await supabase.from("user_kv").select("key,value,updated_at").eq("user_id", uid).order("key").range(from, from + 499);
    if (error) throw error;
    out.push(...((data ?? []) as Row[]));
    if (!data || data.length < 500) return out;
  }
}

/** Device-wide keys of the account that used this browser before are set aside (not lost) and ours brought back. */
function swapOwner(from: string, to: string) {
  const stash = (uid: string) => `ts-kv-stash:${uid}:`;
  try {
    const theirs: string[] = [], mine: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (isRaw(k)) theirs.push(k);
      else if (k.startsWith(stash(to))) mine.push(k);
    }
    for (const k of theirs) {
      const v = localStorage.getItem(k);
      localStorage.removeItem(k);
      if (v !== null) try { localStorage.setItem(stash(from) + k, v); } catch { /* full: it is on their account already */ }
    }
    for (const k of mine) {
      const v = localStorage.getItem(k);
      localStorage.removeItem(k);
      if (v !== null) localStorage.setItem(k.slice(stash(to).length), v);
    }
  } catch { /* storage blocked */ }
}

/**
 * A list the user edits by hand (templates). The change is made on top of what the account holds right now, so a second
 * device that is open at the same time cannot wipe it, and it is saved at once. `saved` is false when the account could
 * not be reached: the change is then kept here and sent later.
 */
export async function editSyncedList<T>(key: string, change: (list: T[]) => T[]): Promise<{ list: T[]; saved: boolean }> {
  const parse = (v: string | null): T[] => { try { const x = JSON.parse(v || "[]"); return Array.isArray(x) ? (x as T[]) : []; } catch { return []; } };
  const uid = getActiveUserId();
  const base = (await readSyncedList<T>(key)) ?? parse(readLocal(key));
  const list = change(base);
  const value = JSON.stringify(list);
  writeLocal(key, value);
  if (!uid) return { list, saved: false };
  pending.delete(key);
  const now = new Date();
  const meta = readMeta(uid);
  meta[key] = { changed: now.getTime(), synced: meta[key]?.synced ?? 0 };
  writeMeta(uid, meta);
  try {
    const { error } = await supabase.from("user_kv").upsert([{ user_id: uid, key, value, updated_at: now.toISOString() }], { onConflict: "user_id,key" });
    if (error) throw error;
    const m = readMeta(uid);
    m[key] = { changed: now.getTime(), synced: now.getTime() };
    writeMeta(uid, m);
    return { list, saved: true };
  } catch (e) {
    warnOnce("could not save to the account (kept on this device, will retry)", e);
    pending.set(key, value);
    if (!timer) timer = setTimeout(() => void flush(), 15_000);
    return { list, saved: false };
  }
}

/** The list as the account holds it now (and keeps this browser's copy in step). Null when the account can't be asked. */
export async function readSyncedList<T>(key: string): Promise<T[] | null> {
  const uid = getActiveUserId();
  if (!uid) return null;
  try {
    const { data, error } = await supabase.from("user_kv").select("value,updated_at").eq("user_id", uid).eq("key", key).maybeSingle();
    if (error) throw error;
    const meta = readMeta(uid);
    const m = meta[key];
    const local = readLocal(key);
    // changes made here that have not reached the account yet come first
    if (m && m.changed > m.synced && local !== null) return JSON.parse(local) as T[];
    if (!data) return null;
    const value = local !== null && !m ? (unionOf(local, data.value) ?? data.value) : data.value;
    writeLocal(key, value);
    const t = Date.parse(data.updated_at) || 0;
    meta[key] = value === data.value ? { changed: t, synced: t } : { changed: Date.now(), synced: t };
    writeMeta(uid, meta);
    if (value !== data.value) { pending.set(key, value); if (!timer) timer = setTimeout(() => void flush(), PUSH_DELAY); }
    return JSON.parse(value) as T[];
  } catch (e) {
    warnOnce("could not read from the account", e);
    return null;
  }
}

/** Reconciles this browser with the account. Resolves to the keys whose local value was replaced by a newer cloud value. */
export async function pullKv(): Promise<string[]> {
  const uid = getActiveUserId();
  if (!uid || pulling) return [];
  pulling = true;
  const changed: string[] = [];
  try {
    const rows = new Map<string, Row>((await allRows(uid)).map((r) => [r.key, r]));

    // Device-wide keys belong to whoever used this browser last; never push another account's values.
    let owner: string | null = null;
    try { owner = localStorage.getItem(OWNER_KEY); } catch { /* ignore */ }
    if (owner && owner !== uid) swapOwner(owner, uid);
    try { localStorage.setItem(OWNER_KEY, uid); } catch { /* ignore */ }

    const meta = readMeta(uid);
    const push: Array<{ user_id: string; key: string; value: string; updated_at: string }> = [];
    const stamp = new Date().toISOString();

    // 1) every cloud row
    for (const [key, row] of rows) {
      if (!isSyncedKey(key)) continue;
      const local = readLocal(key);
      const cloudT = Date.parse(row.updated_at) || 0;
      if (local === row.value) { meta[key] = { changed: meta[key]?.changed ?? 0, synced: cloudT }; continue; }
      const m = meta[key];
      if (local !== null && m && m.changed > m.synced) {
        // edited here after the last sync: this device wins
        push.push({ user_id: uid, key, value: local, updated_at: stamp });
        continue;
      }
      if (local !== null && !m && MERGE_BY_ID.has(key)) {
        const merged = mergeById(local, row.value);
        if (merged) {
          writeLocal(key, merged);
          push.push({ user_id: uid, key, value: merged, updated_at: stamp });
          changed.push(key);
          continue;
        }
      }
      if (local !== null && !m && (UNION.has(key) || UNION_PREFIX.some((p) => key.startsWith(p)))) {
        const merged = unionOf(local, row.value);
        if (merged) {
          writeLocal(key, merged);
          if (merged === row.value) meta[key] = { changed: cloudT, synced: cloudT };
          else push.push({ user_id: uid, key, value: merged, updated_at: stamp });
          if (merged !== local) changed.push(key);
          continue;
        }
      }
      if (local !== null && !m) {
        // first meeting of this browser and the account: keep the richer value (a fresh browser only holds defaults), back up the other
        if (local.length > row.value.length) {
          try { localStorage.setItem(`ts-kv-backup:${key}`, row.value.slice(0, MAX_VALUE)); } catch { /* ignore */ }
          push.push({ user_id: uid, key, value: local, updated_at: stamp });
          continue;
        }
        try { localStorage.setItem(`ts-kv-backup:${key}`, local.slice(0, MAX_VALUE)); } catch { /* ignore */ }
      }
      writeLocal(key, row.value);
      meta[key] = { changed: cloudT, synced: cloudT };
      changed.push(key);
    }

    // 2) values that exist only here (first sync of an existing browser): upload them
    const localKeys: string[] = [];
    try {
      const prefix = `u:${uid}:`;
      for (let i = 0; i < localStorage.length; i++) {
        const raw = localStorage.key(i);
        if (!raw) continue;
        const k = raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
        if (isSyncedKey(k) && (isRaw(k) ? raw === k : raw === prefix + k)) localKeys.push(k);
      }
    } catch { /* ignore */ }
    for (const key of new Set(localKeys)) {
      if (rows.has(key)) continue;
      const m = meta[key];
      if (REMOVABLE.has(key) && m && m.synced > 0 && m.changed <= m.synced) {
        // it was on the account and is gone from there: removed on another device, not something to upload again
        writeLocal(key, null);
        delete meta[key];
        changed.push(key);
        continue;
      }
      const v = readLocal(key);
      if (v === null || v === "" || v === "null" || v.length > MAX_VALUE) continue;
      push.push({ user_id: uid, key, value: v, updated_at: stamp });
    }

    if (push.length) {
      for (let i = 0; i < push.length; i += 25) {
        const part = push.slice(i, i + 25);
        const { error: e2 } = await supabase.from("user_kv").upsert(part, { onConflict: "user_id,key" });
        if (e2) throw e2;
        const t = Date.parse(stamp);
        for (const r of part) meta[r.key] = { changed: meta[r.key]?.changed ?? t, synced: t };
      }
    }
    writeMeta(uid, meta);
    pulledFor = uid;
  } catch (e) {
    warnOnce("could not read from the account", e);
  } finally {
    pulling = false;
  }
  if (changed.length) {
    try { window.dispatchEvent(new CustomEvent(EVT, { detail: { keys: changed } })); } catch { /* ignore */ }
  }
  return changed;
}

let started = false;
/** Hooks local writes and tab focus. Safe to call more than once. */
export function startKvSync(onRemoteChange?: (keys: string[]) => void): () => void {
  if (typeof window === "undefined" || started) return () => {};
  started = true;
  setStorageWriteHook(onLocalWrite);
  let last = 0;
  const refresh = async () => {
    if (document.visibilityState !== "visible" || Date.now() - last < 30_000) return;
    last = Date.now();
    if (timer) { clearTimeout(timer); await flush(); } // never pull over something not yet saved
    const keys = await pullKv();
    if (keys.length) onRemoteChange?.(keys);
  };
  const flushNow = () => { if (timer) { clearTimeout(timer); void flush(); } };
  const onHide = () => { if (document.visibilityState === "hidden") flushNow(); };
  document.addEventListener("visibilitychange", refresh);
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", flushNow);
  return () => {
    started = false;
    setStorageWriteHook(null);
    document.removeEventListener("visibilitychange", refresh);
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", flushNow);
  };
}

export function resetKvState() {
  pending.clear();
  if (timer) { clearTimeout(timer); timer = null; }
  pulledFor = null;
}
export const kvPulledFor = () => pulledFor;
