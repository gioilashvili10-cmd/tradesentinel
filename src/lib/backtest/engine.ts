import type { Bar } from "./core";

export type Side = "long" | "short";
export type OrderKind = "limit" | "stop";

export interface Position {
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

export type ExitReason = "sl" | "tp" | "manual" | "end";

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

function closeAt(st: State, price: number, time: number, reason: ExitReason): State {
  const p = st.position;
  if (!p) return st;
  const pnl = (price - p.entry) * dir(p.side) * p.size * st.settings.pointValue;
  const fees = st.settings.commission * p.size * 2;
  const net = pnl - fees;
  const risk = p.initialSl != null ? Math.abs(p.entry - p.initialSl) * p.size * st.settings.pointValue : 0;
  const t: ClosedTrade = {
    id: `t${st.seq + 1}`,
    side: p.side,
    entry: p.entry,
    exit: price,
    size: p.size,
    openedAt: p.openedAt,
    closedAt: time,
    pnl,
    net,
    r: risk > 0 ? net / risk : null,
    reason,
  };
  return { ...st, position: null, closed: [...st.closed, t], balance: st.balance + net, seq: st.seq + 1 };
}

/** Validate SL/TP are on the correct side of `ref`. Returns an error string or null. */
export function checkLevels(side: Side, ref: number, sl: number | null, tp: number | null): string | null {
  if (sl != null && (side === "long" ? sl >= ref : sl <= ref)) return side === "long" ? "Stop loss must be below the entry." : "Stop loss must be above the entry.";
  if (tp != null && (side === "long" ? tp <= ref : tp >= ref)) return side === "long" ? "Take profit must be above the entry." : "Take profit must be below the entry.";
  return null;
}

/** Market order at `price` (the close of the latest revealed candle). */
export function openMarket(st: State, side: Side, size: number, price: number, time: number, sl: number | null, tp: number | null): State {
  if (st.position) return st;
  return { ...st, position: { side, entry: price, size, sl, tp, initialSl: sl, openedAt: time } };
}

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
    return s;
  }
  for (const o of s.orders) {
    const buy = o.side === "long";
    // buy limit / sell stop fill when price trades down to the level; sell limit / buy stop when it trades up
    const needsDrop = (buy && o.kind === "limit") || (!buy && o.kind === "stop");
    const hit = needsDrop ? bar.l <= o.price : bar.h >= o.price;
    if (!hit) continue;
    const gapped = needsDrop ? bar.o < o.price : bar.o > o.price;
    // limit orders never fill worse than their price; stop orders can slip through gaps
    const fill = gapped ? bar.o : o.price;
    s = {
      ...s,
      orders: [],
      position: { side: o.side, entry: fill, size: o.size, sl: o.sl, tp: o.tp, initialSl: o.sl, openedAt: bar.t },
    };
    break;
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
  const wins = trades.filter((t) => t.net > 0);
  const losses = trades.filter((t) => t.net < 0);
  const grossW = wins.reduce((s, t) => s + t.net, 0);
  const grossL = Math.abs(losses.reduce((s, t) => s + t.net, 0));
  const rs = trades.map((t) => t.r).filter((r): r is number => r != null);
  let eq = startBalance, peak = startBalance, dd = 0;
  for (const t of trades) {
    eq += t.net;
    if (eq > peak) peak = eq;
    dd = Math.max(dd, peak - eq);
  }
  return {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRate: wins.length + losses.length ? (wins.length / (wins.length + losses.length)) * 100 : 0,
    net: trades.reduce((s, t) => s + t.net, 0),
    avgR: rs.length ? rs.reduce((s, r) => s + r, 0) / rs.length : null,
    profitFactor: grossL > 0 ? grossW / grossL : grossW > 0 ? null : null,
    maxDrawdown: dd,
    best: trades.length ? Math.max(...trades.map((t) => t.net)) : 0,
    worst: trades.length ? Math.min(...trades.map((t) => t.net)) : 0,
  };
}
