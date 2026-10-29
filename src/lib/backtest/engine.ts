import type { Bar } from "./core";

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
}

export interface PendingOrder {
  id: string;
  side: Side;
  kind: OrderKind;
  price: number;
  size: number;
  sl: number | null;
  tp: number | null;
}

export type ExitReason = "sl" | "tp" | "manual" | "order" | "end";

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
}

export interface Settings {
  pointValue: number;
  commission: number; // per contract, per side
  startBalance: number;
}

export interface State {
  position: Position | null;
  orders: PendingOrder[];
  closed: ClosedTrade[];
  balance: number;
  settings: Settings;
  seq: number;
}

export const newState = (settings: Settings): State => ({ position: null, orders: [], closed: [], balance: settings.startBalance, settings, seq: 0 });

const dir = (s: Side) => (s === "long" ? 1 : -1);

export function unrealized(st: State, price: number): number {
  const p = st.position;
  if (!p) return 0;
  return (price - p.entry) * dir(p.side) * p.size * st.settings.pointValue;
}

/** Close `qty` of the open position at `price`. qty >= size closes it all. */
function reduceAt(st: State, qty: number, price: number, time: number, reason: ExitReason): State {
  const p = st.position;
  if (!p || !(qty > 0)) return st;
  const q = Math.min(qty, p.size);
  const full = q >= p.size - 1e-9;
  const pnl = (price - p.entry) * dir(p.side) * q * st.settings.pointValue;
  const fees = st.settings.commission * q * 2;
  const net = pnl - fees;
  const risk = p.initialSl != null ? Math.abs(p.entry - p.initialSl) * q * st.settings.pointValue : 0;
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
  };
  return {
    ...st,
    position: full ? null : { ...p, size: round8(p.size - q) },
    closed: [...st.closed, t],
    balance: st.balance + net,
    seq: st.seq + 1,
  };
}
const round8 = (n: number) => Math.round(n * 1e8) / 1e8;
const closeAt = (st: State, price: number, time: number, reason: ExitReason) => (st.position ? reduceAt(st, st.position.size, price, time, reason) : st);

function openNew(st: State, side: Side, size: number, price: number, time: number, sl: number | null, tp: number | null): State {
  return { ...st, seq: st.seq + 1, position: { id: `p${st.seq + 1}`, side, entry: price, size, sl, tp, initialSl: sl, openedAt: time } };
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
export function marketOrder(st: State, side: Side, size: number, price: number, time: number, sl: number | null, tp: number | null, reason: ExitReason = "manual"): State {
  if (!(size > 0)) return st;
  const p = st.position;
  if (!p) return openNew(st, side, size, price, time, sl, tp);
  if (p.side === side) {
    const total = p.size + size;
    const entry = (p.entry * p.size + price * size) / total;
    const next: Position = { ...p, entry, size: round8(total), sl: sl ?? p.sl, tp: tp ?? p.tp };
    if (next.initialSl == null && sl != null) next.initialSl = sl;
    return { ...st, position: next };
  }
  if (size < p.size - 1e-9) return reduceAt(st, size, price, time, reason);
  const rest = round8(size - p.size);
  const closed = reduceAt(st, p.size, price, time, reason);
  return rest > 1e-9 ? openNew(closed, side, rest, price, time, sl, tp) : closed;
}

/** Close part of the open position (or all of it). */
export const closePartial = (st: State, qty: number, price: number, time: number): State => reduceAt(st, qty, price, time, "manual");

/** Close the open position and open the same size the other way. */
export function reversePosition(st: State, price: number, time: number): State {
  const p = st.position;
  if (!p) return st;
  return marketOrder(st, p.side === "long" ? "short" : "long", p.size * 2, price, time, null, null);
}

export const moveOrder = (st: State, id: string, price: number): State => ({ ...st, orders: st.orders.map((o) => (o.id === id ? { ...o, price } : o)) });

export function placeOrder(st: State, o: Omit<PendingOrder, "id">): State {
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
export function onBar(st: State, bar: Bar): State {
  let s = st;
  if (s.position) {
    const p = s.position;
    const long = p.side === "long";
    if (p.sl != null) {
      const hit = long ? bar.l <= p.sl : bar.h >= p.sl;
      if (hit) {
        const gap = long ? bar.o < p.sl : bar.o > p.sl; // gapped through the stop → worse fill at the open
        return closeAt(s, gap ? bar.o : p.sl, bar.t, "sl");
      }
    }
    if (p.tp != null) {
      const hit = long ? bar.h >= p.tp : bar.l <= p.tp;
      if (hit) {
        const gap = long ? bar.o > p.tp : bar.o < p.tp;
        return closeAt(s, gap ? bar.o : p.tp, bar.t, "tp");
      }
    }
  }
  // Pending orders work with or without an open position (they net against it). Orders fill in the order they
  // were placed; one that fills here is not touched by the exit checks until the next candle.
  for (const o of st.orders) {
    const buy = o.side === "long";
    // buy limit / sell stop fill when price trades down to the level; sell limit / buy stop when it trades up
    const needsDrop = (buy && o.kind === "limit") || (!buy && o.kind === "stop");
    const hit = needsDrop ? bar.l <= o.price : bar.h >= o.price;
    if (!hit) continue;
    const gapped = needsDrop ? bar.o < o.price : bar.o > o.price;
    // limit orders never fill worse than their price; stop orders can slip through gaps
    const fill = gapped ? bar.o : o.price;
    s = { ...s, orders: s.orders.filter((x) => x.id !== o.id) };
    s = marketOrder(s, o.side, o.size, fill, bar.t, o.sl, o.tp, "order");
  }
  return s;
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
