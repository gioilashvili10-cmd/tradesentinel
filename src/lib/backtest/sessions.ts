import { nsGet, nsSet } from "@/lib/storage";
import type { ClosedTrade } from "./engine";

export interface SavedSession {
  id: string;
  savedAt: string;
  symbol: string;
  name: string;
  startBalance: number;
  endBalance: number;
  trades: ClosedTrade[];
  /** Replay window covered, epoch ms. */
  from: number;
  to: number;
}

const KEY = "ts-backtest-sessions-v1";

export function loadSessions(): SavedSession[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(nsGet(KEY) || "[]");
    return Array.isArray(v) ? (v as SavedSession[]) : [];
  } catch {
    return [];
  }
}
export function saveSession(s: SavedSession) {
  nsSet(KEY, JSON.stringify([s, ...loadSessions().filter((x) => x.id !== s.id)].slice(0, 50)));
}
export function deleteSession(id: string) {
  nsSet(KEY, JSON.stringify(loadSessions().filter((x) => x.id !== id)));
}

/* ------------------------------------------------------------------ resumable sessions */
import type { State } from "./engine";
import type { Instrument } from "./core";

/** A backtest you can leave and come back to: where the replay is, your account and every trade so far. */
export interface SessionRec {
  id: string;
  name: string;
  strategy: string;
  createdAt: number;
  updatedAt: number;
  /** Trading symbol first, then the extra charts. */
  symbols: string[];
  /** Ad-hoc tickers the user added, so their names/point values survive. */
  customs: Record<string, Instrument>;
  pointValue: number;
  decimals: number;
  commission: number;
  startBalance: number;
  /** First and last candle of the loaded data, epoch ms. */
  dataFrom: number;
  dataTo: number;
  /** Where the replay started and where it is now. */
  startT: number;
  cursorT: number;
  state: State;
}

const REC_KEY = "ts-backtest-sessions-v2";

export function loadSessionRecs(): SessionRec[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(nsGet(REC_KEY) || "[]");
    return Array.isArray(v) ? (v as SessionRec[]).filter((r) => r && r.id && r.state) : [];
  } catch {
    return [];
  }
}
export function saveSessionRec(r: SessionRec): boolean {
  const others = loadSessionRecs().filter((x) => x.id !== r.id);
  // storage full? drop the oldest sessions until it fits, so the one you are working on is never lost
  for (const keep of [39, 25, 15, 8, 4, 2, 0]) {
    try {
      nsSet(REC_KEY, JSON.stringify([r, ...others.slice(0, keep)]));
      return true;
    } catch {
      /* try with fewer */
    }
  }
  return false; // storage blocked: the replay keeps working, it just can't be resumed
}
export function deleteSessionRec(id: string) {
  try {
    nsSet(REC_KEY, JSON.stringify(loadSessionRecs().filter((x) => x.id !== id)));
  } catch {
    /* ignore */
  }
}
