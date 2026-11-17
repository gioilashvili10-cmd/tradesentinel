/**
 * Trading-day brief: turns the red-folder (High impact) USD calendar into a plan for each New York day —
 * which session windows are clean ("focus") and which sit around a release ("caution").
 *
 * Rules (all in New York time, the clock the sessions are traded on):
 *  - a "blocking" release is any High-impact event that is not a speech;
 *  - it puts everything from 4 h before to 30 min after it under caution (price positions ahead of the print, then whipsaws);
 *  - speeches are listed, but do not block;
 *  - windows: London 02:00–05:00, NY AM 08:30–11:00 (split at 09:45), NY PM 13:30–16:00;
 *  - "macro time" = 10 minutes before through 10 minutes after each hour.
 */
import type { NewsEvent } from "@/lib/news.functions";

export interface EtTime { key: string; y: number; m: number; d: number; mins: number; wd: number }

const ETF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function et(ts: number): EtTime {
  const p = ETF.formatToParts(ts);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "0";
  const y = Number(g("year")), m = Number(g("month")), d = Number(g("day"));
  return { key: `${y}-${m}-${d}`, y, m, d, mins: (Number(g("hour")) % 24) * 60 + Number(g("minute")), wd: WD[g("weekday")] ?? 0 };
}

/** Calendar arithmetic on an ET day key ("2026-11-17"), independent of the viewer's time zone. */
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${t.getUTCMonth() + 1}-${t.getUTCDate()}`;
}
export function keyDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}
/** Monday–Friday keys of the trading week (weekends roll forward to the coming week). */
export function weekKeys(now: number, offset = 0): string[] {
  const t = et(now);
  const back = t.wd === 0 ? -1 : t.wd === 6 ? -2 : t.wd - 1; // days since Monday (negative = Monday is ahead)
  const monday = addDays(t.key, -back + offset * 7);
  return [0, 1, 2, 3, 4].map((i) => addDays(monday, i));
}

export const fmt12 = (mins: number) => {
  const h = Math.floor(mins / 60) % 24, m = mins % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/* ------------------------------------------------------------------ windows */
export interface Segment { id: string; group: "London" | "NY AM" | "NY PM"; part: "" | "first half" | "second half"; from: number; to: number }
export const SEGMENTS: Segment[] = [
  { id: "ln", group: "London", part: "", from: 2 * 60, to: 5 * 60 },
  { id: "am1", group: "NY AM", part: "first half", from: 8 * 60 + 30, to: 9 * 60 + 45 },
  { id: "am2", group: "NY AM", part: "second half", from: 9 * 60 + 45, to: 11 * 60 },
  { id: "pm", group: "NY PM", part: "", from: 13 * 60 + 30, to: 16 * 60 },
];
export const LANE = { from: 2 * 60, to: 16 * 60 };
const PRE = 4 * 60, POST = 30;
const SPEECH = /\b(speaks|speech|testifies|testimony|remarks)\b/i;

export interface BriefEvent { id: string; title: string; ts: number; mins: number; blocking: boolean }
export interface Brief {
  key: string;
  events: BriefEvent[];
  blocking: BriefEvent[];
  clean: boolean;
  /** status of every window, plus the merged human labels ("NY AM second half, NY PM") */
  segs: { seg: Segment; caution: boolean }[];
  focus: string[];
  caution: string[];
  /** minutes-of-day ranges under caution, clipped to the lane */
  zones: [number, number][];
  title: string;
  line: string;
}

function labels(segs: { seg: Segment; caution: boolean }[], want: boolean): string[] {
  const out: string[] = [];
  for (const g of ["London", "NY AM", "NY PM"] as const) {
    const mine = segs.filter((s) => s.seg.group === g && s.caution === want);
    if (!mine.length) continue;
    const all = segs.filter((s) => s.seg.group === g).length;
    out.push(mine.length === all ? g : mine.map((s) => `${g} ${s.seg.part}`).join(", "));
  }
  return out;
}

function joinList(a: string[]) {
  return a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
}

export function briefFor(events: NewsEvent[], key: string): Brief {
  const evs: BriefEvent[] = events
    .filter((e) => e.impact === "High")
    .map((e) => ({ e, t: et(e.ts) }))
    .filter((x) => x.t.key === key)
    .map(({ e, t }) => ({ id: e.id, title: e.title, ts: e.ts, mins: t.mins, blocking: !SPEECH.test(e.title) }))
    .sort((a, b) => a.ts - b.ts);
  const blocking = evs.filter((e) => e.blocking);
  const zones = blocking
    .map((e) => [Math.max(LANE.from, e.mins - PRE), Math.min(LANE.to, e.mins + POST)] as [number, number])
    .filter(([a, b]) => b > a);
  const segs = SEGMENTS.map((seg) => ({ seg, caution: blocking.some((e) => seg.from < e.mins + POST && e.mins - PRE < seg.to) }));
  const clean = blocking.length === 0;
  const speeches = evs.filter((e) => !e.blocking);
  const first = blocking[0];
  const at = (e: BriefEvent) => `${e.title} at ${fmt12(e.mins)}`;
  let title: string, line: string;
  if (clean) {
    title = "Clean calendar day";
    line = evs.length
      ? `No blocking calendar condition. ${joinList(speeches.map(at))}.`
      : "No major USD news. Macro-time entries only.";
  } else {
    title = `${fmt12(first.mins)} Red-Folder News`;
    line = `Red news: ${joinList(blocking.map(at))}.`;
    if (speeches.length) line += ` Also: ${joinList(speeches.map(at))}.`;
  }
  return { key, events: evs, blocking, clean, segs, focus: labels(segs, false), caution: labels(segs, true), zones, title, line };
}

/** One-line summary for the week list. */
export function weekLine(b: Brief): string {
  if (b.clean) return b.line;
  const first = b.blocking[0];
  const rest = b.blocking.slice(1);
  return `${fmt12(first.mins)} red-folder: ${first.title}.${rest.length ? ` Also ${joinList(rest.map((e) => `${e.title} at ${fmt12(e.mins)}`))}.` : ""}`;
}

/* -------------------------------------------------------------- macro time */
/** Macro window = :50 to :10 around each hour. Returns whether one is live and minutes to the next boundary. */
export function macroState(now: number): { live: boolean; mins: number; from: number; to: number } {
  const t = et(now);
  const m = t.mins % 60;
  const hr = Math.floor(t.mins / 60);
  if (m >= 50) return { live: true, mins: 70 - m, from: hr * 60 + 50, to: (hr + 1) * 60 + 10 };
  if (m < 10) return { live: true, mins: 10 - m, from: (hr - 1) * 60 + 50, to: hr * 60 + 10 };
  return { live: false, mins: 50 - m, from: hr * 60 + 50, to: (hr + 1) * 60 + 10 };
}
