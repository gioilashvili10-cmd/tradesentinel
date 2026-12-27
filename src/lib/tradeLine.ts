/**
 * The thin price line behind the trade share card.
 *
 * Genuine data only: the line is built from the real 1-minute candles around the trade (the same Databento source the
 * backtester uses, through the same `/api/bars` route and the same browser cache). Nothing is invented. When the candles
 * are not available (the trade is too recent, the contract is not covered, no entry/exit time was logged, or the candles
 * do not match the prices the trader logged) the card falls back to a straight entry → exit line that is labelled
 * "Illustrative" on the card itself, or to no line at all if even the two prices are missing.
 */
import { csvToBars, databentoSymbol, hasDeepHistory, MICRO_START, MICRO_TWIN } from "@/lib/backtest/databento";
import { libraryBars } from "@/lib/backtest/library";
import type { Bar } from "@/lib/backtest/core";
import { etToUtc } from "@/lib/news-impact";
import type { Trade } from "@/lib/trades";

export interface LineMark {
  /** epoch ms (market line) or 0 / 1 (illustrative line) */
  t: number;
  price: number;
  /** B = buy, S = sell. Long: entry B / exit S. Short: entry S / exit B. */
  side: "B" | "S";
  /** The price the trader logged, when `price` was snapped onto the candle line (so the marker sits on the line). */
  fill?: number;
}

export interface TradeLine {
  /** "market" = real candles. "traced" = read off the trader's own chart screenshot. "illustrative" = invented, shown with a label. */
  kind: "market" | "traced" | "illustrative";
  /** [time, price] samples, oldest first. */
  pts: Array<[number, number]>;
  entry: LineMark;
  exit: LineMark;
}

const MIN = 60_000;
const DAY = 86_400_000;

export function toMinutes(v?: string): number | null {
  if (!v) return null;
  const m = /(\d{1,2}):(\d{2})\s*(am|pm)?/i.exec(v);
  if (!m) return null;
  let h = Number(m[1]);
  const ap = m[3]?.toLowerCase();
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  return h * 60 + Number(m[2]);
}

/** MNQU6 / MNQ1! / "mnq" → "MNQ=F" (only roots we have candles for). */
export function lineSymbol(ticker: string): string | null {
  const t = ticker.toUpperCase().replace(/[^A-Z0-9!]/g, "").replace(/\d!$/, "");
  const roots = [t, t.replace(/[FGHJKMNQUVXZ]\d{1,2}$/, "")];
  for (const r of roots) if (r && hasDeepHistory(`${r}=F`)) return `${r}=F`;
  return null;
}

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : undefined;
};

const sides = (trade: Trade): ["B" | "S", "B" | "S"] => (trade.direction === "Long" ? ["B", "S"] : ["S", "B"]);

