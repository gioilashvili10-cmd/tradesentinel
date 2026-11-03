/**
 * Real price action for share cards. Bars come from a CSV the user exports from their chart
 * (TradingView → Export chart data) or from an online source, and are stored per trade in IndexedDB.
 * Nothing here ever invents prices: if there is no data that covers the trade, no line is drawn.
 */
import type { Trade } from "./trades";

export interface Bar {
  t: number; // epoch ms (bar open)
  o: number;
  h: number;
  l: number;
  c: number;
}
export interface SeriesRecord {
  bars: Bar[];
  source: "csv" | "online" | "screenshot";
  /** bar length in ms */
  interval: number;
  savedAt: number;
}

/* ------------------------------ storage ------------------------------ */
const DB = "ts-price-series";
function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("s");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
export async function loadSeries(tradeId: string): Promise<SeriesRecord | null> {
  const db = await open();
  if (!db) return null;
  const rec = await new Promise<SeriesRecord | null>((res) => {
    const g = db.transaction("s").objectStore("s").get(tradeId);
    g.onsuccess = () => res((g.result as SeriesRecord) ?? null);
    g.onerror = () => res(null);
  });
  db.close();
  return rec;
}
export async function saveSeries(tradeId: string, rec: SeriesRecord): Promise<void> {
  const db = await open();
  if (!db) return;
  await new Promise<void>((res) => {
    const tx = db.transaction("s", "readwrite");
    tx.objectStore("s").put(rec, tradeId);
    tx.oncomplete = () => res();
    tx.onerror = () => res();
    tx.onabort = () => res();
  });
  db.close();
}
export async function clearSeries(tradeId: string): Promise<void> {
  const db = await open();
  if (!db) return;
  await new Promise<void>((res) => {
    const tx = db.transaction("s", "readwrite");
    tx.objectStore("s").delete(tradeId);
    tx.oncomplete = () => res();
    tx.onerror = () => res();
  });
  db.close();
}

/* ------------------------------ CSV ------------------------------ */
function parseTime(raw: string): number | null {
  const s = raw.trim().replace(/^"|"$/g, "");
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (n > 1e12) return n; // ms
    if (n > 1e9) return n * 1000; // s
    return null;
  }
  const d = Date.parse(s.includes(" ") && !s.includes("T") ? s.replace(" ", "T") : s);
  return Number.isNaN(d) ? null : d;
}

function finishBars(map: Map<number, Bar>): { bars: Bar[]; interval: number } {
  const bars = [...map.values()].sort((a, b) => a.t - b.t);
  if (bars.length < 2) throw new Error("Need at least 2 price bars.");
  const diffs: number[] = [];
  for (let i = 1; i < bars.length && diffs.length < 400; i++) {
    const d = bars[i].t - bars[i - 1].t;
    if (d > 0) diffs.push(d);
  }
  diffs.sort((a, b) => a - b);
  return { bars, interval: diffs[Math.floor(diffs.length / 2)] || 60_000 };
}

export function parseBarsCsv(text: string): { bars: Bar[]; interval: number } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 3) throw new Error("The file looks empty.");
  const delim = [",", ";", "\t"].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0];
  const head = lines[0].split(delim).map((h) => h.trim().replace(/^"|"$/g, "").toLowerCase());
  const find = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const it = find("time", "date", "datetime", "timestamp", "date/time", "t");
  const io = find("open", "o");
  const ih = find("high", "h");
  const il = find("low", "l");
  const ic = find("close", "c", "last", "price");
  if (it < 0 || ic < 0) throw new Error("Couldn't find the time and close columns. Use TradingView → Export chart data.");
  const map = new Map<number, Bar>();
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(delim);
    const t = parseTime(cells[it] ?? "");
    const c = parseFloat(cells[ic]);
    if (t === null || !Number.isFinite(c)) continue;
    const num = (idx: number) => {
      const v = idx >= 0 ? parseFloat(cells[idx]) : NaN;
      return Number.isFinite(v) ? v : c;
    };
    map.set(t, { t, o: num(io), h: num(ih), l: num(il), c });
  }
  return finishBars(map);
}

/* ------------------------------ trade geometry ------------------------------ */
/** Local date-time of a trade's entry / exit (times are stored as local HH:MM on the trade's date). */
export function tradeTimesMs(trade: Trade): { entry: number; exit: number } | null {
  const base = new Date(trade.datetime);
  if (Number.isNaN(base.getTime())) return null;
  const at = (hhmm?: string): number | null => {
    if (!hhmm) return null;
    const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
    if (!m) return null;
    const d = new Date(base);
    d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
    return d.getTime();
  };
  const entry = at(trade.entryTime);
  if (entry === null) return null;
  let exit = at(trade.exitTime);
  if (exit === null) exit = entry + 5 * 60_000;
  if (exit < entry) exit += 86_400_000; // crossed midnight
  return { entry, exit };
}

export interface Alignment {
  /** bars cover the entry/exit time (at the best offset) */
  covered: boolean;
  /** shift (ms) applied to bar times so they line up with the trade's clock */
  offsetMs: number;
  entryOk: boolean;
  exitOk: boolean;
}

