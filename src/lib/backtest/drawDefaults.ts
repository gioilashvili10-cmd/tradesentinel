// "Last used" style of every drawing tool: change the colour / width / levels of a trend line once and
// every new trend line starts with it (also in the next session). Applying the factory template clears it.
import type { Drawing, DrawKind } from "./drawings";
import { getActiveUserId, readJSON, writeJSON } from "./persist";

const KEY = "ts-backtest-drawdef-v1";
export const STYLE_KEYS = ["color", "bg", "w", "dash", "fill", "levels", "lab", "ext", "rev", "pos"] as const;

let cache: Record<string, Partial<Drawing>> | null = null;
let cacheUid: string | null | undefined;

function all(): Record<string, Partial<Drawing>> {
  const uid = getActiveUserId();
  if (!cache || cacheUid !== uid) {
    const v = readJSON<unknown>(KEY, {});
    cache = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, Partial<Drawing>>) : {};
    cacheUid = uid;
  }
  return cache;
}

export function drawDefaults(kind: DrawKind): Partial<Drawing> {
  return all()[kind] ?? {};
}

/** Remember the style of this drawing as the default for the next drawings of the same tool. */
export function rememberDrawStyle(d: Drawing) {
  const cur: Record<string, unknown> = { ...(all()[d.kind] ?? {}) };
  for (const k of STYLE_KEYS) {
    const v = (d as unknown as Record<string, unknown>)[k];
    if (v === undefined) delete cur[k];
    else cur[k] = v;
  }
  cache = { ...all(), [d.kind]: cur as Partial<Drawing> };
  writeJSON(KEY, cache);
}

/** A freshly created drawing gets the remembered style of its tool. */
export function withDrawDefaults<T extends Drawing>(d: T): T {
  return { ...drawDefaults(d.kind), ...d } as T;
}