/* ── seeded randomness: the same trade always draws the same illustrative path (card, PNG and video agree) */
function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function mulberry(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The line used when there are neither real candles nor a readable chart screenshot: a made-up, market-like journey that
 * starts before the entry, passes exactly through the entry price and the exit price, and carries on after the exit.
 * It is NOT market data and the card says so ("Illustrative path"). Null when a price is missing.
 */
export function illustrativeLine(trade: Trade, entryPrice?: number | string, exitPrice?: number | string): TradeLine | null {
  const a = num(entryPrice ?? trade.entryPrice);
  const b = num(exitPrice ?? trade.exitPrice);
  if (a === undefined || b === undefined) return null;
  const [es, xs] = sides(trade);
  const rnd = mulberry(seedOf(`${trade.id}|${trade.ticker}|${trade.datetime}|${a}|${b}`));
  const N = 168;
  const iE = 54;
  const iX = 112;
  const U = Math.abs(b - a) > 0 ? Math.abs(b - a) : Math.max(Math.abs(a) * 0.0004, 0.5);
  const amp = U * 0.55;
  // value noise at several scales: small chop, medium swings, a few larger legs
  const octave = (wl: number, k: number) => {
    const knots = Array.from({ length: Math.ceil(N / wl) + 3 }, () => rnd() * 2 - 1);
    return (i: number) => {
      const f = i / wl;
      const j = Math.floor(f);
      const u = f - j;
      const e = (1 - Math.cos(u * Math.PI)) / 2;
      return (knots[j] * (1 - e) + knots[j + 1] * e) * k;
    };
  };
  const layers = [octave(2.3, 0.07), octave(4.2, 0.17), octave(8, 0.27), octave(17, 0.42), octave(34, 0.66), octave(70, 0.8)];
  // a few sharp one-bar pokes, like wicks that take a high or a low
  const pokes: Array<[number, number]> = [];
  for (let k = 0; k < 7; k++) {
    const at = 4 + Math.floor(rnd() * (N - 8));
    const m = (rnd() < 0.5 ? -1 : 1) * (0.45 + rnd() * 0.5);
    if (Math.abs(at - iE) > 5 && Math.abs(at - iX) > 5) pokes.push([at, m]); // the markers themselves stay on a clean bar
  }
  const noise = (i: number) => {
    let v = 0;
    for (const l of layers) v += l(i);
    for (const [at, m] of pokes) {
      const d = Math.abs(i - at);
      if (d < 2.2) v += m * 0.9 * (1 - d / 2.2);
    }
    return v * amp;
  };
  const nE = noise(iE);
  const nX = noise(iX);
  const preSign = rnd() < 0.5 ? -1 : 1;
  const postSign = rnd() < 0.5 ? -1 : 1;
  const smooth = (u: number) => u * u * (3 - 2 * u);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < N; i++) {
    let p: number;
    if (i <= iE) {
      p = a + (noise(i) - nE) + preSign * U * 0.6 * smooth((iE - i) / iE);
    } else if (i <= iX) {
      const u = (i - iE) / (iX - iE);
      const blend = 0.65 * u + 0.35 * smooth(u);
      p = a + (noise(i) - nE) - (nX - nE) * u + (b - a) * blend; // a bridge: noise is pulled back to zero at the exit
    } else {
      p = b + (noise(i) - nX) * 0.9 + postSign * U * 0.45 * smooth((i - iX) / (N - 1 - iX));
    }
    pts.push([i * MIN, p]);
  }
  pts[iE][1] = a;
  pts[iX][1] = b;
  return {
    kind: "illustrative",
    pts,
    entry: { t: iE * MIN, price: a, side: es },
    exit: { t: iX * MIN, price: b, side: xs },
  };
}

/** Make sure the two markers are vertices of the line, so a smooth curve through the vertices passes exactly through them. */
export function withMarks(pts: Array<[number, number]>, entry: LineMark, exit: LineMark): Array<[number, number]> {
  const out = pts.slice();
  for (const m of [entry, exit]) {
    let i = 0;
    while (i < out.length && out[i][0] < m.t) i++;
    if (i < out.length && Math.abs(out[i][0] - m.t) < 1) out[i] = [out[i][0], m.price];
    else out.splice(i, 0, [m.t, m.price]);
  }
  return out;
}

/** Keep the shape (every extreme) but at most ~`max` points. */
function thin(pts: Array<[number, number]>, max: number): Array<[number, number]> {
  if (pts.length <= max) return pts;
  const k = pts.length / max;
  const out: Array<[number, number]> = [];
  for (let b = 0; b < max; b++) {
    const lo = Math.floor(b * k);
    const hi = Math.max(lo + 1, Math.floor((b + 1) * k));
    let mn = lo;
    let mx = lo;
    for (let i = lo; i < hi && i < pts.length; i++) {
      if (pts[i][1] < pts[mn][1]) mn = i;
      if (pts[i][1] > pts[mx][1]) mx = i;
    }
    // keep time order inside the bucket
    for (const i of mn < mx ? [mn, mx] : mn > mx ? [mx, mn] : [mn]) out.push(pts[i]);
  }
  return out;
}

const cacheUrl = (symbol: string, from: string, days: number) => `${location.origin}/__bars/${symbol}/m/${from}/${days}`;

