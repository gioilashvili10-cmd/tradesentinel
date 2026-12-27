import type { Bar } from "../core";

/** Things a script-style indicator can draw on the chart. Times are epoch ms, prices are chart prices. */
export interface FLine { t1: number; p1: number; t2: number; p2: number; color: string; width: number; dash: "solid" | "dotted" | "dashed"; vertical?: boolean }
/** A strip drawn in screen pixels instead of at prices (cycle rows): `top`/`bottom` = plot edge, `above`/`below` = next to the visible candles. */
export interface FRow { place: "top" | "bottom" | "above" | "below"; index: number; h: number }
export interface FBox { t1: number; t2: number; hi: number; lo: number; fill: string; border: string; text?: string; textColor?: string; row?: FRow; borderWidth?: number }
export interface FLabel { t: number; p: number; text: string; color: string; pos: "up" | "down" | "left" | "right" | "center"; size: number; anchor?: "top" | "bottom"; row?: FRow; /** with `row`: draw at this screen x (px from the left edge) instead of at time t */ sx?: number }
export interface FCell { text: string; color: string; bg?: string }
export interface FTable { pos: "tl" | "tc" | "tr" | "ml" | "mc" | "mr" | "bl" | "bc" | "br"; size: number; rows: FCell[][] }
export interface Figures { lines: FLine[]; boxes: FBox[]; labels: FLabel[]; tables: FTable[]; /** pixels the chart keeps free at the top / bottom of the price scale for pixel rows */ reserve?: { top: number; bottom: number } }
export const emptyFigures = (): Figures => ({ lines: [], boxes: [], labels: [], tables: [] });

export type Opts = Record<string, any>;
export interface Field { k: string; label: string; type: "bool" | "int" | "float" | "color" | "text" | "select" | "session" | "symbol"; def: any; group: string; options?: string[]; min?: number; max?: number; hint?: string }

export interface RunCtx {
  /** Candles of this chart (already resampled to the chart interval, up to the replay clock). */
  candles: Bar[];
  tfMin: number;
  symbol: string;
  decimals: number;
  /** Candles of another loaded instrument at the same interval (null when it isn't loaded). */
  getCandles: (symbol: string) => Bar[] | null;
}
export interface ScriptDef {
  name: string;
  desc: string;
  schema: Field[];
  /** Instruments (besides the chart's) this script needs data for. */
  needs?: (o: Opts) => string[];
  run: (ctx: RunCtx, o: Opts) => Figures;
  /** Largest chart timeframe (minutes) at which the script still draws anything, or null when it draws at every timeframe. */
  maxTf?: (o: Opts) => number | null;
}

export const defaultsOf = (schema: Field[]): Opts => Object.fromEntries(schema.map((f) => [f.k, f.def]));

/** "#rrggbb" + transparency 0..100 (Pine style: 100 = invisible) -> rgba(). */
export function rgba(hex: string, transparency = 0): string {
  const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex.trim());
  if (!m) return hex;
  const own = m[2] ? parseInt(m[2], 16) / 255 : 1;
  const v = parseInt(m[1], 16);
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${(Math.max(0, Math.min(1, 1 - transparency / 100)) * own).toFixed(3)})`;
}

/* ------------------------------------------------------------------ time zones */
const dstCache = new Map<number, [number, number]>();
function usDst(y: number): [number, number] {
  let r = dstCache.get(y);
  if (r) return r;
  const nth = (month: number, n: number) => {
    const first = new Date(Date.UTC(y, month, 1)).getUTCDay();
    return 1 + ((7 - first) % 7) + (n - 1) * 7;
  };
  r = [Date.UTC(y, 2, nth(2, 2), 7), Date.UTC(y, 10, nth(10, 1), 6)];
  dstCache.set(y, r);
  return r;
}
export interface Tz { off: (t: number) => number; f: (t: number) => TzF }
export interface TzF { y: number; mo: number; d: number; h: number; mi: number; s: number; /** 1 = Sunday … 7 = Saturday (Pine) */ dow: number; mod: number }
export function mkTz(mode: string): Tz {
  const fixed = mode.startsWith("UTC-5") ? -300 : mode.startsWith("UTC-4") ? -240 : null;
  const off = (t: number) => {
    if (fixed != null) return fixed;
    const [s, e] = usDst(new Date(t).getUTCFullYear());
    return t >= s && t < e ? -240 : -300;
  };
  const f = (t: number): TzF => {
    const x = new Date(t + off(t) * 60000);
    const h = x.getUTCHours(), mi = x.getUTCMinutes();
    return { y: x.getUTCFullYear(), mo: x.getUTCMonth() + 1, d: x.getUTCDate(), h, mi, s: x.getUTCSeconds(), dow: x.getUTCDay() + 1, mod: h * 60 + mi };
  };
  return { off, f };
}
/** Wall-clock date/time in the zone -> epoch ms. */
export function tzTime(tz: Tz, y: number, mo: number, d: number, h = 0, mi = 0): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const u = guess - tz.off(guess) * 60000;
  return guess - tz.off(u) * 60000;
}
/** "HHMM-HHMM" -> [startMin, endMin]. */
export function parseSession(s: string): [number, number] {
  const m = /^(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec((s || "").trim());
  if (!m) return [0, 0];
  return [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])];
}
export function inSession(ses: [number, number], mod: number): boolean {
  const [a, b] = ses;
  if (a === b) return false;
  return a < b ? mod >= a && mod < b : mod >= a || mod < b;
}
export const TF_LIMITS: Record<string, number> = { "1": 1, "3": 3, "5": 5, "15": 15, "30": 30, "60": 60, "240": 240, D: 1440 };
