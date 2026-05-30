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
  return localStorage.getItem(ns(key));
}

export function nsSet(key: string, val: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(ns(key), val);
}

export function nsRemove(key: string) {
  if (typeof window === "undefined") return;
  localStorage.removeItem(ns(key));
}

/** Migrate any legacy unscoped key to the given user's namespace. */
export function migrateLegacyKeysTo(userId: string, keys: string[]) {
  if (typeof window === "undefined") return;
  for (const k of keys) {
    const legacy = localStorage.getItem(k);
    if (legacy !== null && localStorage.getItem(`u:${userId}:${k}`) === null) {
      localStorage.setItem(`u:${userId}:${k}`, legacy);
      localStorage.removeItem(k);
    }
  }
}
