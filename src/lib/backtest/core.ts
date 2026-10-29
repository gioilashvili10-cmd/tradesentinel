/** Shared types + data helpers for the Backtest (replay) feature. Pure — no React, no network. */

export interface Bar {
  /** Open time, epoch ms (UTC). */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v?: number;
}

export interface Instrument {
  symbol: string;
  name: string;
  /** Dollars per 1.0 price move, per contract/lot. */
  pointValue: number;
  decimals: number;
}

export type InstCategory = "Futures" | "Forex" | "Crypto" | "Indices" | "Stocks" | "Funds";
export const INST_CATEGORIES: InstCategory[] = ["Futures", "Forex", "Crypto", "Indices", "Stocks", "Funds"];
const FUNDS = new Set(["SPY", "QQQ", "IWM", "DIA", "GLD", "SLV", "TLT", "XLK", "XLF", "XLE", "ARKK", "SMH", "USO"]);
export function instrumentCategory(symbol: string): InstCategory {
  if (symbol.endsWith("=F")) return "Futures";
  if (symbol.endsWith("=X")) return "Forex";
  if (/-USD$|-USDT$/.test(symbol)) return "Crypto";
  if (symbol.startsWith("^") || symbol.startsWith("DX-Y")) return "Indices";
  if (FUNDS.has(symbol)) return "Funds";
  return "Stocks";
}

export const INSTRUMENTS: Instrument[] = [
  { symbol: "MNQ=F", name: "Micro Nasdaq (MNQ)", pointValue: 2, decimals: 2 },
  { symbol: "NQ=F", name: "Nasdaq (NQ)", pointValue: 20, decimals: 2 },
  { symbol: "MES=F", name: "Micro S&P (MES)", pointValue: 5, decimals: 2 },
  { symbol: "ES=F", name: "S&P 500 (ES)", pointValue: 50, decimals: 2 },
  { symbol: "MYM=F", name: "Micro Dow (MYM)", pointValue: 0.5, decimals: 0 },
  { symbol: "YM=F", name: "Dow (YM)", pointValue: 5, decimals: 0 },
  { symbol: "M2K=F", name: "Micro Russell (M2K)", pointValue: 5, decimals: 1 },
  { symbol: "GC=F", name: "Gold (GC)", pointValue: 100, decimals: 1 },
  { symbol: "MGC=F", name: "Micro Gold (MGC)", pointValue: 10, decimals: 1 },
  { symbol: "CL=F", name: "Crude Oil (CL)", pointValue: 1000, decimals: 2 },
  { symbol: "EURUSD=X", name: "EUR/USD", pointValue: 100000, decimals: 5 },
  { symbol: "GBPUSD=X", name: "GBP/USD", pointValue: 100000, decimals: 5 },
  { symbol: "USDJPY=X", name: "USD/JPY", pointValue: 1000, decimals: 3 },
  { symbol: "BTC-USD", name: "Bitcoin", pointValue: 1, decimals: 2 },
  { symbol: "ETH-USD", name: "Ethereum", pointValue: 1, decimals: 2 },
  { symbol: "SPY", name: "SPY (S&P 500 ETF)", pointValue: 1, decimals: 2 },
  { symbol: "QQQ", name: "QQQ (Nasdaq ETF)", pointValue: 1, decimals: 2 },
  { symbol: "DX-Y.NYB", name: "US Dollar Index (DXY)", pointValue: 1, decimals: 3 },
  { symbol: "AUDUSD=X", name: "AUD/USD", pointValue: 100000, decimals: 5 },
  { symbol: "USDCAD=X", name: "USD/CAD", pointValue: 100000, decimals: 5 },
  { symbol: "USDCHF=X", name: "USD/CHF", pointValue: 100000, decimals: 5 },
  { symbol: "NZDUSD=X", name: "NZD/USD", pointValue: 100000, decimals: 5 },
  { symbol: "EURJPY=X", name: "EUR/JPY", pointValue: 1000, decimals: 3 },
  { symbol: "GBPJPY=X", name: "GBP/JPY", pointValue: 1000, decimals: 3 },
  { symbol: "SI=F", name: "Silver (SI)", pointValue: 5000, decimals: 3 },
  { symbol: "NG=F", name: "Natural Gas (NG)", pointValue: 10000, decimals: 3 },
  { symbol: "ZB=F", name: "30Y T-Bond (ZB)", pointValue: 1000, decimals: 2 },
  { symbol: "ZN=F", name: "10Y T-Note (ZN)", pointValue: 1000, decimals: 3 },
  { symbol: "SOL-USD", name: "Solana", pointValue: 1, decimals: 2 },
  { symbol: "XRP-USD", name: "XRP", pointValue: 1, decimals: 4 },
  { symbol: "^GSPC", name: "S&P 500 Index (SPX)", pointValue: 1, decimals: 2 },
  { symbol: "^NDX", name: "Nasdaq 100 Index (NDX)", pointValue: 1, decimals: 2 },
  { symbol: "^DJI", name: "Dow Jones Index (DJI)", pointValue: 1, decimals: 2 },
  { symbol: "^RUT", name: "Russell 2000 Index (RUT)", pointValue: 1, decimals: 2 },
  { symbol: "^VIX", name: "Volatility Index (VIX)", pointValue: 1, decimals: 2 },
  { symbol: "IWM", name: "IWM (Russell 2000 ETF)", pointValue: 1, decimals: 2 },
  { symbol: "DIA", name: "DIA (Dow ETF)", pointValue: 1, decimals: 2 },
  { symbol: "GLD", name: "GLD (Gold ETF)", pointValue: 1, decimals: 2 },
  { symbol: "TLT", name: "TLT (20Y Treasury ETF)", pointValue: 1, decimals: 2 },
  { symbol: "AAPL", name: "Apple Inc.", pointValue: 1, decimals: 2 },
  { symbol: "MSFT", name: "Microsoft Corporation", pointValue: 1, decimals: 2 },
  { symbol: "NVDA", name: "NVIDIA Corporation", pointValue: 1, decimals: 2 },
  { symbol: "TSLA", name: "Tesla, Inc.", pointValue: 1, decimals: 2 },
  { symbol: "AMZN", name: "Amazon.com, Inc.", pointValue: 1, decimals: 2 },
  { symbol: "META", name: "Meta Platforms, Inc.", pointValue: 1, decimals: 2 },
  { symbol: "GOOGL", name: "Alphabet Inc. (Class A)", pointValue: 1, decimals: 2 },
  { symbol: "AMD", name: "Advanced Micro Devices", pointValue: 1, decimals: 2 },
  { symbol: "NFLX", name: "Netflix, Inc.", pointValue: 1, decimals: 2 },
  { symbol: "JPM", name: "JPMorgan Chase & Co.", pointValue: 1, decimals: 2 },
  { symbol: "COIN", name: "Coinbase Global", pointValue: 1, decimals: 2 },
];