export async function fetchCsv(symbol: string, from: string, days: number, token: string | undefined): Promise<string | null> {
  let store: Cache | null = null;
  const ck = cacheUrl(symbol, from, days);
  try {
    store = typeof caches !== "undefined" ? await caches.open("essence-bars-v1") : null;
    const hit = store ? await store.match(ck) : undefined;
    if (hit) return await hit.text();
  } catch {
    /* no browser cache here: carry on */
  }
  try {
    const res = await fetch("/api/bars", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ symbol, from, days }),
    });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("text/csv")) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    const text = await res.text();
    const settled = Date.parse(`${from}T00:00:00Z`) + days * DAY < Date.now() - 4 * DAY;
    if (store && settled) store.put(ck, new Response(text, { headers: { "Content-Type": "text/csv" } })).catch(() => {});
    return text;
  } catch {
    return null;
  }
}

/**
 * Real candles around the trade, or null (then the caller uses `illustrativeLine`).
 * Needs the trade's day, entry time and exit time (Eastern wall-clock, as logged) and a supported futures root.
 */
/** Recent 1-minute candles (the backtester's own live source, ~a month back): `range` is its 5d / 2w / 4w window. */
export type RecentBars = (symbol: string, range: "5d" | "2w" | "4w") => Promise<Bar[] | null>;

export async function loadMarketLine(
  trade: Trade,
  token: string | undefined,
  entryPrice?: number | string,
  exitPrice?: number | string,
  recent?: RecentBars,
): Promise<TradeLine | null> {
  const symbol0 = lineSymbol(trade.ticker);
  const day = /^\d{4}-\d{2}-\d{2}/.exec(trade.datetime ?? "")?.[0];
  const a = toMinutes(trade.entryTime);
  const b = toMinutes(trade.exitTime);
  if (!symbol0 || !day || a === null || b === null) return null;
  const dayMs = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(dayMs)) return null;
  // Databento serves history up to ~2 days ago (a request needs a full day after the trade's day); the last days of
  // 1-minute candles come from the backtester's live source instead.
  const old = dayMs <= Date.now() - 3 * DAY;
  const symbol = day < MICRO_START && MICRO_TWIN[symbol0] ? MICRO_TWIN[symbol0] : symbol0;
  if (old && !databentoSymbol(symbol)) return null;

  const [h1, m1] = [Math.floor(a / 60), a % 60];
  const entryT = etToUtc(day, h1, m1);
  let diff = b - a;
  if (diff < 0) diff += 24 * 60; // crossed midnight
  const exitT = entryT + diff * MIN;
  const pad = Math.min(120 * MIN, Math.max(12 * MIN, Math.round((exitT - entryT) * 0.6)));
  const t0 = entryT - pad;
  const t1 = exitT + pad;

  const inWindow = (all: Bar[]) => all.filter((x) => x.t + MIN > t0 && x.t < t1);
  let bars: Bar[] = [];
  if (old) {
    try {
      bars = inWindow((await libraryBars(symbol, t0, t1)) ?? []);
    } catch {
      /* the uploaded files are unreadable here: try the other sources */
    }
  }
  if (old && bars.length < 6) {
    const csv = await fetchCsv(symbol, day, 3, token);
    if (csv) bars = inWindow(csvToBars(csv, 1));
  }
  if (bars.length < 6 && recent) {
    const age = Date.now() - entryT;
    const range = age < 4.5 * DAY ? "5d" : age < 13 * DAY ? "2w" : age < 27 * DAY ? "4w" : null;
    if (range) {
      const got = await recent(symbol0, range).catch(() => null);
      if (got) bars = inWindow(got);
    }
  }
  if (bars.length < 6) return null;

  const at = (t: number) => bars.find((x) => t >= x.t && t < x.t + MIN) ?? bars.reduce((best, x) => (Math.abs(x.t - t) < Math.abs(best.t - t) ? x : best), bars[0]);
  const eb = at(entryT);
  const xb = at(exitT);
  const ep = num(entryPrice ?? trade.entryPrice);
  const xp = num(exitPrice ?? trade.exitPrice);
  // The logged prices must sit on the real candles (the continuous contract differs a little from a given expiry, hence
  // the tolerance). If they do not, these candles are not this trade's market, so they are not shown.
  const tol = (p: number) => p * 0.001;
  if (ep !== undefined && (ep < eb.l - tol(ep) || ep > eb.h + tol(ep))) return null;
  if (xp !== undefined && (xp < xb.l - tol(xp) || xp > xb.h + tol(xp))) return null;

  const [es, xs] = sides(trade);
  // Every bar is walked open → first extreme → second extreme → close (an up bar dips to its low before its high, a down bar
  // pokes its high first), so each wick that took a high or a low is on the line, not just the closes.
  const raw: Array<[number, number]> = [[bars[0].t, bars[0].o]];
  for (const x of bars) {
    const up = x.c >= x.o;
    raw.push([x.t + MIN * 0.25, up ? x.l : x.h]);
    raw.push([x.t + MIN * 0.7, up ? x.h : x.l]);
    raw.push([x.t + MIN, x.c]);
  }
  const base = thin(raw, 520);
  // The markers sit ON the line (time from the log, height from the line at that moment); the logged prices stay on the card.
  const snap = (t: number) => interp(base, t);
  const entry: LineMark = { t: entryT, price: snap(entryT), side: es, fill: ep ?? snap(entryT) };
  const exit: LineMark = { t: exitT, price: snap(exitT), side: xs, fill: xp ?? snap(exitT) };
  return { kind: "market", pts: withMarks(base, entry, exit), entry, exit };
}

