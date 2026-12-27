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

/** The longest stretch of one-second candles that may be asked for at once. */
export const SECOND_SPAN = 6 * 3_600_000;

/** The window of a one-second request (epoch ms in), or null when it is not one we serve. */
export function secondWindow(start: number, end: number, latestEnd: number): { start: string; end: string } | null {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < Date.UTC(2010, 5, 7)) return null;
  const to = Math.min(end, latestEnd);
  if (end - start > SECOND_SPAN || to - start < 60_000) return null;
  const iso = (x: number) => new Date(x).toISOString().slice(0, 19) + "Z";
  return { start: iso(start), end: iso(to) };
}

/**
 * Line parser for the CSV of an OHLCV schema (ohlcv-1m / ohlcv-1h / …). Columns are found by header name, so extra
 * columns are fine. The first line it sees is the header; after that it returns one candle per row (null for junk).
 */
export function ohlcvLineParser(): (line: string) => Bar | null {
  let ix: number[] | null = null; // time, open, high, low, close, volume
  let bad = false;
  return (raw: string) => {
    const line = raw.trim();
    if (!line || bad) return null;
    if (!ix) {
      const head = line.split(",");
      const f = (n: string) => head.indexOf(n);
      ix = [f("ts_event"), f("open"), f("high"), f("low"), f("close"), f("volume")];
      if (ix.slice(0, 5).some((k) => k < 0)) bad = true;
      return null;
    }
    const f = line.split(",");
    let t: number;
    const tr = f[ix[0]];
    if (tr == null) return null; // a cut-off or short row
    if (/^\d{15,}$/.test(tr)) t = Math.floor(Number(BigInt(tr) / 1_000_000n)); // nanoseconds
    else t = Date.parse(tr.length > 23 ? tr.slice(0, 23) + "Z" : tr);
    let o = Number(f[ix[1]]), h = Number(f[ix[2]]), l = Number(f[ix[3]]), c = Number(f[ix[4]]);
    if (![t, o, h, l, c].every(Number.isFinite)) return null;
    // fixed-point prices (1e-9) if the server ignored pretty_px
    if (c > 1e8) {
      o /= 1e9; h /= 1e9; l /= 1e9; c /= 1e9;
    }
    if (o <= 0 || h <= 0 || l <= 0 || c <= 0) return null;
    const v = ix[5] >= 0 ? Number(f[ix[5]]) : undefined;
    return { t, o, h, l, c, v: v != null && Number.isFinite(v) ? v : undefined };
  };
}

/** Sort by time and merge rows that share a timestamp. */
export function tidyBars(bars: Bar[]): Bar[] {
  let sorted = true;
  for (let i = 1; i < bars.length; i++) if (bars[i].t < bars[i - 1].t) { sorted = false; break; }
  const all = sorted ? bars : bars.slice().sort((a, b) => a.t - b.t);
  const out: Bar[] = [];
  for (const b of all) {
    const last = out[out.length - 1];
    if (last && last.t === b.t) {
      if (b.h > last.h) last.h = b.h;
      if (b.l < last.l) last.l = b.l;
      last.c = b.c;
      // the same minute can arrive twice (neighbouring requests overlap by a few days): that's one candle, not double the volume
      if (b.v != null) last.v = Math.max(last.v ?? 0, b.v);
    } else out.push(b);
  }
  return out;
}

/** Parse a whole CSV text (header line first). */
export function parseOhlcvCsv(text: string): Bar[] {
  const parse = ohlcvLineParser();
  const out: Bar[] = [];
  let s = 0;
  for (;;) {
    const nl = text.indexOf("\n", s);
    const b = parse(nl === -1 ? text.slice(s) : text.slice(s, nl));
    if (b) out.push(b);
    if (nl === -1) break;
    s = nl + 1;
  }
  return tidyBars(out);
}

/**
 * Read a CSV response while it downloads and (optionally) aggregate the candles to `aggMin` minutes on the fly, so a
 * request for months of 1-minute data never holds the whole text in memory (the server has very little of it).
 */
export async function readOhlcvCsv(body: ReadableStream<Uint8Array>, aggMin: number): Promise<Bar[]> {
  const parse = ohlcvLineParser();
  const out: Bar[] = [];
  const ms = Math.max(1, aggMin) * 60_000;
  let cur: Bar | null = null;
  const add = (b: Bar) => {
    if (ms === 60_000) return void out.push(b);
    const k = Math.floor(b.t / ms) * ms;
    if (cur && cur.t === k) {
      if (b.h > cur.h) cur.h = b.h;
      if (b.l < cur.l) cur.l = b.l;
      cur.c = b.c;
      if (b.v != null) cur.v = (cur.v ?? 0) + b.v;
    } else {
      if (cur) out.push(cur);
      cur = { t: k, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v };
    }
  };
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    buf += value ? dec.decode(value, { stream: true }) : dec.decode();
    let s = 0;
    for (let nl = buf.indexOf("\n", s); nl !== -1; nl = buf.indexOf("\n", s)) {
      const b = parse(buf.slice(s, nl));
      if (b) add(b);
      s = nl + 1;
    }
    buf = buf.slice(s);
    if (done) {
      const b = parse(buf);
      if (b) add(b);
      break;
    }
  }
  const tail = cur as Bar | null;
  if (tail) out.push(tail);
  return tidyBars(out);
}

/**
 * Same as readOhlcvCsv but for a CSV that is already text: it runs in the browser, so the server only forwards the
 * provider's answer (the server has a tiny CPU budget per request; parsing tens of thousands of rows there made loads fail).
 */
export function csvToBars(text: string, aggMin: number): Bar[] {
  const parse = ohlcvLineParser();
  const out: Bar[] = [];
  const ms = Math.max(1, aggMin) * 60_000;
  let cur: Bar | null = null;
  let s = 0;
  for (;;) {
    const nl = text.indexOf("\n", s);
    const b = parse(nl === -1 ? text.slice(s) : text.slice(s, nl));
    if (b) {
      if (ms === 60_000) out.push(b);
      else {
        const k = Math.floor(b.t / ms) * ms;
        if (cur && cur.t === k) {
          if (b.h > cur.h) cur.h = b.h;
          if (b.l < cur.l) cur.l = b.l;
          cur.c = b.c;
          if (b.v != null) cur.v = (cur.v ?? 0) + b.v;
        } else {
          if (cur) out.push(cur);
          cur = { t: k, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v };
        }
      }
    }
    if (nl === -1) break;
    s = nl + 1;
  }
  if (cur) out.push(cur);
  return tidyBars(out);
}
