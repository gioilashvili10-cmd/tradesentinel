/** Pure helpers for "how did the market react the last times this was released" (no network, no secrets). */
import type { Bar } from "@/lib/backtest/core";

export interface ImpactFamily {
  id: string;
  label: string;
  /** FRED release id (gives the past release dates). */
  release: number;
  /** Release time, New York clock. */
  h: number;
  m: number;
}

const F = (id: string, label: string, release: number, h = 8, m = 30): ImpactFamily => ({ id, label, release, h, m });
const CPI = F("cpi", "CPI", 10);
const JOBS = F("jobs", "Jobs report", 50);
const GDP = F("gdp", "GDP", 53);
const PCE = F("pce", "PCE", 54);
const RETAIL = F("retail", "Retail sales", 9);
const PPI = F("ppi", "PPI", 46);
const JOLTS = F("jolts", "JOLTS", 192, 10, 0);
const CLAIMS = F("claims", "Jobless claims", 180);

/** The data release behind a calendar event, or null when there is no history source for it (FOMC, ISM, speeches…). */
export function familyFor(title: string): ImpactFamily | null {
  const t = title.toLowerCase();
  if (/\bcpi\b/.test(t)) return CPI;
  if (/non-?farm|unemployment rate|average hourly earnings/.test(t)) return JOBS;
  if (/\bgdp\b/.test(t)) return GDP;
  if (/\bpce\b/.test(t)) return PCE;
  if (/retail sales/.test(t)) return RETAIL;
  if (/\bppi\b/.test(t)) return PPI;
  if (/jolts/.test(t)) return JOLTS;
  if (/unemployment claims|jobless claims/.test(t)) return CLAIMS;
  return null;
}

/** yyyy-mm-dd + a New York wall-clock time -> epoch ms (daylight saving handled). */
export function etToUtc(day: string, h: number, m: number): number {
  const [y, mo, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, m);
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const o: Record<string, number> = {};
  for (const p of fmt.formatToParts(new Date(guess))) if (p.type !== "literal") o[p.type] = Number(p.value);
  const wall = Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute);
  return guess - (wall - guess);
}

export const HORIZONS = [1, 5, 15, 60] as const;
export interface ImpactRow {
  /** Release day, yyyy-mm-dd. */
  d: string;
  /** Release instant, epoch ms. */
  t: number;
  /** % move from the last price before the release to +1 / +5 / +15 / +60 minutes (null when that candle is missing). */
  p: (number | null)[];
  /** High-to-low range of the first 15 minutes, in % of the price before the release. */
  r: number;
}

/** 1-minute candles around the release -> how far price moved. */
export function movesFor(bars: Bar[], t: number): { p: (number | null)[]; r: number } | null {
  let ref: number | null = null;
  for (let i = bars.length - 1; i >= 0; i--) {
    if (bars[i].t <= t - 60_000) { if (bars[i].t >= t - 10 * 60_000) ref = bars[i].c; break; }
  }
  if (!ref) return null;
  const p = HORIZONS.map((k) => {
    const end = t + (k - 1) * 60_000;
    let c: number | null = null;
    for (let i = bars.length - 1; i >= 0; i--) {
      if (bars[i].t <= end) { if (bars[i].t >= t) c = bars[i].c; break; }
    }
    return c == null ? null : Math.round((c / ref! - 1) * 100_000) / 1000;
  });
  if (p[0] == null) return null; // nothing traded right after the release: not usable
  let hi = -Infinity, lo = Infinity;
  for (const b of bars) if (b.t >= t && b.t < t + 15 * 60_000) { if (b.h > hi) hi = b.h; if (b.l < lo) lo = b.l; }
  const r = Number.isFinite(hi) ? Math.round(((hi - lo) / ref) * 100_000) / 1000 : 0;
  return { p, r };
}