/* ───────────────────────── geometry shared by the DOM card and the canvas export ───────────────────────── */

export interface LineGeom {
  pts: Array<[number, number]>;
  entry: { x: number; y: number; f: number; side: "B" | "S" };
  exit: { x: number; y: number; f: number; side: "B" | "S" };
  x0: number;
  x1: number;
}

/**
 * A smooth curve through every vertex that never overshoots them (monotone cubic, Fritsch–Carlson): corners are rounded,
 * but each high and each low stays exactly where it is, so a swept high still reaches its height.
 */
export function smoothCurve(p: Array<[number, number]>): Array<[number, number]> {
  const n = p.length;
  if (n < 3) return p;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(p[i + 1][0] - p[i][0], 1e-6);
    m[i] = (p[i + 1][1] - p[i][1]) / dx[i];
  }
  const t: number[] = new Array(n);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (2 * m[i - 1] * m[i]) / (m[i - 1] + m[i]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const h = Math.hypot(a, b);
    if (h > 3) { t[i] = (3 * a * m[i]) / h; t[i + 1] = (3 * b * m[i]) / h; }
  }
  const out: Array<[number, number]> = [p[0]];
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = p[i];
    const [x1, y1] = p[i + 1];
    const steps = Math.min(8, Math.max(1, Math.ceil(dx[i] / 2.5)));
    for (let k = 1; k <= steps; k++) {
      const u = k / steps;
      const u2 = u * u;
      const u3 = u2 * u;
      const y = (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * dx[i] * t[i] + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * dx[i] * t[i + 1];
      out.push([x0 + (x1 - x0) * u, y]);
    }
  }
  return out;
}

/**
 * Organic curve through the swings of a noisy path: keep the turning points (every swept high / low above a small
 * amplitude, plus the ends and the points in `keepX`), drop the pixel-level jitter between them and run a smooth,
 * non-overshooting curve through what is left. The swings stay where they are; the staircase look of a read-off chart goes.
 */
function organicCurve(p: Array<[number, number]>, keepX: number[], thr: number): Array<[number, number]> {
  const n = p.length;
  if (n < 5) return smoothCurve(p);
  const keep = new Set<number>([0, n - 1]);
  for (const kx of keepX) {
    let bi = 0;
    for (let i = 1; i < n; i++) if (Math.abs(p[i][0] - kx) < Math.abs(p[bi][0] - kx)) bi = i;
    keep.add(bi);
  }
  let pivot = 0;
  let dir = 0; // +1 = y rising on screen (price falling), -1 = y falling
  let cand = 0;
  for (let i = 1; i < n; i++) {
    const y = p[i][1];
    if (dir === 0) {
      if (Math.abs(y - p[pivot][1]) >= thr) { dir = y > p[pivot][1] ? 1 : -1; cand = i; }
    } else if (dir === 1) {
      if (y > p[cand][1]) cand = i;
      else if (p[cand][1] - y >= thr) { keep.add(cand); pivot = cand; dir = -1; cand = i; }
    } else {
      if (y < p[cand][1]) cand = i;
      else if (y - p[cand][1] >= thr) { keep.add(cand); pivot = cand; dir = 1; cand = i; }
    }
  }
  const idx = Array.from(keep).sort((x, y) => x - y);
  const ext: Array<[number, number]> = [];
  for (const i of idx) {
    // strictly increasing x for the curve: nudge a vertical move by a hair
    const last = ext[ext.length - 1];
    ext.push(last && p[i][0] <= last[0] ? [last[0] + 0.01, p[i][1]] : p[i]);
  }
  return smoothCurve(ext);
}