export const TIMEFRAMES = [
  { id: "1m", min: 1 },
  { id: "5m", min: 5 },
  { id: "15m", min: 15 },
  { id: "30m", min: 30 },
  { id: "1h", min: 60 },
  { id: "4h", min: 240 },
  { id: "1D", min: 1440 },
] as const;
export type TfId = (typeof TIMEFRAMES)[number]["id"];

/** Detected spacing of a bar series in minutes (median gap, ignoring session breaks). */
export function baseIntervalMin(bars: Bar[]): number {
  if (bars.length < 3) return 1;
  const gaps: number[] = [];
  for (let i = 1; i < Math.min(bars.length, 400); i++) gaps.push(bars[i].t - bars[i - 1].t);
  gaps.sort((a, b) => a - b);
  return Math.max(1, Math.round(gaps[Math.floor(gaps.length / 2)] / 60_000));
}

/** Bucket start for a timeframe, aligned to epoch (daily buckets align to UTC midnight). */
export function bucketStart(t: number, tfMin: number): number {
  const ms = tfMin * 60_000;
  return Math.floor(t / ms) * ms;
}

/** Aggregate `bars` into `tfMin` candles. Input must be sorted ascending. */
export function resample(bars: Bar[], tfMin: number): Bar[] {
  const out: Bar[] = [];
  let cur: Bar | null = null;
  for (const b of bars) {
    const k = bucketStart(b.t, tfMin);
    if (!cur || cur.t !== k) {
      if (cur) out.push(cur);
      cur = { t: k, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v };
    } else {
      if (b.h > cur.h) cur.h = b.h;
      if (b.l < cur.l) cur.l = b.l;
      cur.c = b.c;
      if (b.v != null) cur.v = (cur.v ?? 0) + b.v;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Candles visible at replay time `nowT`: every bar up to then, aggregated to `tfMin`.
 * `full` is `resample(bars, tfMin)` computed once (null when tfMin is the base interval);
 * only the candle that is still forming is rebuilt, so stepping stays cheap on long histories.
 */
export function candlesAt(bars: Bar[], full: Bar[] | null, nowT: number, tfMin: number): Bar[] {
  let lo = 0, hi = bars.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].t <= nowT) lo = mid + 1;
    else hi = mid;
  }
  if (!full || lo === 0) return bars.slice(0, lo);
  const key = bucketStart(bars[lo - 1].t, tfMin);
  let k = lo - 1;
  while (k > 0 && bucketStart(bars[k - 1].t, tfMin) === key) k -= 1;
  let a = 0, b = full.length;
  while (a < b) {
    const mid = (a + b) >> 1;
    if (full[mid].t < key) a = mid + 1;
    else b = mid;
  }
  return [...full.slice(0, a), ...resample(bars.slice(k, lo), tfMin)];
}

