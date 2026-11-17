import type { Bar } from "./core";
import { dayKeyOf, floorOf, type AttemptRec, type PropRules, type PropState } from "./prop";

export type Side = "long" | "short";
export type OrderKind = "limit" | "stop";

export interface Position {
  /** Groups every fill of one trade (entry, scale-ins, partial exits) for the statistics. */
  id: string;
  side: Side;
  entry: number;
  size: number;
  sl: number | null;
  tp: number | null;
  /** SL the trade started with — R multiples are measured against it. */
  initialSl: number | null;
  openedAt: number;
  /** Instrument when it is not the session's main one (undefined = main), and its value per 1.0 move. */
  sym?: string;
  pv?: number;
}

export interface PendingOrder {
  id: string;
  side: Side;
  kind: OrderKind;
  price: number;
  size: number;
  sl: number | null;
  tp: number | null;
  /** Instrument when it is not the session's main one (undefined = main), and its value per 1.0 move. */
  sym?: string;
  pv?: number;
}

export type ExitReason = "sl" | "tp" | "manual" | "order" | "end" | "rule";

export interface ClosedTrade {
  id: string;
  side: Side;
  entry: number;
  exit: number;
  size: number;
  openedAt: number;
  closedAt: number;
  pnl: number;
  /** Net of commission. */
  net: number;
  r: number | null;
  reason: ExitReason;
  /** Which position this exit belongs to (older saved sessions don't have it). */
  posId?: string;
  /** Dollar risk of the closed portion against the initial stop (0 when no stop was set). */
  risk?: number;
  /** True when part of the position stayed open. */
  partial?: boolean;
  /** Instrument when it is not the session's main one. */
  sym?: string;
}

export interface Settings {
  pointValue: number;
  commission: number; // per contract, per side
  startBalance: number;
  /** Prop-firm evaluation rules (optional). */
  rules?: PropRules;
}

/** One execution, exactly as it happened (scale-ins stay separate; they are not merged into the average entry). */
export interface Fill {
  t: number;
  price: number;
  side: "buy" | "sell";
  size: number;
  /** Instrument when it is not the session's main one. */
  sym?: string;
}

export interface State {
  position: Position | null;
  /** Every execution in order (older saved sessions don't have it). */
  fills?: Fill[];
  orders: PendingOrder[];
  closed: ClosedTrade[];
  balance: number;
  settings: Settings;
  seq: number;
  /** Evaluation tracking while `settings.rules` is enabled. */
  prop?: PropState;
  /** Finished evaluation attempts (when auto-restart is on). */
  attempts?: AttemptRec[];
}

export const newState = (settings: Settings): State => ({
  position: null, orders: [], closed: [], fills: [], balance: settings.startBalance, settings, seq: 0,
  ...(settings.rules?.enabled ? { prop: { peak: settings.startBalance, dayKey: "", dayStart: settings.startBalance, status: "active" as const } } : {}),
});

/** Why trading is currently refused by the prop rules (null = allowed). */
export function propBlock(st: State, addSize = 0, side?: Side): string | null {
  const r = st.settings.rules;
  if (!r?.enabled || !st.prop) return null;
  const ps = st.prop;
  if (ps.status === "failed") return `Account failed: ${ps.reason}`;
  if (ps.status === "passed") return "Target reached: evaluation passed.";
  if (ps.status === "locked") return "Daily loss limit hit: trading is locked until the next session (17:00 New York).";
  if (r.maxContracts > 0 && addSize > 0) {
    const p = st.position;
    const after = !p ? addSize : p.side === side ? p.size + addSize : Math.abs(p.size - addSize);
    if (after > r.maxContracts + 1e-9) return `Max position size is ${r.maxContracts} contracts.`;
  }
  return null;
}

const dir = (s: Side) => (s === "long" ? 1 : -1);
const withFill = (st: State, side: Side, size: number, price: number, t: number, sym?: string): State => ({ ...st, fills: [...(st.fills ?? []), { t, price, side: side === "long" ? "buy" : "sell", size, ...(sym ? { sym } : {}) }] });
/** Value per 1.0 move of the instrument a position / order is in. */
const pvOf = (st: State, x?: { pv?: number } | null) => x?.pv ?? st.settings.pointValue;

