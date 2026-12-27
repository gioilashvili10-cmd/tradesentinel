/**
 * Time-axis ticks for the chart. Pure (no canvas) so it can be tested.
 *
 * Zoomed in (a day is wide enough on screen) it works like before: a label + faint separator for every new day and
 * HH:MM labels in between. Zoomed out — or for daily and bigger candles — labels follow the calendar instead:
 * days → weeks → months → quarters → years → every 2 / 5 / 10 / 20 years, so 20+ years of history stays readable.
 * Positions are found by binary search, so the cost does not depend on how many candles are on screen.
 */
import { candleDate, lowerBound } from "./core";

export interface AxisInput {
  cs: { t: number }[];
  /** first / last candle on screen (inclusive) */
  i0: number;
  i1: number;
  /** pixels per candle */
  step: number;
  /** daily (or bigger) candles: dates are trading days, not local dates */
  daily: boolean;
  /** text width in px (bold label font) */
  measure?: (text: string) => number;
  monthName?: (m: number) => string;
}

export interface AxisOut {
  /** candles that open a new day (intraday style): a faint separator goes to their left edge */
  seps: number[];
  /** candles that get a vertical grid line */
  grid: number[];
  /** bold date labels (day numbers, month names, years) */
  dayMarks: { i: number; text: string }[];
  /** HH:MM labels */
  timeMarks: { i: number; text: string }[];
}

const DAY = 86_400_000;

/* ---------- time zone of the axis: "local" (browser), "UTC" or any IANA name ---------- */
let TZ = "local";
export const setChartTz = (z?: string) => { TZ = z || "local"; };
export const getChartTz = () => TZ;
const fmts = new Map<string, Intl.DateTimeFormat>();
const offCache = new Map<string, number>();
/** Offset (ms) of the axis time zone from UTC at instant `t`. */
export function tzOffset(t: number, tz: string = TZ): number {
  if (tz === "local") return -new Date(t).getTimezoneOffset() * 60_000;
  if (tz === "UTC") return 0;
  const key = tz + ":" + Math.floor(t / 900_000);
  const hit = offCache.get(key);
  if (hit !== undefined) return hit;
  let f = fmts.get(tz);
  if (!f) {
    try { f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }); }
    catch { return -new Date(t).getTimezoneOffset() * 60_000; }
    fmts.set(tz, f);
  }
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(new Date(t))) if (x.type !== "literal") p[x.type] = Number(x.value);
  const off = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - Math.floor(t / 60_000) * 60_000;
  if (offCache.size > 4000) offCache.clear();
  offCache.set(key, off);
  return off;
}
/** A Date whose UTC getters read the wall clock of the axis time zone. */
export const wallDate = (t: number) => new Date(t + tzOffset(t));
const fromWall = (w: number) => { let t = w - tzOffset(w); t = w - tzOffset(t); return t; };
/** Short label such as "UTC+4" for the current axis time zone. */
export function tzLabel(tz: string = TZ, t: number = Date.now()): string {
  const o = tzOffset(t, tz) / 3_600_000;
  if (o === 0) return "UTC";
  const a = Math.abs(o), h = Math.floor(a), m = Math.round((a - h) * 60);
  return `UTC${o < 0 ? "-" : "+"}${h}${m ? ":" + String(m).padStart(2, "0") : ""}`;
}
const pad2 = (n: number) => String(n).padStart(2, "0");
const keyOf = (y: number, m: number, d: number) => y * 10000 + (m + 1) * 100 + d;

const UNITS: { id: string; days: number; minPx: number }[] = [
  { id: "d", days: 1, minPx: 30 },
  { id: "w", days: 7, minPx: 56 },
  { id: "m", days: 30.44, minPx: 52 },
  { id: "q", days: 91.3, minPx: 58 },
  { id: "h", days: 182.6, minPx: 58 },
  { id: "y", days: 365.25, minPx: 58 },
  { id: "y2", days: 730.5, minPx: 58 },
  { id: "y5", days: 1826, minPx: 58 },
  { id: "y10", days: 3652, minPx: 58 },
  { id: "y20", days: 7305, minPx: 58 },
];

const monthDefault = (m: number) => new Date(2000, m, 15).toLocaleString(undefined, { month: "short" });

