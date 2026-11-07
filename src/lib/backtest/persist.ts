// Small JSON store for backtest preferences. Every value is written twice:
// under the signed-in user's namespace and under a device-wide key, so it survives
// a log-out / log-in, a new session and a page where the cached login has not loaded yet.
import { getActiveUserId, nsGet, nsSet } from "@/lib/storage";

const dev = (k: string) => `ts-device:${k}`;

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = nsGet(key);
    if (raw) return JSON.parse(raw) as T;
  } catch { /* corrupt value: try the device copy */ }
  try {
    const raw = localStorage.getItem(dev(key));
    if (raw) return JSON.parse(raw) as T;
  } catch { /* storage blocked */ }
  return fallback;
}

export function writeJSON(key: string, val: unknown) {
  let j: string;
  try { j = JSON.stringify(val); } catch { return; }
  try { nsSet(key, j); } catch { /* quota: the device copy below may still fit */ }
  try { localStorage.setItem(dev(key), j); } catch { /* storage blocked / full */ }
}

export { getActiveUserId };
