// Per-user localStorage namespace wrapper.
// Keys are prefixed with `u:<userId>:` when a user is logged in.
// On first registration, legacy unscoped keys are migrated to the new user.

const SESSION_KEY = "ts-session-v1";

export function getActiveUserId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as { userId: string };
    return s.userId || null;
  } catch {
    return null;
  }
}

export function ns(key: string): string {
  const uid = getActiveUserId();
  return uid ? `u:${uid}:${key}` : key;
}

export function nsGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try { return localStorage.getItem(ns(key)); } catch { return null; } // blocked / private-mode storage must not crash the page
}

/** Lets the cloud mirror (kvSync) hear about every write without this file importing it. */
type WriteHook = (key: string, val: string | null, prev: string | null) => void;
let writeHook: WriteHook | null = null;
export function setStorageWriteHook(fn: WriteHook | null) { writeHook = fn; }

/** Writes a device-wide (not per-user) key and mirrors it to the account when it is one of the synced settings. */
export function syncedSet(key: string, val: string) {
  let prev: string | null = null;
  try { prev = localStorage.getItem(key); } catch { /* ignore */ }
  try { localStorage.setItem(key, val); } catch { /* blocked / full */ }
  writeHook?.(key, val, prev);
}

/** Removes a device-wide key and its copy on the account. */
export function syncedRemove(key: string) {
  let prev: string | null = null;
  try { prev = localStorage.getItem(key); localStorage.removeItem(key); } catch { /* ignore */ }
  writeHook?.(key, null, prev);
}

export function nsSet(key: string, val: string) {
  if (typeof window === "undefined") return;
  try {
    const prev = localStorage.getItem(ns(key));
    localStorage.setItem(ns(key), val);
    writeHook?.(key, val, prev);
  } catch (e) {
    // a full disk quota is reported to the caller (it can shrink what it saves); a blocked storage is just ignored
    const name = (e as { name?: string } | null)?.name ?? "";
    if (/quota/i.test(name) || (e as { code?: number } | null)?.code === 22 || (e as { code?: number } | null)?.code === 1014) throw e;
  }
}

export function nsRemove(key: string) {
  if (typeof window === "undefined") return;
  try { const prev = localStorage.getItem(ns(key)); localStorage.removeItem(ns(key)); writeHook?.(key, null, prev); } catch { /* ignore */ }
}

/** Migrate any legacy unscoped key to the given user's namespace. */
export function migrateLegacyKeysTo(userId: string, keys: string[]) {
  if (typeof window === "undefined") return;
  for (const k of keys) {
    try {
      const legacy = localStorage.getItem(k);
      if (legacy !== null && localStorage.getItem(`u:${userId}:${k}`) === null) {
        localStorage.setItem(`u:${userId}:${k}`, legacy);
        localStorage.removeItem(k);
      }
    } catch { /* ignore */ }
  }
}