function nearBars(bars: Bar[], t: number, interval: number): Bar[] {
  // binary search first bar >= t - interval, then take a few
  let lo = 0;
  let hi = bars.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].t < t - interval) lo = mid + 1;
    else hi = mid;
  }
  const out: Bar[] = [];
  for (let i = lo; i < bars.length && bars[i].t <= t + interval; i++) out.push(bars[i]);
  return out;
}
const within = (bars: Bar[], price: number, tol: number) => bars.some((b) => price >= b.l - tol && price <= b.h + tol);

/**
 * Check that the bars really contain the trade's fills. Tries whole/half-hour clock shifts
 * (exchange time vs. your local time) and keeps the one where entry AND exit prices sit inside the bars.
 */
export function alignSeries(
  bars: Bar[],
  interval: number,
  times: { entry: number; exit: number },
  entryPrice: number,
  exitPrice: number,
): Alignment {
  const tolE = Math.max(0.01, Math.abs(entryPrice) * 0.00005);
  const tolX = Math.max(0.01, Math.abs(exitPrice) * 0.00005);
  const offsets = [0];
  for (let h = 0.5; h <= 14; h += 0.5) offsets.push(h * 3_600_000, -h * 3_600_000);
  const closest = (bs: Bar[], price: number) => (bs.length ? Math.min(...bs.map((b) => Math.abs(b.c - price))) : Infinity);
  let best: Alignment | null = null;
  let bestScore = -1;
  let bestDist = Infinity;
  for (const off of offsets) {
    // bar time + off = trade clock → look for (trade time - off) among bar times
    const be = nearBars(bars, times.entry - off, interval);
    const bx = nearBars(bars, times.exit - off, interval);
    if (!be.length) continue;
    const entryOk = within(be, entryPrice, tolE);
    const exitOk = bx.length ? within(bx, exitPrice, tolX) : false;
    const score = (entryOk ? 1 : 0) + (exitOk ? 1 : 0);
    // Normal case: times were typed in local time and the bars are absolute → offset 0 fits.
    if (off === 0 && score === 2) return { covered: true, offsetMs: 0, entryOk, exitOk };
    const dist = closest(be, entryPrice) + closest(bx, exitPrice);
    if (score > bestScore || (score === bestScore && dist < bestDist)) {
      bestScore = score;
      bestDist = dist;
      best = { covered: true, offsetMs: off, entryOk, exitOk };
    }
  }
  return best ?? { covered: false, offsetMs: 0, entryOk: false, exitOk: false };
}

export interface ExecPoint {
  t: number;
  p: number;
  side: "B" | "S";
  qty: number;
}
export interface ChartData {
  pts: { t: number; p: number }[];
  entry: { t: number; p: number };
  exit: { t: number; p: number };
  min: number;
  max: number;
  /** every fill (multi-execution trades); entry/exit are then the first and last fill */
  execs?: ExecPoint[];
  /** $ per price point per contract, inferred so the fills add up to the trade's result */
  pv?: number;
}

/** Cut the window around the trade (context before, a little after) in the trade's own clock. */
export function buildChart(
  bars: Bar[],
  interval: number,
  times: { entry: number; exit: number },
  entryPrice: number,
  exitPrice: number,
  offsetMs: number,
  execs?: ExecPoint[],
  pv?: number,
): ChartData | null {
  const dur = Math.max(times.exit - times.entry, 4 * interval);
  const before = Math.max(dur * 2.2, 40 * interval);
  const after = Math.max(dur * 0.7, 10 * interval);
  const from = times.entry - before;
  const to = times.exit + after;
  const pts = bars
    .map((b) => ({ t: b.t + offsetMs, p: b.c }))
    .filter((x) => x.t >= from && x.t <= to);
  if (pts.length < 8) return null;
  let min = Math.min(entryPrice, exitPrice);
  let max = Math.max(entryPrice, exitPrice);
  for (const x of pts) {
    if (x.p < min) min = x.p;
    if (x.p > max) max = x.p;
  }
  for (const e of execs ?? []) {
    if (e.p < min) min = e.p;
    if (e.p > max) max = e.p;
  }
  return {
    pts,
    entry: { t: times.entry, p: entryPrice },
    exit: { t: times.exit, p: exitPrice },
    min,
    max,
    ...(execs && execs.length >= 2 ? { execs, pv } : {}),
  };
}

/** Map a trade ticker (e.g. MNQU6, NQ1!, EURUSD) to a Yahoo Finance symbol. */
export function yahooSymbol(ticker: string): string | null {
  const t = ticker.toUpperCase().replace(/[^A-Z0-9!]/g, "");
  const root = (/^([A-Z0-9]{1,4}?)[FGHJKMNQUVXZ]\d{1,2}$/.exec(t)?.[1] ?? t.replace(/\d*!$/, "")).replace(/\d+$/, "");
  const map: Record<string, string> = {
    // micro contracts have their own continuous (front-month, "1!") feed
    MNQ: "MNQ=F", NQ: "NQ=F", NAS100: "NQ=F", USTEC: "NQ=F", US100: "NQ=F",
    MES: "MES=F", ES: "ES=F", SPX500: "ES=F", US500: "ES=F",
    MYM: "MYM=F", YM: "YM=F", US30: "YM=F",
    M2K: "M2K=F", RTY: "RTY=F",
    MGC: "MGC=F", GC: "GC=F", XAUUSD: "GC=F",
    SI: "SI=F", MCL: "MCL=F", CL: "CL=F",
    BTC: "BTC-USD", BTCUSD: "BTC-USD", ETH: "ETH-USD", ETHUSD: "ETH-USD",
  };
  if (map[root]) return map[root];
  if (/^[A-Z]{6}$/.test(root)) return `${root}=X`;
  return null;
}


