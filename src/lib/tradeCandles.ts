/**
 * The real candles around one logged trade, for the chart on the Trade Log.
 *
 * Genuine data only. The sources are tried from the finest to the coarsest: the admin's own 1-minute files, the paid
 * history (when there is a subscription), then the free live source with 1-minute candles (about a month back), 5-minute
 * (two months), 1-hour (two years) and daily ones. If candles exist but the logged prices or time are not on them, they
 * are still returned, marked `off`, so the chart is drawn and the trader is told what to check. Nothing is made up.
 */
import { csvToBars, databentoSymbol, MICRO_START, MICRO_TWIN } from "@/lib/backtest/databento";
import { libraryBars } from "@/lib/backtest/library";
import { baseIntervalMin, type Bar } from "@/lib/backtest/core";
import { etToUtc } from "@/lib/news-impact";
import { fetchCsv, lineSymbol, toMinutes } from "@/lib/tradeLine";
import { NY, convertClock, convertTimes, differsFromNY } from "@/lib/journalTime";
import { tradePartials, withPartials, type Trade } from "@/lib/trades";

const MIN = 60_000;
const DAY = 86_400_000;

export type CandleFail = "no_time" | "no_symbol" | "no_data";
export type CandleResult =
  /** `bars` are `base`-minute candles far around the trade; `from`–`to` is the stretch that belongs to it */
  | { ok: true; bars: Bar[]; base: number; from: number; to: number; entryT: number; exitT: number | null; off?: "price" | "time" }
  | { ok: false; reason: CandleFail };

export type Interval = "1m" | "5m" | "1h" | "1d";
/** Candles of one size between two moments, from the free live source. */
export type WindowBars = (symbol: string, interval: Interval, from: number, to: number) => Promise<Bar[] | null>;

/** What each candle size covers: how far back it is kept, and how much is loaded around a trade. */
const SIZES: Record<Interval, { min: number; keptDays: number; back: number; ahead: number }> = {
  "1m": { min: 1, keptDays: 29, back: 3 * DAY, ahead: 2 * DAY },
  "5m": { min: 5, keptDays: 59, back: 5 * DAY, ahead: 3 * DAY },
  "1h": { min: 60, keptDays: 729, back: 20 * DAY, ahead: 10 * DAY },
  "1d": { min: 1440, keptDays: 20_000, back: 200 * DAY, ahead: 60 * DAY },
};

/** Names brokers use for a market that the candle sources know under another one. */
const ALIASES: Record<string, string> = {
  NAS100: "NQ=F", US100: "NQ=F", USTEC: "NQ=F", SPX500: "ES=F", US500: "ES=F", US30: "YM=F", DJ30: "YM=F", US2000: "RTY=F",
  XAUUSD: "GC=F", GOLD: "GC=F", XAGUSD: "SI=F", SILVER: "SI=F", USOIL: "CL=F", WTI: "CL=F", GER40: "^GDAXI",
};
const CURRENCY = "USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD|SEK|NOK|SGD|HKD|ZAR|MXN|TRY|CNH|PLN";
const FOREX = new RegExp(`^(${CURRENCY})(${CURRENCY})$`);
const CRYPTO = /^(BTC|ETH|SOL|XRP|BNB|DOGE|ADA|LTC|AVAX|LINK|DOT)(USD|USDT|USDC|PERP)?$/;

/** The candle-source symbol of whatever was typed: futures, forex, crypto, a CFD name or a stock. */
export function chartSymbol(ticker: string): string | null {
  const futures = lineSymbol(ticker);
  if (futures) return futures;
  const t = ticker.toUpperCase().replace(/[^A-Z0-9.]/g, "");
  if (ALIASES[t]) return ALIASES[t];
  if (FOREX.test(t)) return `${t}=X`;
  const coin = CRYPTO.exec(t);
  if (coin) return `${coin[1]}-USD`;
  if (/^(6E|6B|6J|6A|6C|6S|HG|PL|ZC|ZS|ZW|HO|RB|MCL)$/.test(t)) return `${t}=F`;
  return /^[A-Z]{1,5}(\.[A-Z]{1,2})?$/.test(t) ? t.replace(".", "-") : null; // BRK.B is BRK-B at the source
}

const price = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : undefined;
};