/** Fit the line into a w×h box, leaving `r` + a margin around it so the markers never clip. */
export function projectLine(line: TradeLine, w: number, h: number, r: number): LineGeom {
  const padX = r + 8;
  const padY = r * 2.5 + 14; // room for the pins above the highs and under the lows
  const en = snapMark(line, line.entry);
  const ex0 = snapMark(line, line.exit);
  const t0 = line.pts[0][0];
  const t1 = line.pts[line.pts.length - 1][0];
  let lo = Infinity;
  let hi = -Infinity;
  for (const [, p] of line.pts) {
    if (p < lo) lo = p;
    if (p > hi) hi = p;
  }
  lo = Math.min(lo, en.price, ex0.price);
  hi = Math.max(hi, en.price, ex0.price);
  const span = hi - lo || 1;
  const X = (t: number) => padX + ((t - t0) / (t1 - t0 || 1)) * (w - padX * 2);
  const Y = (p: number) => (hi === lo ? h / 2 : padY + (1 - (p - lo) / span) * (h - padY * 2));
  const pts = organicCurve(line.pts.map(([t, p]) => [X(t), Y(p)] as [number, number]), [X(en.t), X(ex0.t)], Math.max(1.1, h * 0.005));
  const x0 = pts[0][0];
  const x1 = pts[pts.length - 1][0];
  const f = (x: number) => (x1 - x0 ? (x - x0) / (x1 - x0) : 0);
  const ex = X(en.t);
  const xx = X(ex0.t);
  return {
    pts,
    entry: { x: ex, y: Y(en.price), f: f(ex), side: en.side },
    exit: { x: xx, y: Y(ex0.price), f: f(xx), side: ex0.side },
    x0,
    x1,
  };
}

/** The part of the polyline that has been drawn when the line is `frac` (0..1) of the way across. */
export function visiblePoints(g: LineGeom, frac: number): Array<[number, number]> {
  const f = frac <= 0 ? 0 : frac >= 1 ? 1 : frac;
  if (f >= 1) return g.pts;
  const xe = g.x0 + (g.x1 - g.x0) * f;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < g.pts.length; i++) {
    const [x, y] = g.pts[i];
    if (x <= xe) out.push([x, y]);
    else {
      const [px, py] = g.pts[i - 1] ?? [x, y];
      const k = x - px ? (xe - px) / (x - px) : 0;
      out.push([xe, py + (y - py) * k]);
      break;
    }
  }
  return out;
}