export function unrealized(st: State, price: number): number {
  const p = st.position;
  if (!p) return 0;
  return (price - p.entry) * dir(p.side) * p.size * pvOf(st, p);
}

/** Close `qty` of the open position at `price`. qty >= size closes it all. */
function reduceAt(st: State, qty: number, price: number, time: number, reason: ExitReason): State {
  const p = st.position;
  if (!p || !(qty > 0)) return st;
  const q = Math.min(qty, p.size);
  const full = q >= p.size - 1e-9;
  const pnl = (price - p.entry) * dir(p.side) * q * pvOf(st, p);
  const fees = st.settings.commission * q * 2;
  const net = pnl - fees;
  const risk = p.initialSl != null ? Math.abs(p.entry - p.initialSl) * q * pvOf(st, p) : 0;
  const t: ClosedTrade = {
    id: `t${st.seq + 1}`,
    side: p.side,
    entry: p.entry,
    exit: price,
    size: full ? p.size : q,
    openedAt: p.openedAt,
    closedAt: time,
    pnl,
    net,
    r: risk > 0 ? net / risk : null,
    reason,
    posId: p.id,
    risk,
    partial: !full,
    ...(p.sym ? { sym: p.sym } : {}),
  };
  return withFill({
    ...st,
    position: full ? null : { ...p, size: round8(p.size - q) },
    closed: [...st.closed, t],
    balance: st.balance + net,
    seq: st.seq + 1,
  }, p.side === "long" ? "short" : "long", q, price, time, p.sym);
}
const round8 = (n: number) => Math.round(n * 1e8) / 1e8;
const closeAt = (st: State, price: number, time: number, reason: ExitReason) => (st.position ? reduceAt(st, st.position.size, price, time, reason) : st);

function openNew(st: State, side: Side, size: number, price: number, time: number, sl: number | null, tp: number | null, sym?: string, pv?: number): State {
  return withFill({ ...st, seq: st.seq + 1, position: { id: `p${st.seq + 1}`, side, entry: price, size, sl, tp, initialSl: sl, openedAt: time, ...(sym ? { sym, pv } : {}) } }, side, size, price, time, sym);
}

/** Validate SL/TP are on the correct side of `ref`. Returns an error string or null. */
export function checkLevels(side: Side, ref: number, sl: number | null, tp: number | null): string | null {
  if (sl != null && (side === "long" ? sl >= ref : sl <= ref)) return side === "long" ? "Stop loss must be below the current price." : "Stop loss must be above the current price.";
  if (tp != null && (side === "long" ? tp <= ref : tp >= ref)) return side === "long" ? "Take profit must be above the current price." : "Take profit must be below the current price.";
  return null;
}

/**
 * Market order at `price`, netted against the open position like a futures account:
 * flat → opens; same side → adds (average entry); opposite side → reduces, closes or reverses.
 * `sl`/`tp` apply when a new position is opened (including the remainder of a reversal) and,
 * when adding, only if given.
 */
export function marketOrder(st: State, side: Side, size: number, price: number, time: number, sl: number | null, tp: number | null, reason: ExitReason = "manual", sym?: string, pv?: number): State {
  if (!(size > 0)) return st;
  if (reason !== "rule" && propBlock(st, size, side)) return st;
  const p = st.position;
  // one open position at a time: an order in another instrument cannot net against it
  if (p && (p.sym ?? "") !== (sym ?? "")) return st;
  if (!p) return openNew(st, side, size, price, time, sl, tp, sym, pv);
  if (p.side === side) {
    const total = p.size + size;
    const entry = (p.entry * p.size + price * size) / total;
    const next: Position = { ...p, entry, size: round8(total), sl: sl ?? p.sl, tp: tp ?? p.tp };
    if (next.initialSl == null && sl != null) next.initialSl = sl;
    return withFill({ ...st, position: next }, side, size, price, time, p.sym);
  }
  if (size < p.size - 1e-9) return reduceAt(st, size, price, time, reason);
  const rest = round8(size - p.size);
  const closed = reduceAt(st, p.size, price, time, reason);
  return rest > 1e-9 ? openNew(closed, side, rest, price, time, sl, tp, sym, pv) : closed;
}

