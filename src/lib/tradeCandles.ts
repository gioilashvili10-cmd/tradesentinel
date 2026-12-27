/**
 * The real candles around one logged trade, for the chart on the Trade Log.
 *
 * Genuine data only, from the same two sources as the share card: the Databento history (through `/api/bars`, cached in the
 * browser) for older days, the backtester's live source for the last weeks. When there are no candles, or they do not contain
 * the prices the trader logged, the caller is told why and draws no chart: nothing is made up.
 */
import { csvToBars, databentoSymbol, MICRO_START, MICRO_TWIN } from "@/lib/backtest/databento";
import { libraryBars } from "@/lib/backtest/library";
import type { Bar } from "@/lib/backtest/core";
import { etToUtc } from "@/lib/news-impact";
import { fetchCsv, lineSymbol, toMinutes, type RecentBars } from "@/lib/tradeLine";
import type { Trade } from "@/lib/trades";

const MIN = 60_000;
const DAY = 86_400_000;

export type CandleFail = "no_time" | "no_symbol" | "no_data" | "mismatch";
export type CandleResult =
  /** `bars` are 1-minute candles far around the trade; `from`–`to` is the stretch that belongs to it */
  | { ok: true; bars: Bar[]; from: number; to: number; entryT: number; exitT: number | null }
  | { ok: false; reason: CandleFail };

const price = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : undefined;
};

/* the live source sends weeks of 1-minute candles at once: every trade of a symbol shares one download */
const recentMemo = new Map<string, { at: number; run: Promise<Bar[] | null> }>();
function recentOnce(recent: RecentBars, symbol: string, range: "5d" | "2w" | "4w"): Promise<Bar[] | null> {
  const key = `${symbol}|${range}`;
  const hit = recentMemo.get(key);
  if (hit && Date.now() - hit.at < 5 * MIN) return hit.run;
  const run = recent(symbol, range).catch(() => null);
  recentMemo.set(key, { at: Date.now(), run });
  void run.then((bars) => {
    if (!bars) recentMemo.delete(key);
  });
  return run;
}

/** The admin's own uploaded 1-minute files (ES, NQ, GC): free, and they reach back years. Nothing for anyone else. */
async function ownBars(symbol: string, from: number, to: number): Promise<Bar[]> {
  try {
    return (await libraryBars(symbol, from, to)) ?? [];
  } catch {
    return []; // the files are unreadable here: the other sources still get their turn
  }
}

async function load(trade: Trade, token: string | undefined, recent: RecentBars | undefined): Promise<CandleResult> {
  const symbol0 = lineSymbol(trade.ticker);
  if (!symbol0) return { ok: false, reason: "no_symbol" };
  const day = /^\d{4}-\d{2}-\d{2}/.exec(trade.datetime ?? "")?.[0];
  const a = toMinutes(trade.entryTime);
  if (!day || a === null) return { ok: false, reason: "no_time" };
  const b = toMinutes(trade.exitTime);
  const entryT = etToUtc(day, Math.floor(a / 60), a % 60);
  if (!Number.isFinite(entryT)) return { ok: false, reason: "no_time" };
  let held = b === null ? 0 : b - a;
  if (held < 0) held += 24 * 60; // crossed midnight
  const exitT = b === null ? null : entryT + held * MIN;

  const before = Math.min(240, Math.max(60, Math.round(held * 0.75)));
  const after = Math.min(180, Math.max(45, Math.round(held * 0.5)));
  const from = entryT - before * MIN;
  const to = (exitT ?? entryT) + after * MIN;
  // the chart can be dragged and zoomed out: keep a few days on both sides
  const inWindow = (all: Bar[]) => all.filter((x) => x.t > entryT - 3 * DAY && x.t < (exitT ?? entryT) + 2 * DAY);
  const enough = (all: Bar[]) => all.filter((x) => x.t + MIN > from && x.t < to).length >= 10;

  const dayMs = Date.parse(`${day}T00:00:00Z`);
  const old = dayMs <= Date.now() - 3 * DAY;
  const symbol = day < MICRO_START && MICRO_TWIN[symbol0] ? MICRO_TWIN[symbol0] : symbol0;
  let bars: Bar[] = [];
  if (old) bars = inWindow(await ownBars(symbol, entryT - 3 * DAY, (exitT ?? entryT) + 2 * DAY));
  if (!enough(bars) && old && databentoSymbol(symbol)) {
    const csv = await fetchCsv(symbol, day, 3, token);
    if (csv) bars = inWindow(csvToBars(csv, 1));
  }
  if (!enough(bars) && recent) {
    const age = Date.now() - entryT;
    const range = age < 4.5 * DAY ? "5d" : age < 13 * DAY ? "2w" : age < 27 * DAY ? "4w" : null;
    if (range) {
      const got = await recentOnce(recent, symbol0, range);
      if (got) bars = inWindow(got);
    }
  }
  if (!enough(bars)) return { ok: false, reason: "no_data" };

  // the logged prices must sit on these candles (0.1% room for the contract month), otherwise it is not this trade's market
  const fits = (p: number | undefined, at: number) => {
    if (p === undefined) return true;
    const near = bars.filter((x) => Math.abs(x.t - at) <= 5 * MIN); // times are typed by hand
    if (!near.length) return false;
    return p >= Math.min(...near.map((x) => x.l)) - p * 0.001 && p <= Math.max(...near.map((x) => x.h)) + p * 0.001;
  };
  if (!fits(price(trade.entryPrice), entryT) || (exitT !== null && !fits(price(trade.exitPrice), exitT))) return { ok: false, reason: "mismatch" };

  return { ok: true, bars, from, to, entryT, exitT };
}

