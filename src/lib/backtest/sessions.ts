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
