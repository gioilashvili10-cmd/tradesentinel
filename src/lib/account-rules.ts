import type { Account } from "./accounts";
import type { Trade } from "./trades";

/**
 * Evaluation maths for an account with rules: equity curve, the max-loss floor (MLL, static or trailing),
 * today's loss against the daily limit (DLL) and progress towards the profit target.
 * Only closed-trade P&L is known, so an "intraday" trail is measured after every trade.
 */

export interface RulePoint {
  /** 0 = account start, then one point per trade. */
  i: number;
  equity: number;
  floor: number;
  label: string;
}

export type RuleStatus = "idle" | "ok" | "warn" | "danger" | "breached" | "passed";

export interface RuleState {
  start: number;
  equity: number;
  floor: number;
  /** The max-loss allowance in $ (0 = none). */
  mll: number;
  /** equity − floor: how much can still be lost before the account is breached. */
  buffer: number;
  target: number;
  /** Equity level that completes the evaluation (start + target), 0 when no target. */
  targetLevel: number;
  profit: number;
  progress: number; // 0..1
  dll: number;
  todayPnL: number;
  /** Share of today's daily loss limit already used, 0..1 (0 if there is no DLL). */
  dllUsed: number;
  breached: boolean;
  breachedAt?: number;
  dllBreached: boolean;
  status: RuleStatus;
  points: RulePoint[];
}

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA");

export function hasRules(a: Account | undefined | null): a is Account & { rules: NonNullable<Account["rules"]> } {
  return !!a && !!a.rules && (!!a.rules.mll || !!a.rules.target || !!a.rules.dll);
}

export function computeRuleState(account: Account, trades: Trade[]): RuleState {
  const r = account.rules ?? {};
  const start = account.balance || 0;
  const mll = r.mll ?? 0;
  const dd = r.dd ?? "eod";
  const target = r.target ?? 0;
  const dll = r.dll ?? 0;

  const sorted = trades
    .filter((t) => t.accountId === account.id)
    .sort((a, b) => a.datetime.localeCompare(b.datetime));

  const floorFor = (hwm: number) => {
    if (!mll) return -Infinity;
    if (dd === "static") return start - mll;
    return Math.min(start, hwm - mll); // trails up, then locks at the starting balance
  };

  let equity = start, hwm = start, lastDay = "";
  const points: RulePoint[] = [{ i: 0, equity, floor: floorFor(hwm), label: "Start" }];
  let breachedAt: number | undefined;
  const today = dayKey(new Date().toISOString());
  let todayPnL = 0;

  sorted.forEach((t, idx) => {
    const day = dayKey(t.datetime);
    if (dd === "eod" && day !== lastDay) hwm = Math.max(hwm, equity); // previous day's close sets the trail
    lastDay = day;
    equity += t.returned;
    if (dd === "intraday") hwm = Math.max(hwm, equity);
    const floor = floorFor(hwm);
    if (breachedAt === undefined && mll && equity <= floor) breachedAt = idx + 1;
    if (day === today) todayPnL += t.returned;
    points.push({ i: idx + 1, equity, floor, label: new Date(t.datetime).toLocaleDateString("en-US", { month: "short", day: "numeric" }) });
  });

  // Floor as of right now: the end-of-day trail only moves after a day closes.
  const nowFloor = (() => {
    if (dd === "eod" && lastDay === today) return points[points.length - 1].floor;
    if (dd === "eod") return floorFor(Math.max(hwm, equity));
    return points[points.length - 1].floor;
  })();

  const profit = equity - start;
  const progress = target > 0 ? Math.max(0, Math.min(1, profit / target)) : 0;
  const dllUsed = dll > 0 ? Math.max(0, Math.min(1, -todayPnL / dll)) : 0;
  const breached = !!mll && equity <= nowFloor;
  const dllBreached = dll > 0 && -todayPnL >= dll;
  const buffer = mll ? equity - nowFloor : Infinity;

  let status: RuleStatus = "ok";
  if (breached || dllBreached) status = "breached";
  else if (target > 0 && profit >= target) status = "passed";
  else if (!sorted.length) status = "idle";
  else if ((mll && buffer < mll * 0.25) || dllUsed > 0.75) status = "danger";
  else if ((mll && buffer < mll * 0.5) || dllUsed > 0.5) status = "warn";

  return {
    start, equity, floor: nowFloor, mll, buffer, target, targetLevel: target > 0 ? start + target : 0, profit, progress,
    dll, todayPnL, dllUsed, breached, breachedAt, dllBreached, status, points,
  };
}
