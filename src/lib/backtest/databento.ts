/** Pure helpers for the Databento (CME futures) historical loader. No network, no secrets. */
import type { Bar } from "./core";

/** Our Yahoo-style symbol -> Databento continuous (calendar-roll, front month) symbol. */
const MAP: Record<string, string> = {
  "MNQ=F": "MNQ.c.0", "NQ=F": "NQ.c.0", "MES=F": "MES.c.0", "ES=F": "ES.c.0",
  "MYM=F": "MYM.c.0", "YM=F": "YM.c.0", "M2K=F": "M2K.c.0", "RTY=F": "RTY.c.0",
  "GC=F": "GC.c.0", "MGC=F": "MGC.c.0", "SI=F": "SI.c.0", "CL=F": "CL.c.0", "NG=F": "NG.c.0",
  "ZB=F": "ZB.c.0", "ZN=F": "ZN.c.0",
};
export const DATABENTO_DATASET = "GLBX.MDP3";
/** First day with CME Globex data on Databento (MNQ/MES themselves only exist from May 2019). */
export const DATABENTO_MIN_DATE = "2010-06-07";
/** Micro contracts only exist since May 2019: before that the full-size twin (same index, same price) is used. */
export const MICRO_START = "2019-05-06";
export const MICRO_TWIN: Record<string, string> = { "MNQ=F": "NQ=F", "MES=F": "ES=F", "MYM=F": "YM=F", "M2K=F": "RTY=F", "MGC=F": "GC=F" };

export const databentoSymbol = (yahoo: string): string | null => MAP[yahoo] ?? null;
export const hasDeepHistory = (yahoo: string) => yahoo in MAP;

const DAY = 86_400_000;
/** yyyy-mm-dd -> epoch ms at 00:00 UTC (null if invalid). */
export function parseDay(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s ? t : null;
}

/** Request window: a few days of context before `from`, `days` after it, never past `latestEnd`. */
export function windowFor(from: string, days: number, latestEnd: number): { start: string; end: string } | null {
  const t = parseDay(from);
  if (t == null) return null;
  const start = Math.max(t - 3 * DAY, Date.UTC(2010, 5, 7));
  const end = Math.min(t + days * DAY, latestEnd);
  if (end - t < DAY) return null; // nothing after the chosen day is available yet
  const iso = (x: number) => new Date(x).toISOString().slice(0, 19) + "Z";
  return { start: iso(start), end: iso(end) };
}

/** Parse a CSV response of the ohlcv-1m schema (columns found by header name, so extra columns are fine). */
export function parseOhlcvCsv(text: string): Bar[] {
  const lines = text.split("\n");
  if (lines.length < 2) return [];
  const head = lines[0].trim().split(",");
  const ix = (n: string) => head.indexOf(n);
  const [it, io, ih, il, ic, iv] = [ix("ts_event"), ix("open"), ix("high"), ix("low"), ix("close"), ix("volume")];
  if ([it, io, ih, il, ic].some((k) => k < 0)) return [];
  const out: Bar[] = [];
  for (let k = 1; k < lines.length; k++) {
    const line = lines[k].trim();
    if (!line) continue;
    const f = line.split(",");
    let t: number;
    const raw = f[it];
    if (/^\d{15,}$/.test(raw)) t = Math.floor(Number(BigInt(raw) / 1_000_000n)); // nanoseconds
    else t = Date.parse(raw.length > 23 ? raw.slice(0, 23) + "Z" : raw);
    let o = Number(f[io]), h = Number(f[ih]), l = Number(f[il]), c = Number(f[ic]);
    if (![t, o, h, l, c].every(Number.isFinite)) continue;
    // fixed-point prices (1e-9) if the server ignored pretty_px
    if (c > 1e8) {
      o /= 1e9; h /= 1e9; l /= 1e9; c /= 1e9;
    }
    if (o <= 0 || h <= 0 || l <= 0 || c <= 0) continue;
    const v = iv >= 0 ? Number(f[iv]) : undefined;
    out.push({ t, o, h, l, c, v: v != null && Number.isFinite(v) ? v : undefined });
  }
  out.sort((a, b) => a.t - b.t);
  return out.filter((b, i) => i === 0 || b.t !== out[i - 1].t);
}
