import type { Direction } from "@/lib/trades";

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
