/**
 * The clock the journal's entry and exit times are read and typed in: New York, the user's own, or UTC.
 * Trades are always stored in New York time (sessions, news and candles are worked out from it), so nothing saved
 * changes when this does: times are only converted on their way onto the screen and back.
 */
import { useSyncExternalStore } from "react";
import { readJSON, writeJSON } from "@/lib/backtest/persist";
import { etToUtc } from "@/lib/news-impact";
import { toMinutes } from "@/lib/tradeLine";

const KEY = "ts-log-tz-v1"; // the same choice as the Trade Log chart's time zone
export const NY = "America/New_York";

export const journalZone = (): string => readJSON<string>(KEY, NY);

const listeners = new Set<() => void>();
export function setJournalZone(zone: string) {
  writeJSON(KEY, zone);
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
export const useJournalZone = (): string => useSyncExternalStore(subscribe, journalZone, () => NY);

/** "Tbilisi" for the user's own zone. */
export function myCity(): string {
  const id = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  return id.split("/").pop()?.replace(/_/g, " ") || "My time";
}
/** The short label beside a time. */
export const zoneTag = (zone: string) => (zone === "local" ? myCity() : zone === "UTC" ? "UTC" : "ET");
/** Is the user's own clock different from New York's on that day? */
export function differsFromNY(day: string): boolean {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0).getTime() !== etToUtc(day, 12, 0);
}

const two = (n: number) => String(n).padStart(2, "0");
const NY_PARTS = new Intl.DateTimeFormat("en-US", { timeZone: NY, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

/** The moment a wall-clock reading stands for. */
function instant(day: string, minutes: number, zone: string): number {
  const [y, m, d] = day.split("-").map(Number);
  const h = Math.floor(minutes / 60);
  const min = minutes % 60;
  if (zone === "local") return new Date(y, m - 1, d, h, min).getTime();
  if (zone === "UTC") return Date.UTC(y, m - 1, d, h, min);
  return etToUtc(day, h, min);
}

/** What a clock in that zone shows at that moment. */
function wall(t: number, zone: string): { day: string; time: string } {
  if (zone === "local" || zone === "UTC") {
    const d = new Date(t);
    const [y, mo, da, h, mi] = zone === "UTC"
      ? [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()]
      : [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()];
    return { day: `${y}-${two(mo)}-${two(da)}`, time: `${two(h)}:${two(mi)}` };
  }
  const p: Record<string, string> = {};
  for (const x of NY_PARTS.formatToParts(new Date(t))) p[x.type] = x.value;
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

export interface Times {
  datetime: string;
  entryTime?: string;
  exitTime?: string;
}

/** The same moments, read on another clock. The date moves with them when the clocks are on different days. */
export function convertTimes<T extends Times>(v: T, from: string, to: string): T {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(v.datetime ?? "")?.[0];
  if (from === to || !day) return v;
  const a = toMinutes(v.entryTime);
  const b = toMinutes(v.exitTime);
  if (a === null && b === null) return v;
  const start = instant(day, (a ?? b) as number, from);
  const first = wall(start, to);
  const out: T = { ...v, datetime: first.day + v.datetime.slice(10) };
  if (a === null) out.exitTime = first.time;
  else {
    out.entryTime = first.time;
    if (b !== null) out.exitTime = wall(start + ((b - a + 1440) % 1440) * 60_000, to).time; // may cross midnight
  }
  return out;
}

/** A single time of a trade (a partial exit) read on another clock; `entry` is the trade's entry time on `from`. */
export function convertClock(datetime: string, entry: string | undefined, time: string | undefined, from: string, to: string): string | undefined {
  if (!time) return undefined;
  return convertTimes({ datetime, entryTime: entry || time, exitTime: time }, from, to).exitTime;
}