/** Close part of the open position (or all of it). */
export const closePartial = (st: State, qty: number, price: number, time: number): State => reduceAt(st, qty, price, time, "manual");

/** Close the open position and open the same size the other way. */
export function reversePosition(st: State, price: number, time: number): State {
  const p = st.position;
  if (!p) return st;
  return marketOrder(st, p.side === "long" ? "short" : "long", p.size * 2, price, time, null, null, "manual", p.sym, p.pv);
}

export const moveOrder = (st: State, id: string, price: number): State => ({ ...st, orders: st.orders.map((o) => (o.id === id ? { ...o, price } : o)) });

export function placeOrder(st: State, o: Omit<PendingOrder, "id">): State {
  if (propBlock(st, o.size, o.side)) return st;
  return { ...st, orders: [...st.orders, { ...o, id: `o${st.seq + 1}-${st.orders.length}` }], seq: st.seq + 1 };
}
export const cancelOrder = (st: State, id: string): State => ({ ...st, orders: st.orders.filter((o) => o.id !== id) });
export const closeManual = (st: State, price: number, time: number): State => closeAt(st, price, time, "manual");

export function setLevels(st: State, sl: number | null | undefined, tp: number | null | undefined): State {
  if (!st.position) return st;
  const p = { ...st.position };
  if (sl !== undefined) {
    p.sl = sl;
    if (p.initialSl == null && sl != null) p.initialSl = sl;
  }
  if (tp !== undefined) p.tp = tp;
  return { ...st, position: p };
}

/**
 * Advance the market by one candle: fill pending orders, then check the open position's SL/TP.
 * If a candle touches both stop and target we assume the stop was hit first (the conservative choice).
 * An order that fills on this candle is only managed from the NEXT candle.
 */
export function onBar(st: State, bar: Bar, extra?: Record<string, Bar>): State {
  return propCheck(onBarCore(st, bar, extra), bar, extra);
}

/** The candle that belongs to an instrument at this step: the main one, or the same minute of another. */
const barOf = (sym: string | undefined, bar: Bar, extra?: Record<string, Bar>): Bar | null => (sym ? extra?.[sym] ?? null : bar);

function onBarCore(st: State, bar: Bar, extra?: Record<string, Bar>): State {
  let s = st;
  if (s.position) {
    const p = s.position;
    const pb = barOf(p.sym, bar, extra);
    const long = p.side === "long";
    if (pb && p.sl != null) {
      const hit = long ? pb.l <= p.sl : pb.h >= p.sl;
      if (hit) {
        const gap = long ? pb.o < p.sl : pb.o > p.sl; // gapped through the stop → worse fill at the open
        return closeAt(s, gap ? pb.o : p.sl, bar.t, "sl");
      }
    }
    if (pb && p.tp != null) {
      const hit = long ? pb.h >= p.tp : pb.l <= p.tp;
      if (hit) {
        const gap = long ? pb.o > p.tp : pb.o < p.tp;
        return closeAt(s, gap ? pb.o : p.tp, bar.t, "tp");
      }
    }
  }
  // Pending orders work with or without an open position (they net against it). Orders fill in the order they
  // were placed; one that fills here is not touched by the exit checks until the next candle.
  for (const o of st.orders) {
    // an order in another instrument waits while a position is open (it cannot net against it)
    if (s.position && (s.position.sym ?? "") !== (o.sym ?? "")) continue;
    const ob = barOf(o.sym, bar, extra);
    if (!ob) continue;
    const buy = o.side === "long";
    // buy limit / sell stop fill when price trades down to the level; sell limit / buy stop when it trades up
    const needsDrop = (buy && o.kind === "limit") || (!buy && o.kind === "stop");
    const hit = needsDrop ? ob.l <= o.price : ob.h >= o.price;
    if (!hit) continue;
    const gapped = needsDrop ? ob.o < o.price : ob.o > o.price;
    // limit orders never fill worse than their price; stop orders can slip through gaps
    const fill = gapped ? ob.o : o.price;
    s = { ...s, orders: s.orders.filter((x) => x.id !== o.id) };
    s = marketOrder(s, o.side, o.size, fill, bar.t, o.sl, o.tp, "order", o.sym, o.pv);
  }
  return s;
}