/** The part of a polyline between x = xa and x = xb (the stretch where the trade was open). */
export function clipX(pts: Array<[number, number]>, xa: number, xb: number): Array<[number, number]> {
  const lo = Math.min(xa, xb);
  const hi = Math.max(xa, xb);
  const out: Array<[number, number]> = [];
  const at = (a: [number, number], b: [number, number], x: number): [number, number] => [x, b[0] === a[0] ? b[1] : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
  for (let i = 0; i < pts.length; i++) {
    const c = pts[i];
    const prev = pts[i - 1];
    if (prev) {
      if (prev[0] < lo && c[0] > lo) out.push(at(prev, c, lo));
      if (prev[0] <= hi && c[0] > hi) {
        out.push(at(prev, c, hi));
        break;
      }
    }
    if (c[0] >= lo && c[0] <= hi) out.push(c);
  }
  return out;
}

export const pointsToPath = (p: Array<[number, number]>) => p.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

/** Colours of the two markers (fixed: green = entry, muted red = exit). */
export const MARK_COLORS = { entry: "#1db954", exit: "#e5383b", entryInk: "#04140d", exitInk: "#ffffff" } as const;

/** "#rrggbb" -> [r,g,b] */
function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** mix a colour toward white (t>0) or black (t<0); returns "rgb(r,g,b)" */
export function tint(hex: string, t: number): string {
  const [r, g, b] = hexRgb(hex);
  const to = t >= 0 ? 255 : 0;
  const k = Math.abs(t);
  const m = (c: number) => Math.round(c + (to - c) * k);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}
export function withAlpha(hex: string, a: number): string {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/**
 * Geometry of the entry / exit marker: a map pin whose tip sits exactly on the point of the line. A sell (S) hangs above the
 * point with the tip pointing down, a buy (B) sits below it with the tip pointing up, like the execution arrows a chart
 * draws over the highs and under the lows. Shared by the DOM cards (SVG) and the canvas export.
 * Units: R = radius of the pin's head; the marker radius `r` of the cards maps to R = PIN.k * r.
 */
export const PIN = {
  k: 0.7,
  /** head centre distance from the tip, in R */
  d: 2.05,
  /** the dark disc inside the head, in R */
  inner: 0.64,
} as const;

/** Where the pin's head sits relative to its tip: -1 = above (sell), +1 = below (buy) */
export const pinDir = (side: string): -1 | 1 => (side === "B" ? 1 : -1);

/** SVG path of the pin (tip at 0,0, head `dir` away), head radius R */
export function pinPath(R: number, dir: -1 | 1): string {
  // tangent points from the tip to the head circle
  const alpha = Math.acos(R / (PIN.d * R));
  const tx = R * Math.sin(alpha);
  const ty = dir * (PIN.d * R - R * Math.cos(alpha)) ;
  const sweep = dir === -1 ? 1 : 0;
  return `M 0 0 L ${-tx} ${ty} A ${R} ${R} 0 1 ${sweep} ${tx} ${ty} Z`;
}

/** The marker's anchor on the line: a buy snaps to the lowest point within a bar of its time, a sell to the highest one */
function snapMark(line: TradeLine, m: LineMark): LineMark {
  if (line.kind !== "market" || !line.pts.length) return m;
  let bi = 0;
  for (let i = 1; i < line.pts.length; i++) if (Math.abs(line.pts[i][0] - m.t) < Math.abs(line.pts[bi][0] - m.t)) bi = i;
  let best = bi;
  for (let i = Math.max(0, bi - 4); i <= Math.min(line.pts.length - 1, bi + 4); i++) {
    if (m.side === "B" ? line.pts[i][1] < line.pts[best][1] : line.pts[i][1] > line.pts[best][1]) best = i;
  }
  return { ...m, t: line.pts[best][0], price: line.pts[best][1] };
}


/** Drawing schedule shared by both renderers: when the line draws and when each marker lands (card progress 0..1). */
export const LINE_START = 0.05;
export const LINE_END = 0.5;
/** Where along the line (0..1) the entry and the exit sit: the draw slows down between them. */
export function lineWarp(line: TradeLine | null | undefined): [number, number] | undefined {
  if (!line) return undefined;
  const t0 = line.pts[0][0];
  const t1 = line.pts[line.pts.length - 1][0];
  if (!(t1 > t0)) return undefined;
  const c = (t: number) => Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
  return [c(line.entry.t), c(line.exit.t)];
}

const WARP_N = 240;
const warpTables = new Map<string, Float64Array>();
/** Cumulative (normalised) time to reach each x step: quick before the entry, slow while the trade is open, quick after. */
function warpTable(fe: number, fx: number): Float64Array {
  const key = `${fe.toFixed(3)}|${fx.toFixed(3)}`;
  const hit = warpTables.get(key);
  if (hit) return hit;
  const FAST = 1;
  const SLOW = 0.3;
  const w = 0.03;
  const sm = (x: number, lo: number, hi: number) => {
    const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  };
  const T = new Float64Array(WARP_N + 1);
  for (let i = 1; i <= WARP_N; i++) {
    const x = (i - 0.5) / WARP_N;
    const slow = sm(x, fe - w, fe + w) - sm(x, fx - w, fx + w);
    const speed = FAST - (FAST - SLOW) * Math.min(1, Math.max(0, slow));
    T[i] = T[i - 1] + 1 / WARP_N / speed;
  }
  for (let i = 0; i <= WARP_N; i++) T[i] /= T[WARP_N];
  warpTables.set(key, T);
  return T;
}

/** How far along the line (0..1) the drawing is at card progress `p`. With `warp` the pace changes around the trade. */
export const lineFrac = (p: number, a = LINE_START, b = LINE_END, warp?: [number, number]) => {
  const u = Math.min(1, Math.max(0, (p - a) / (b - a)));
  if (!warp) return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; // ease in-out
  const T = warpTable(warp[0], warp[1]);
  let lo = 0;
  let hi = WARP_N;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (T[mid] <= u) lo = mid;
    else hi = mid;
  }
  const span = T[hi] - T[lo] || 1;
  return (lo + (u - T[lo]) / span) / WARP_N;
};
/** 0..1 pop of a marker, starting the moment the drawing line reaches its x fraction `at`. */
export const markPop = (p: number, at: number, a = LINE_START, b = LINE_END, warp?: [number, number]) => {
  const f = Math.min(1, Math.max(0, at));
  let t: number;
  if (warp) {
    const T = warpTable(warp[0], warp[1]);
    const i = f * WARP_N;
    const lo = Math.floor(i);
    t = lo >= WARP_N ? 1 : T[lo] + (T[lo + 1] - T[lo]) * (i - lo);
  } else t = f < 0.5 ? Math.sqrt(f / 2) : 1 - Math.sqrt((1 - f) / 2); // inverse of the ease in lineFrac
  const pAt = a + t * (b - a);
  const u = Math.min(1, Math.max(0, (p - pAt) / 0.07));
  return 1 - Math.pow(1 - u, 3);
};

/** Price on the line at time `t` (linear between samples). */
function interp(pts: Array<[number, number]>, t: number): number {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const [t0, p0] = pts[i - 1];
      const [t1, p1] = pts[i];
      return t1 === t0 ? p1 : p0 + ((p1 - p0) * (t - t0)) / (t1 - t0);
    }
  }
  return pts[pts.length - 1][1];
}
const priceAt = (line: TradeLine, t: number) => interp(line.pts, t);

