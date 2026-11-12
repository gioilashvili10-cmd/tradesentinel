/**
 * Session calendars: where one candle of a day / week / month starts for each kind of market.
 * Pure and fast (no Intl) — it runs once per bar when a long history is resampled.
 *
 *  - "cme": CME Globex futures. The trading day starts 18:00 New York time the evening before, so a daily
 *           candle is Sun/Mon-Thu 18:00 → 17:00 next day and carries the date of the day it closes
 *           (what TradingView shows for NQ1!, ES1!, …). Weeks start with the Sunday-evening session.
 *  - "ny":  stocks, ETFs, indices — the New York calendar day (pre- and after-market stay in their own day).
 *  - "fx":  forex spot. The trading day starts 17:00 New York time (what TradingView shows for EURUSD etc.).
 *  - "utc": crypto and anything unknown — UTC days (the previous behaviour).
 */
export type Anchor = "utc" | "ny" | "cme" | "fx";

const H = 3_600_000;
const DAY = 86_400_000;
export const WEEK_MIN = 10_080;
export const MONTH_MIN = 43_200;

/** Day of the month of the n-th Sunday (n ≥ 1) or the last one (n = -1). */
function sunday(y: number, m: number, n: number): number {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
    return 1 + ((7 - first) % 7) + (n - 1) * 7;
  }
  const last = new Date(Date.UTC(y, m + 1, 0));
  return last.getUTCDate() - last.getUTCDay();
}

const dstCache = new Map<number, [number, number]>();
/** [start, end) of US daylight saving time in UTC ms for a year (rules of 2007+, 1987–2006 and the older ones). */
function dstWindow(y: number): [number, number] {
  let w = dstCache.get(y);
  if (!w) {
    if (y >= 2007) w = [Date.UTC(y, 2, sunday(y, 2, 2), 7), Date.UTC(y, 10, sunday(y, 10, 1), 6)];
    else if (y >= 1987) w = [Date.UTC(y, 3, sunday(y, 3, 1), 7), Date.UTC(y, 9, sunday(y, 9, -1), 6)];
    else w = [Date.UTC(y, 3, sunday(y, 3, -1), 7), Date.UTC(y, 9, sunday(y, 9, -1), 6)];
    dstCache.set(y, w);
  }
  return w;
}

/** New York's offset from UTC at instant `t` (−4 h in summer time, −5 h otherwise). */
export function nyOffsetMs(t: number): number {
  const y = Math.floor(t / 31_556_952_000) + 1970; // mean Gregorian year; DST never starts/ends near Jan 1
  const [s, e] = dstWindow(y);
  return t >= s && t < e ? -4 * H : -5 * H;
}

const shiftOf = (a: Anchor) => (a === "cme" ? 6 * H : a === "fx" ? 7 * H : 0);

/** Index of the trading day (days since 1970-01-01 of its date) that contains `t`. */
export function sessionDay(t: number, anchor: Anchor): number {
  if (anchor === "utc") return Math.floor(t / DAY);
  return Math.floor((t + nyOffsetMs(t) + shiftOf(anchor)) / DAY);
}

/** Calendar date {y, m (0-11), d} of the trading day that contains `t`. */
export function sessionDate(t: number, anchor: Anchor): { y: number; m: number; d: number } {
  const dt = new Date(sessionDay(t, anchor) * DAY);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth(), d: dt.getUTCDate() };
}

/**
 * Calendar date a daily-or-bigger candle is named after. It is read from the middle of the candle's first day, so it is
 * right for every market's own session start (CME 18:00, forex 17:00, stocks 00:00 New York, crypto 00:00 UTC).
 */
export function candleDate(t: number): { y: number; m: number; d: number } {
  return sessionDate(t + 12 * H, "ny");
}

/** Wall-clock start of a bucket (given in "New York wall time as UTC") → real instant. */
function wallToUtc(wall: number, anchor: Anchor): number {
  if (anchor === "utc") return wall;
  return wall - nyOffsetMs(wall + 5 * H);
}

/**
 * Start (epoch ms) of the `tfMin`-minute candle that contains `t`.
 * Intraday sizes are aligned inside the trading day; 1D, 1W and 1M follow the market's calendar.
 */
export function bucketStart(t: number, tfMin: number, anchor: Anchor = "utc"): number {
  if (anchor === "utc") {
    if (tfMin >= MONTH_MIN) {
      const d = new Date(t);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    }
    if (tfMin >= WEEK_MIN) {
      const s = Math.floor(t / DAY);
      return (s - ((s + 3) % 7)) * DAY; // 1970-01-01 is a Thursday → (s + 3) % 7 = days since Monday
    }
    const ms = tfMin * 60_000;
    return Math.floor(t / ms) * ms;
  }
  const off = nyOffsetMs(t);
  const shift = shiftOf(anchor);
  const ws = t + off + shift;
  if (tfMin < 1440) {
    const ms = tfMin * 60_000;
    return Math.floor(ws / ms) * ms - shift - off;
  }
  if (tfMin >= MONTH_MIN) {
    const d = new Date(ws);
    return wallToUtc(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - shift, anchor);
  }
  const s = Math.floor(ws / DAY);
  if (tfMin >= WEEK_MIN) return wallToUtc((s - ((s + 3) % 7)) * DAY - shift, anchor);
  const ms = Math.round(tfMin / 1440) * DAY;
  return wallToUtc(Math.floor((s * DAY) / ms) * ms - shift, anchor);
}

/** Which calendar a symbol's candles follow (anything unrecognised — CSV files, custom names — keeps UTC days). */
export function anchorOf(symbol: string): Anchor {
  if (symbol.endsWith("=F")) return "cme";
  if (symbol.startsWith("^") || /^[A-Z]{1,5}(\.[A-Z])?$/.test(symbol)) return "ny"; // indices, stocks and ETFs
  if (symbol.endsWith("=X")) return "fx"; // forex pairs
  return "utc"; // crypto, CSV files
}