/* ------------------------------ multiple executions ------------------------------ */
export interface Exec {
  id: string;
  side: "B" | "S";
  price: number;
  /** local HH:MM on the trade's date */
  time: string;
  qty: number;
}

export async function loadExecs(tradeId: string): Promise<Exec[]> {
  const rec = await loadSeries(`x:${tradeId}`);
  return ((rec as unknown as { execs?: Exec[] } | null)?.execs ?? []) as Exec[];
}
export async function saveExecs(tradeId: string, execs: Exec[]): Promise<void> {
  if (!execs.length) return clearSeries(`x:${tradeId}`);
  await saveSeries(`x:${tradeId}`, { execs } as unknown as SeriesRecord);
}

/** Fills as absolute times (local clock, rolling past midnight when the times go backwards). */
export function execPoints(trade: Trade, execs: Exec[]): ExecPoint[] {
  const base = new Date(trade.datetime);
  if (Number.isNaN(base.getTime())) return [];
  const out: ExecPoint[] = [];
  let prev = -Infinity;
  for (const e of execs) {
    const m = /^(\d{1,2}):(\d{2})/.exec(e.time);
    if (!m || !(e.price > 0) || !(e.qty > 0)) continue;
    const d = new Date(base);
    d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
    let t = d.getTime();
    if (t < prev - 60_000) t += 86_400_000;
    prev = t;
    out.push({ t, p: e.price, side: e.side, qty: e.qty });
  }
  return out.sort((a, b) => a.t - b.t);
}

export function execSummary(pts: ExecPoint[], long: boolean) {
  const wavg = (xs: ExecPoint[]) => {
    const q = xs.reduce((a, x) => a + x.qty, 0);
    return q ? xs.reduce((a, x) => a + x.p * x.qty, 0) / q : undefined;
  };
  const buys = pts.filter((x) => x.side === "B");
  const sells = pts.filter((x) => x.side === "S");
  const openSide = long ? buys : sells;
  return {
    avgEntry: wavg(long ? buys : sells),
    avgExit: wavg(long ? sells : buys),
    contracts: openSide.reduce((a, x) => a + x.qty, 0),
    flat: Math.abs(buys.reduce((a, x) => a + x.qty, 0) - sells.reduce((a, x) => a + x.qty, 0)) < 1e-9,
  };
}

const POINT_VALUE: Record<string, number> = {
  MNQ: 2, NQ: 20, MES: 5, ES: 50, MYM: 0.5, YM: 5, M2K: 5, RTY: 50, MGC: 10, GC: 100, MCL: 100, CL: 1000,
};
/** $ per point per contract: inferred from the fills so they sum to the recorded result, else from the symbol. */
export function pointValue(trade: Trade, pts: ExecPoint[]): number {
  const cash = pts.reduce((a, x) => a + (x.side === "S" ? 1 : -1) * x.qty * x.p, 0);
  const flat = execSummary(pts, true).flat;
  if (flat && Math.abs(cash) > 1e-6 && Math.sign(cash) === Math.sign(trade.returned) && trade.returned !== 0) {
    return trade.returned / cash;
  }
  const root = (/^([A-Z0-9]{1,4}?)[FGHJKMNQUVXZ]\d{1,2}$/.exec(trade.ticker.toUpperCase())?.[1] ?? trade.ticker.toUpperCase()).replace(/\d+$/, "");
  return POINT_VALUE[root] ?? 1;
}

function priceAt(pts: { t: number; p: number }[], T: number): number {
  if (T <= pts[0].t) return pts[0].p;
  for (let i = 1; i < pts.length; i++) {
    if (T <= pts[i].t) {
      const k = (T - pts[i - 1].t) / Math.max(1, pts[i].t - pts[i - 1].t);
      return pts[i - 1].p + (pts[i].p - pts[i - 1].p) * k;
    }
  }
  return pts[pts.length - 1].p;
}

/** Open + closed P&L (in $) at time T — the running counter of a multi-execution trade. */
export function runningPnl(chart: ChartData, T: number): number | null {
  const ex = chart.execs;
  if (!ex || !ex.length || !chart.pv) return null;
  let cash = 0;
  let pos = 0;
  for (const e of ex) {
    if (e.t > T) break;
    const sg = e.side === "B" ? 1 : -1;
    pos += sg * e.qty;
    cash -= sg * e.qty * e.p;
  }
  if (pos === 0 && cash === 0) return 0;
  return chart.pv * (cash + pos * priceAt(chart.pts, T));
}