/* ---------------------------------------------------------- prop rules */
/** Equity extremes of this candle for the open position (best / worst case). */
function extremes(st: State, bar: Bar | null): { best: number; worst: number } {
  const p = st.position;
  if (!p || !bar) return { best: st.balance, worst: st.balance };
  const k = dir(p.side) * p.size * pvOf(st, p);
  const hi = (bar.h - p.entry) * k, lo = (bar.l - p.entry) * k;
  return { best: st.balance + Math.max(hi, lo), worst: st.balance + Math.min(hi, lo) };
}

/** Price at which the open position's equity equals `level` (clamped to the candle). */
function priceAtEquity(st: State, level: number, bar: Bar): number {
  const p = st.position!;
  const px = p.entry + (level - st.balance) / (dir(p.side) * p.size * pvOf(st, p));
  return Math.max(bar.l, Math.min(bar.h, px));
}

function flatten(st: State, price: number, time: number): State {
  const closed = st.position ? reduceAt(st, st.position.size, price, time, "rule") : st;
  return { ...closed, orders: [] };
}

/** After a pass/fail: record the attempt and open a fresh account (same settings) starting at time `t`. */
export function restartAttempt(st: State, t: number): State {
  const r = st.settings.rules;
  const ps = st.prop;
  if (!r?.enabled || !ps || (ps.status !== "failed" && ps.status !== "passed")) return st;
  const start = st.settings.startBalance;
  const rec: AttemptRec = { n: (st.attempts?.length ?? 0) + 1, result: ps.status, reason: ps.reason ?? "", from: ps.since ?? ps.at ?? t, to: ps.at ?? t, profit: st.balance - start };
  return { ...st, balance: start, position: null, orders: [], attempts: [...(st.attempts ?? []), rec], prop: { peak: start, dayKey: "", dayStart: start, status: "active", since: t } };
}

/** Evaluate the prop-firm rules after a candle: trailing floor, daily loss limit, profit target. */
function propCheck(st: State, bar: Bar, extra?: Record<string, Bar>): State {
  const r = st.settings.rules;
  if (!r?.enabled || !st.prop) return st;
  let ps = st.prop;
  if (ps.status === "failed" || ps.status === "passed") return st;
  let s = st;
  const start = s.settings.startBalance;
  const dk = dayKeyOf(bar.t);
  if (dk !== ps.dayKey) {
    // new trading day: reset the daily counters, trailing-EOD floor catches up with the closing balance
    ps = { ...ps, since: ps.since ?? bar.t, dayKey: dk, dayStart: s.balance, peak: Math.max(ps.peak, s.balance), status: ps.status === "locked" ? "active" : ps.status };
  }
  const pbar = barOf(s.position?.sym, bar, extra); // the open position may be in another instrument than the clock
  const { best, worst } = extremes(s, pbar);
  if (r.trail === "intraday") ps = { ...ps, peak: Math.max(ps.peak, best) };
  const fail = (reason: string, price: number): State => {
    const f = flatten(s, price, bar.t);
    return { ...f, prop: { ...ps, status: "failed", reason, at: bar.t } };
  };
  const floor = floorOf(r, start, ps.peak);
  if (worst <= floor) return fail(`Max loss limit hit (${floor.toFixed(2)})`, s.position && pbar ? priceAtEquity(s, floor, pbar) : pbar?.c ?? bar.c);
  if (r.dll > 0 && ps.status === "active") {
    const lim = ps.dayStart - r.dll;
    if (worst <= lim) {
      if (r.dllAction === "fail") return fail(`Daily loss limit hit (${r.dll})`, s.position && pbar ? priceAtEquity(s, lim, pbar) : pbar?.c ?? bar.c);
      const f = flatten(s, s.position && pbar ? priceAtEquity(s, lim, pbar) : pbar?.c ?? bar.c, bar.t);
      return { ...f, prop: { ...ps, status: "locked", reason: `Daily loss limit hit (${r.dll})`, at: bar.t } };
    }
  }
  if (r.target > 0 && s.balance - start >= r.target) {
    const f = flatten(s, pbar?.c ?? bar.c, bar.t);
    return { ...f, prop: { ...ps, status: "passed", reason: `Profit target reached (+${r.target})`, at: bar.t } };
  }
  return { ...s, prop: ps };
}