const windowMemo = new Map<string, { at: number; run: Promise<Bar[] | null> }>();
function windowOnce(get: WindowBars, symbol: string, interval: Interval, from: number, to: number): Promise<Bar[] | null> {
  const key = `${symbol}|${interval}|${from}|${to}`;
  const hit = windowMemo.get(key);
  if (hit && Date.now() - hit.at < 5 * MIN) return hit.run;
  const run = get(symbol, interval, from, to).catch(() => null);
  windowMemo.set(key, { at: Date.now(), run });
  void run.then((bars) => {
    if (!bars?.length) windowMemo.delete(key);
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

async function load(trade: Trade, token: string | undefined, get: WindowBars | undefined): Promise<CandleResult> {
  const symbol = chartSymbol(trade.ticker);
  if (!symbol) return { ok: false, reason: "no_symbol" };
  const day = /^\d{4}-\d{2}-\d{2}/.exec(trade.datetime ?? "")?.[0];
  const a = toMinutes(trade.entryTime);
  if (!day || a === null) return { ok: false, reason: "no_time" };
  const b = toMinutes(trade.exitTime);
  const entryT = etToUtc(day, Math.floor(a / 60), a % 60);
  if (!Number.isFinite(entryT)) return { ok: false, reason: "no_time" };
  let held = b === null ? 0 : b - a;
  if (held < 0) held += 24 * 60; // crossed midnight
  const exitT = b === null ? null : entryT + held * MIN;
  // partial exits: a price, and the moment it was taken when that was logged
  const partials = tradePartials(trade).map((p) => {
    const m = toMinutes(p.time);
    return { price: p.price, at: m === null ? null : entryT + ((m - a + 1440) % 1440) * MIN };
  });
  const end = Math.max(exitT ?? entryT, ...partials.map((p) => p.at ?? entryT));
  // a "Partials" trade with no partials listed often carries the partial's price as its exit price
  const loose = trade.status === "Partials" && !partials.length;
  const entryPrice = price(trade.entryPrice);
  const exitPrice = price(trade.exitPrice);

  type Found = Extract<CandleResult, { ok: true }>;
  let spare: Found | null = null; // real candles that don't agree with what was logged: better than no chart

  /** A result when these candles are the trade's own; otherwise they may be kept as the spare. */
  const consider = (all: Bar[], size: Interval): Found | null => {
    const { min, back, ahead } = SIZES[size];
    const bars = all.filter((x) => x.t >= entryT - back && x.t <= end + ahead);
    if (bars.length < 10) return null;
    const near = (at: number) => bars.filter((x) => x.t <= at + 5 * MIN && x.t + min * MIN > at - 5 * MIN); // times are typed by hand
    // 0.1% room for the contract month
    const fits = (p: number | undefined, at: number) => {
      if (p === undefined) return true;
      const c = near(at);
      return p >= Math.min(...c.map((x) => x.l)) - p * 0.001 && p <= Math.max(...c.map((x) => x.h)) + p * 0.001;
    };
    // was the price traded at any point while the trade was on?
    const touched = (p: number) => {
      const c = bars.filter((x) => x.t <= end + 5 * MIN && x.t + min * MIN > entryT - 5 * MIN);
      return c.some((x) => p >= x.l - p * 0.001 && p <= x.h + p * 0.001);
    };
    const partialsFit = () => partials.every((p) => (p.at === null ? touched(p.price) : near(p.at).length > 0 && fits(p.price, p.at)));
    const exitFits = () => exitT === null || fits(exitPrice, exitT) || (loose && exitPrice !== undefined && touched(exitPrice));
    const before = Math.max(40 * min, Math.min(240, Math.max(60, Math.round(held * 0.75)))) * MIN;
    const after = Math.max(20 * min, Math.min(180, Math.max(45, Math.round(held * 0.5)))) * MIN;
    const found: Found = { ok: true, bars, base: min, from: entryT - before, to: end + after, entryT, exitT };
    if (!near(entryT).length || (exitT !== null && !near(exitT).length)) {
      // a closed market has candles on both sides of the moment; candles that only stop short of it are just missing
      if (bars[0].t < entryT && bars[bars.length - 1].t > end) {
        const closest = bars.reduce((best, x) => (Math.abs(x.t - entryT) < Math.abs(best.t - entryT) ? x : best), bars[0]);
        spare ??= { ...found, from: closest.t - before, to: closest.t + after, off: "time" };
      }
      return null;
    }
    if (fits(entryPrice, entryT) && exitFits() && partialsFit()) return found;
    if (!spare || spare.off === "time") spare = { ...found, off: "price" };
    return null;
  };

  const age = Date.now() - entryT;
  const oneMinute = SIZES["1m"];
  let found = consider(await ownBars(symbol, entryT - oneMinute.back, end + oneMinute.ahead), "1m");
  if (found) return found;
  const paid = day < MICRO_START && MICRO_TWIN[symbol] ? MICRO_TWIN[symbol] : symbol;
  if (age > 3 * DAY && databentoSymbol(paid)) {
    const csv = await fetchCsv(paid, day, 3, token);
    if (csv) found = consider(csvToBars(csv, 1), "1m");
    if (found) return found;
  }
  for (const size of ["1m", "5m", "1h", "1d"] as const) {
    const s = SIZES[size];
    // candles of this time exist in finer detail: a coarser chart would only hide what is wrong with the entry
    const kept = spare as Found | null;
    if (kept?.off === "price" && kept.base < s.min) break;
    if (!get || age > s.keptDays * DAY) continue;
    const got = await windowOnce(get, symbol, size, entryT - s.back, end + s.ahead);
    if (got) found = consider(got, size);
    if (found) return found;
  }
  return spare ?? { ok: false, reason: "no_data" };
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

export const candleKey = (t: Trade) => `${t.id}|${t.ticker}|${t.datetime}|${t.entryTime}|${t.exitTime}|${t.entryPrice}|${t.exitPrice}|${t.status}|${JSON.stringify(tradePartials(t))}`;

export function loadTradeCandles(trade: Trade, token: () => Promise<string | undefined>, get?: WindowBars): Promise<CandleResult> {
  const key = candleKey(trade);
  const hit = memo.get(key);
  if (hit) return hit;
  const run = slot(async () => load(trade, await token(), get)).catch((): CandleResult => ({ ok: false, reason: "no_data" }));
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
export async function suggestSymbol(trade: Trade, token: () => Promise<string | undefined>, get?: WindowBars): Promise<string | null> {
  const own = lineSymbol(trade.ticker)?.replace("=F", "");
  if (!own || price(trade.entryPrice) === undefined) return null;
  for (const [micro, full] of Object.entries(LOOKALIKES)) {
    if (own === micro || own === full) continue;
    const found = await loadTradeCandles({ ...trade, ticker: micro }, token, get);
    if (found.ok && !found.off && found.base <= 5) return micro;
  }
  return null;
}

/**
 * The logged times miss the candles as New York time: do they fit when the same digits are read on the user's own clock?
 * Then that is what was typed, and the trade with its times put right is returned. Nothing is changed here.
 */
export async function suggestOwnTime(trade: Trade, token: () => Promise<string | undefined>, get?: WindowBars): Promise<Trade | null> {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(trade.datetime ?? "")?.[0];
  if (!day || !trade.entryTime || price(trade.entryPrice) === undefined || !differsFromNY(day)) return null;
  const moved = tradePartials(trade).map((p) => ({ ...p, time: convertClock(trade.datetime, trade.entryTime, p.time, "local", NY) }));
  const read = { ...convertTimes(trade, "local", NY), confluences: withPartials(trade.confluences, moved) };
  const found = await loadTradeCandles(read, token, get);
  return found.ok && !found.off && found.base <= 5 ? read : null;
}

/** Candles of another market over the same stretch as `like`, for indicators that compare markets. */
export async function loadCompanionBars(symbol: string, like: Bar[], day: string, token: () => Promise<string | undefined>, get?: WindowBars): Promise<Bar[]> {
  if (!like.length) return [];
  const base = baseIntervalMin(like);
  const end = like[like.length - 1].t + base * MIN;
  const inSpan = (all: Bar[]) => all.filter((x) => x.t >= like[0].t && x.t < end);
  const mine = inSpan(await ownBars(symbol, like[0].t, end));
  if (mine.length) return mine;
  if (Date.parse(`${day}T00:00:00Z`) <= Date.now() - 3 * DAY && databentoSymbol(symbol)) {
    const csv = await fetchCsv(symbol, day, 3, await token());
    if (csv) {
      const bars = inSpan(csvToBars(csv, 1));
      if (bars.length) return bars;
    }
  }
  const size: Interval = base >= 1440 ? "1d" : base >= 60 ? "1h" : base >= 5 ? "5m" : "1m";
  if (!get) return [];
  return inSpan((await windowOnce(get, symbol, size, like[0].t, end)) ?? []);
}
