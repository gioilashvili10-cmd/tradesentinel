// "My default" settings of every script indicator: save the settings of an indicator once and every new copy of it
// starts with them (also on your other devices and in the next session). "Reset to default" returns to them.
import { readJSON, writeJSON } from "./persist";
import { defaultsOf, type Field, type Opts } from "./scripts/types";

const KEY = "ts-backtest-inddef-v1";

function all(): Record<string, Opts> {
  // read fresh every time (tiny JSON, rarely called) so a change pulled from another device is seen at once
  const v = readJSON<unknown>(KEY, {});
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, Opts>) : {};
}

/** Keep only the fields the indicator still has, with a value of the right type (a renamed or removed setting never breaks a chart). */
export function cleanOpts(schema: Field[], raw: Opts | null | undefined): Opts {
  const out: Opts = {};
  if (!raw) return out;
  for (const f of schema) {
    const v = raw[f.k];
    if (v === undefined || v === null) continue;
    if (f.type === "bool") { if (typeof v === "boolean") out[f.k] = v; }
    else if (f.type === "int" || f.type === "float") { if (typeof v === "number" && Number.isFinite(v)) out[f.k] = v; }
    else if (f.type === "select") { if (typeof v === "string" && (f.options ?? []).includes(v)) out[f.k] = v; }
    else if (typeof v === "string") out[f.k] = v;
  }
  return out;
}

/** The settings the user saved for this indicator, or null when they never did. */
export function savedIndDefault(kind: string, schema: Field[]): Opts | null {
  const raw = all()[kind];
  if (!raw) return null;
  const c = cleanOpts(schema, raw);
  return Object.keys(c).length ? c : null;
}

/** Settings a brand-new copy of the indicator starts with: the factory ones, overlaid with the user's saved default. */
export function effectiveIndDefaults(kind: string, schema: Field[]): Opts {
  return { ...defaultsOf(schema), ...(savedIndDefault(kind, schema) ?? {}) };
}

export function saveIndDefault(kind: string, schema: Field[], opts: Opts) {
  writeJSON(KEY, { ...all(), [kind]: { ...defaultsOf(schema), ...cleanOpts(schema, opts) } });
}

export function clearIndDefault(kind: string) {
  const next = { ...all() };
  delete next[kind];
  writeJSON(KEY, next);
}

/** Same settings, ignoring key order. */
export function sameOpts(a: Opts, b: Opts): boolean {
  const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}