export function timeAxis(inp: AxisInput): AxisOut {
  const { cs, i0, i1, step, daily } = inp;
  const out: AxisOut = { seps: [], grid: [], dayMarks: [], timeMarks: [] };
  if (!cs.length || i1 < i0) return out;
  const monthName = inp.monthName ?? monthDefault;
  const measure = inp.measure ?? ((s: string) => s.length * 7.5);
  const every = Math.max(1, Math.round(95 / step));
  const tA = cs[i0].t, tB = cs[i1].t;
  const span = i1 - i0;
  const pxPerDay = span > 0 && tB > tA ? (step * span * DAY) / (tB - tA) : Infinity;

  const dateAt = (i: number) => {
    if (daily) return candleDate(cs[i].t);
    const d = wallDate(cs[i].t);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
  };
  const keyAt = (i: number) => {
    const o = dateAt(i);
    return keyOf(o.y, o.m, o.d);
  };

  /* ---------- zoomed in: days + HH:MM ---------- */
  if (!daily && pxPerDay >= 30) {
    const dayCandle = new Set<number>();
    // new day = first candle on/after every local midnight inside the view
    let wm = (Math.floor((tA + tzOffset(tA)) / DAY) + 1) * DAY; // next midnight of the axis time zone (as wall-clock ms)
    let lastJ = -1;
    for (let guard = 0; fromWall(wm) <= tB && guard < 2000; guard++, wm += DAY) {
      const j = lowerBound(cs, fromWall(wm));
      if (j > i0 && j <= i1 && j !== lastJ) {
        out.seps.push(j);
        dayCandle.add(j);
        const cur = wallDate(cs[j].t), prev = wallDate(cs[j - 1].t);
        out.dayMarks.push({ i: j, text: cur.getUTCMonth() !== prev.getUTCMonth() ? monthName(cur.getUTCMonth()) : String(cur.getUTCDate()) });
        lastJ = j;
      }
    }
    if (every > 1) {
      const f = wallDate(tA);
      out.dayMarks.unshift({ i: i0, text: `${monthName(f.getUTCMonth())} ${f.getUTCDate()}` });
    }
    for (let i = Math.ceil(i0 / every) * every; i <= i1; i += every) {
      out.grid.push(i);
      if (dayCandle.has(i) || (i === i0 && every > 1)) continue;
      const x = wallDate(cs[i].t);
      // candles shorter than a minute: a label between two minutes says which second it is
      const sec = x.getUTCSeconds() ? `:${pad2(x.getUTCSeconds())}` : "";
      out.timeMarks.push({ i, text: `${pad2(x.getUTCHours())}:${pad2(x.getUTCMinutes())}${sec}` });
    }
    return out;
  }

  /* ---------- calendar ticks ---------- */
  // one label per daily candle as soon as a candle is wide enough (weekend gaps would otherwise make days look narrower)
  const unit = UNITS.find((u) => (u.id === "d" && daily ? step >= u.minPx : u.days * pxPerDay >= u.minPx)) ?? UNITS[UNITS.length - 1];
  const a = dateAt(i0), z = dateAt(i1);
  const first = Date.UTC(a.y, a.m, a.d), last = Date.UTC(z.y, z.m, z.d);
  const targets: number[] = []; // yyyymmdd keys
  const push = (t: number) => {
    const o = new Date(t);
    targets.push(keyOf(o.getUTCFullYear(), o.getUTCMonth(), o.getUTCDate()));
  };
  const yStep = unit.id === "y2" ? 2 : unit.id === "y5" ? 5 : unit.id === "y10" ? 10 : unit.id === "y20" ? 20 : 1;
  if (unit.id === "d") {
    for (let t = first, g = 0; t <= last && g < 4000; t += DAY, g++) push(t);
  } else if (unit.id === "w") {
    const wd = new Date(first).getUTCDay(); // 0 = Sunday
    for (let t = first - ((wd + 6) % 7) * DAY, g = 0; t <= last && g < 3000; t += 7 * DAY, g++) push(t);
  } else if (unit.id === "m" || unit.id === "q" || unit.id === "h") {
    const every = unit.id === "m" ? 1 : unit.id === "q" ? 3 : 6;
    for (let y = a.y, m = Math.floor(a.m / every) * every, g = 0; Date.UTC(y, m, 1) <= last && g < 3000; g++) {
      push(Date.UTC(y, m, 1));
      m += every;
      if (m > 11) { y += Math.floor(m / 12); m %= 12; }
    }
  } else {
    for (let y = Math.floor(a.y / yStep) * yStep, g = 0; Date.UTC(y, 0, 1) <= last && g < 3000; y += yStep, g++) push(Date.UTC(y, 0, 1));
  }

  let lastJ = -1;
  let prev: { y: number; m: number } | null = null;
  const xs: number[] = [];
  const widths: number[] = [];
  for (const target of targets) {
    // first candle (of the whole series) whose date is on/after the target date
    let lo = 0, hi = i1 + 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (keyAt(mid) < target) lo = mid + 1;
      else hi = mid;
    }
    const j = lo;
    if (j < i0 || j > i1 || j === lastJ) continue;
    if (j === 0 && keyAt(0) !== target) continue; // the data starts after this boundary: no label for time before it
    lastJ = j;
    const o = dateAt(j);
    let text: string;
    if (unit.id[0] === "y") text = String(o.y);
    else if (prev && o.y !== prev.y) text = String(o.y);
    else if (unit.id === "d" || unit.id === "w") text = !prev || o.m !== prev.m ? (prev ? monthName(o.m) : String(o.d)) : String(o.d);
    else text = o.m === 0 ? String(o.y) : monthName(o.m);
    prev = { y: o.y, m: o.m };
    const w = measure(text);
    const x = j * step;
    if (xs.length && x - xs[xs.length - 1] < (widths[widths.length - 1] + w) / 2 + 12) continue; // would touch the previous label
    xs.push(x);
    widths.push(w);
    out.dayMarks.push({ i: j, text });
    out.grid.push(j);
  }
  return out;
}