/* one request per trade per visit, and only a couple at a time (the list asks for every row it shows) */
const memo = new Map<string, Promise<CandleResult>>();
let running = 0;
const waiting: Array<() => void> = [];
async function slot<T>(job: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

export const candleKey = (t: Trade) => `${t.id}|${t.ticker}|${t.datetime}|${t.entryTime}|${t.exitTime}|${t.entryPrice}|${t.exitPrice}`;

export function loadTradeCandles(trade: Trade, token: () => Promise<string | undefined>, recent?: RecentBars): Promise<CandleResult> {
  const key = candleKey(trade);
  const hit = memo.get(key);
  if (hit) return hit;
  const run = slot(async () => load(trade, await token(), recent)).catch((): CandleResult => ({ ok: false, reason: "no_data" }));
  memo.set(key, run);
  // a failed load may work later (a weak connection): do not keep it
  void run.then((r) => {
    if (!r.ok && r.reason === "no_data") window.setTimeout(() => memo.delete(key), 60_000);
  });
  return run;
}

/** The index futures a symbol is easily confused with. NQ and MNQ (and so on) trade at the same prices: one entry each. */
const LOOKALIKES: Record<string, string> = { MES: "ES", MNQ: "NQ", MYM: "YM", M2K: "RTY" };

/**
 * The logged prices are not on this symbol's candles: are they on another index future's at those very times? Then the
 * symbol was probably mistyped, and the trader is told which one it looks like. Nothing is changed here.
 */
export async function suggestSymbol(trade: Trade, token: () => Promise<string | undefined>, recent?: RecentBars): Promise<string | null> {
  if (price(trade.entryPrice) === undefined) return null;
  const own = lineSymbol(trade.ticker)?.replace("=F", "");
  for (const [micro, full] of Object.entries(LOOKALIKES)) {
    if (own === micro || own === full) continue;
    const found = await loadTradeCandles({ ...trade, ticker: micro }, token, recent);
    if (found.ok) return micro;
  }
  return null;
}

/** Candles of another market over the same stretch as `like`, for indicators that compare markets. */
export async function loadCompanionBars(symbol: string, like: Bar[], day: string, token: () => Promise<string | undefined>, recent?: RecentBars): Promise<Bar[]> {
  if (!like.length) return [];
  const inSpan = (all: Bar[]) => all.filter((x) => x.t >= like[0].t && x.t <= like[like.length - 1].t);
  const mine = inSpan(await ownBars(symbol, like[0].t, like[like.length - 1].t + MIN));
  if (mine.length) return mine;
  if (Date.parse(`${day}T00:00:00Z`) <= Date.now() - 3 * DAY && databentoSymbol(symbol)) {
    const csv = await fetchCsv(symbol, day, 3, await token());
    if (csv) {
      const bars = inSpan(csvToBars(csv, 1));
      if (bars.length) return bars;
    }
  }
  const age = Date.now() - like[0].t;
  if (!recent || age >= 27 * DAY) return [];
  return inSpan((await recentOnce(recent, symbol, age < 4.5 * DAY ? "5d" : age < 13 * DAY ? "2w" : "4w")) ?? []);
}
