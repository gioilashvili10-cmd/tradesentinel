import type { Direction, PartialExit } from "@/lib/trades";

/** Dollar value of one full point per contract, by futures root. Forex, stocks and crypto are not here: their size maths differs, so nothing is guessed for them. */
const POINT_VALUE: Record<string, number> = {
  MNQ: 2, NQ: 20, MES: 5, ES: 50, MYM: 0.5, YM: 5, M2K: 5, RTY: 50, GC: 100, MGC: 10, CL: 1000, MCL: 100, SI: 5000,
};

/** "MNQ", "mnq1!", "MNQZ6", "NQ=F" -> the futures root, or undefined when the ticker is not a known future. */
export function futuresRoot(ticker: string): string | undefined {
  const t = ticker.trim().toUpperCase().replace(/=F$/, "").replace(/\d*!$/, "").replace(/^\/+/, "");
  if (POINT_VALUE[t]) return t;
  const m = /^([A-Z0-9]{2,3}?)[FGHJKMNQUVXZ]\d{1,2}$/.exec(t);
  return m && POINT_VALUE[m[1]] ? m[1] : undefined;
}

export const pointValueOf = (ticker: string): number | undefined => {
  const r = futuresRoot(ticker);
  return r ? POINT_VALUE[r] : undefined;
};

export interface PnlCalc { points: number; pnl: number; root: string; pointValue: number }

/** Signed profit/loss from the prices: points moved in the trade's direction x contracts x point value. */
export function calcPnl(ticker: string, direction: Direction, entry: number, exit: number, qty: number): PnlCalc | undefined {
  const root = futuresRoot(ticker);
  if (!root || !Number.isFinite(entry) || !Number.isFinite(exit) || !(qty > 0)) return undefined;
  const pointValue = POINT_VALUE[root];
  const points = direction === "Long" ? exit - entry : entry - exit;
  return { points, pnl: Math.round(points * qty * pointValue * 100) / 100, root, pointValue };
}

/**
 * The same for a trade closed in parts: each partial at its own price, what is left at the exit price. `qty` is the whole
 * size; without it the partials are taken to be all of it. Undefined when the parts don't add up (a partial with no
 * size, more contracts closed than held, or contracts left with no exit price). `points` is the average per contract.
 */
export function calcExits(ticker: string, direction: Direction, entry: number, exit: number, qty: number, partials: PartialExit[]): PnlCalc | undefined {
  if (!partials.length) return calcPnl(ticker, direction, entry, exit, qty);
  const root = futuresRoot(ticker);
  if (!root || !Number.isFinite(entry) || partials.some((p) => !(p.qty! > 0))) return undefined;
  const closed = partials.reduce((s, p) => s + p.qty!, 0);
  const size = qty > 0 ? qty : closed;
  const left = Math.round((size - closed) * 1e6) / 1e6;
  if (left < 0 || (left > 0 && !Number.isFinite(exit))) return undefined;
  const sign = direction === "Long" ? 1 : -1;
  const total = partials.reduce((s, p) => s + sign * (p.price - entry) * p.qty!, left > 0 ? sign * (exit - entry) * left : 0);
  const pointValue = POINT_VALUE[root];
  return { points: total / size, pnl: Math.round(total * pointValue * 100) / 100, root, pointValue };
}