export interface PropView {
  status: PropState["status"];
  reason?: string;
  equity: number;
  floor: number;
  /** Equity above the floor. */
  cushion: number;
  dayPnl: number;
  dllLeft: number | null;
  /** Profit so far and what is still missing to pass. */
  profit: number;
  target: number;
}
/** Numbers for the live panel at the current price. */
export function propView(st: State, price: number): PropView | null {
  const r = st.settings.rules;
  if (!r?.enabled || !st.prop) return null;
  const ps = st.prop;
  const eq = st.balance + unrealized(st, price);
  const start = st.settings.startBalance;
  const peak = r.trail === "intraday" ? Math.max(ps.peak, eq) : ps.peak;
  const floor = floorOf(r, start, peak);
  return { status: ps.status, reason: ps.reason, equity: eq, floor, cushion: eq - floor, dayPnl: eq - ps.dayStart, dllLeft: r.dll > 0 ? eq - (ps.dayStart - r.dll) : null, profit: st.balance - start, target: r.target };
}

/* ----------------------------------------------------------------- stats */
export interface Stats {
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  net: number;
  avgR: number | null;
  profitFactor: number | null;
  maxDrawdown: number;
  best: number;
  worst: number;
}

export function computeStats(trades: ClosedTrade[], startBalance: number): Stats {
  // A "trade" is a whole position: all its partial exits are summed (older saved sessions: one fill = one trade).
  const groups = new Map<string, { net: number; risk: number; r: number | null }>();
  for (const t of trades) {
    const k = t.posId ?? t.id;
    const g = groups.get(k) ?? { net: 0, risk: 0, r: null };
    g.net += t.net;
    g.risk += t.risk ?? 0;
    if (t.risk == null) g.r = t.r;
    groups.set(k, g);
  }
  const gs = [...groups.values()].map((g) => ({ net: g.net, r: g.risk > 0 ? g.net / g.risk : g.r }));
  const wins = gs.filter((t) => t.net > 0);
  const losses = gs.filter((t) => t.net < 0);
  const grossW = wins.reduce((s, t) => s + t.net, 0);
  const grossL = Math.abs(losses.reduce((s, t) => s + t.net, 0));
  const rs = gs.map((t) => t.r).filter((r): r is number => r != null);
  let eq = startBalance, peak = startBalance, dd = 0;
  for (const t of trades) {
    eq += t.net;
    if (eq > peak) peak = eq;
    dd = Math.max(dd, peak - eq);
  }
  return {
    trades: gs.length,
    wins: wins.length,
    losses: losses.length,
    winRate: wins.length + losses.length ? (wins.length / (wins.length + losses.length)) * 100 : 0,
    net: trades.reduce((s, t) => s + t.net, 0),
    avgR: rs.length ? rs.reduce((s, r) => s + r, 0) / rs.length : null,
    profitFactor: grossL > 0 ? grossW / grossL : null,
    maxDrawdown: dd,
    best: gs.length ? Math.max(...gs.map((t) => t.net)) : 0,
    worst: gs.length ? Math.min(...gs.map((t) => t.net)) : 0,
  };
}