/**
 * The trade's running result at the moment the drawing line is `frac` (0..1) across: 0 before the entry marker,
 * the position's mark-to-market on the real line in between (scaled so that it lands exactly on the real result at the
 * exit), and the final result after the exit.
 */
export function liveResult(line: TradeLine | null | undefined, frac: number, returned: number, long: boolean): number {
  if (!line) return returned * frac;
  const t0 = line.pts[0][0];
  const t1 = line.pts[line.pts.length - 1][0];
  const t = t0 + Math.min(1, Math.max(0, frac)) * (t1 - t0);
  if (t < line.entry.t) return 0;
  if (t >= line.exit.t) return returned;
  const dir = long ? 1 : -1;
  const span = line.exit.t - line.entry.t;
  const u = span > 0 ? (t - line.entry.t) / span : 1;
  const den = ((line.exit.fill ?? line.exit.price) - (line.entry.fill ?? line.entry.price)) * dir;
  if (Math.abs(den) < 1e-9) return returned * u;
  // running result on the real line, anchored on the line's own entry level and eased so it lands exactly on the real result at the exit
  const k = returned / den;
  const raw = (x: number) => k * (priceAt(line, x) - priceAt(line, line.entry.t)) * dir;
  const v = raw(t) + (returned - raw(line.exit.t)) * u;
  const bound = Math.abs(returned) * 8 + 1;
  return Math.min(bound, Math.max(-bound, v)) || 0;
}

/** $1,234.50 with the sign the recap shows ("+" for gains, "-" for losses, none at zero). */
export function fmtRecap(v: number): string {
  const r = Math.round(v * 100) / 100;
  const abs = Math.abs(r).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${r > 0 ? "+" : r < 0 ? "-" : ""}$${abs}`;
}