/* ------------------------------------------------------------------ CSV */

function parseTime(raw: string): number | null {
  const s = raw.trim().replace(/^"|"$/g, "");
  if (!s) return null;
  if (/^\d{9,13}(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n < 1e11 ? Math.round(n * 1000) : Math.round(n); // seconds vs milliseconds
  }
  // "2024-05-02 14:30:00", "2024.05.02 14:30", "02/05/2024 14:30" (treated as Y-M-D unless clearly D/M/Y)
  let x = s.replace(/\./g, "-");
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(.*)$/.exec(x);
  if (dmy) x = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}${dmy[4]}`;
  x = x.replace(/\//g, "-").replace(" ", "T");
  if (!/[zZ]|[+-]\d\d:?\d\d$/.test(x)) x += "Z"; // no zone in file → treat as UTC so the chart is stable
  const t = Date.parse(x);
  return Number.isFinite(t) ? t : null;
}

export interface CsvResult {
  bars: Bar[];
  skipped: number;
  error?: string;
}

/** Parses OHLC CSV exports (TradingView, Dukascopy, MT4/5, brokers). Header names are matched loosely. */
export function parseCsv(text: string): CsvResult {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim().length);
  if (lines.length < 3) return { bars: [], skipped: 0, error: "The file has too few rows." };
  const delim = [",", ";", "\t"].map((d) => ({ d, n: lines[0].split(d).length })).sort((a, b) => b.n - a.n)[0].d;
  const split = (l: string) => l.split(delim).map((c) => c.trim().replace(/^"|"$/g, ""));
  const head = split(lines[0]).map((h) => h.toLowerCase());
  const hasHeader = head.some((h) => /[a-z]/.test(h)) && !/^\d/.test(head[0]);
  const find = (...names: string[]) => head.findIndex((h) => names.some((n) => h === n || h.startsWith(n)));
  let iT = -1, iO = -1, iH = -1, iL = -1, iC = -1, iV = -1, iDate = -1, iClock = -1;
  if (hasHeader) {
    iT = find("time", "datetime", "timestamp", "gmt time", "local time", "date");
    iO = find("open");
    iH = find("high");
    iL = find("low");
    iC = find("close", "last");
    iV = find("volume", "vol", "tick");
    if (iT === -1) iT = find("date");
    // MT4 style: separate <DATE> and <TIME>
    const d = find("<date>", "date"), tm = find("<time>", "time");
    if (d !== -1 && tm !== -1 && d !== tm && head[tm] !== undefined && /^<?time>?$/.test(head[tm]) && /^<?date>?$/.test(head[d])) {
      iDate = d;
      iClock = tm;
    }
    if (iO === -1) iO = find("<open>");
    if (iH === -1) iH = find("<high>");
    if (iL === -1) iL = find("<low>");
    if (iC === -1) iC = find("<close>");
  } else {
    [iT, iO, iH, iL, iC, iV] = [0, 1, 2, 3, 4, 5];
  }
  if ((iT === -1 && iDate === -1) || iO === -1 || iH === -1 || iL === -1 || iC === -1) {
    return { bars: [], skipped: 0, error: "Couldn't find time / open / high / low / close columns." };
  }
  const bars: Bar[] = [];
  let skipped = 0;
  for (let i = hasHeader ? 1 : 0; i < lines.length; i++) {
    const c = split(lines[i]);
    const tRaw = iDate !== -1 ? `${c[iDate]} ${c[iClock]}` : c[iT];
    const t = parseTime(tRaw ?? "");
    const o = parseFloat(c[iO]), h = parseFloat(c[iH]), l = parseFloat(c[iL]), cl = parseFloat(c[iC]);
    if (t == null || ![o, h, l, cl].every(Number.isFinite)) {
      skipped += 1;
      continue;
    }
    const v = iV !== -1 ? parseFloat(c[iV]) : NaN;
    bars.push({ t, o, h: Math.max(h, o, cl), l: Math.min(l, o, cl), c: cl, v: Number.isFinite(v) ? v : undefined });
  }
  bars.sort((a, b) => a.t - b.t);
  // drop exact duplicate timestamps
  const uniq = bars.filter((b, i) => i === 0 || b.t !== bars[i - 1].t);
  if (uniq.length < 50) return { bars: uniq, skipped, error: "Need at least 50 valid candles." };
  return { bars: uniq, skipped };
}
