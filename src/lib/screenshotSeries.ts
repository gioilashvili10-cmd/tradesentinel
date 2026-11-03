/**
 * Turns a journal chart screenshot into what the share card animates: a price line (candles traced from the picture,
 * prices calibrated from the axis labels the AI read) and the buy / sell executions drawn on it.
 */
import { calibrate, extractCandles, type PxCandle } from "./chartVision";
import type { ChartRead } from "./chartRead.functions";
import type { Bar, Exec } from "./priceSeries";
import type { Trade } from "./trades";

const MAX_SIDE = 1600;

export interface Shot {
  img: ImageData;
  width: number;
  height: number;
  /** the same (possibly downscaled) picture as JPEG, for the AI */
  b64: string;
}

/** Decode a data/blob URL, shrink to at most 1600px, and hand back its pixels. */
export async function loadShot(src: string): Promise<Shot> {
  const im = new Image();
  im.crossOrigin = "anonymous";
  await new Promise<void>((res, rej) => {
    im.onload = () => res();
    im.onerror = () => rej(new Error("Couldn't open the screenshot."));
    im.src = src;
  });
  const k = Math.min(1, MAX_SIDE / Math.max(im.naturalWidth, im.naturalHeight));
  const w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(im, 0, 0, w, h);
  return { img: ctx.getImageData(0, 0, w, h), width: w, height: h, b64: c.toDataURL("image/jpeg", 0.92).split(",")[1] };
}

const hhmm = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
const toMin = (s: string | null | undefined): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(s ?? "");
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
};
const SIZES = [1, 2, 3, 5, 10, 15, 30, 60, 240];

/**
 * Sanity check for a traced series. Real prices wander; a perfectly regular up-down-up-down saw (what a misread picture
 * produces) has returns that flip sign every candle. Returns false for such garbage.
 */
export function looksLikePrice(bars: Bar[]): boolean {
  if (bars.length < 12) return false;
  const r: number[] = [];
  for (let i = 1; i < bars.length; i++) r.push(bars[i].c - bars[i - 1].c);
  let num = 0, den = 0;
  for (let i = 0; i + 1 < r.length; i++) num += r[i] * r[i + 1];
  for (const v of r) den += v * v;
  if (den === 0) return false;
  const ac = num / den;
  if (!Number.isFinite(ac) || ac <= -0.6) return false;
  // continuity: a real candle opens about where the previous one closed — a misread picture jumps around
  const med = (v: number[]) => v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)];
  const gaps: number[] = [], ranges: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    gaps.push(Math.abs(bars[i].o - bars[i - 1].c));
    ranges.push(bars[i].h - bars[i].l);
  }
  const mr = med(ranges);
  if (mr > 0 && med(gaps) > mr * 0.9) return false;
  // and no candle may be absurdly tall next to the others
  const tall = ranges.filter((x) => x > Math.max(mr * 8, 1e-9)).length;
  if (tall > bars.length * 0.02) return false;
  // a close almost never jumps more than a few candle-heights; a misread picture does it all the time
  const big = r.filter((v) => Math.abs(v) > 4 * Math.max(mr, 1e-9)).length / r.length;
  return big < 0.08;
}

export interface Tile {
  b64: string;
  w: number;
  h: number;
  /** tile origin in the shot's pixels and the magnification used */
  x0: number;
  y0: number;
  k: number;
}

/**
 * Zoomed crops of the chart area for a second, closer look at the small execution markers: the candle area is cut into
 * overlapping pieces, each enlarged (up to 3x) so a 10 px arrow becomes readable.
 */
export function zoomTiles(shot: Shot): Tile[] {
  const r = extractCandles(shot.img);
  if (!r) return [];
  const x0 = Math.max(0, Math.floor(r.plot.x0 - 24)), x1 = Math.min(shot.width, Math.ceil(r.plot.x1 + 24));
  const y0 = Math.max(0, Math.floor(r.plot.y0 - 50)), y1 = Math.min(shot.height, Math.ceil(r.plot.y1 + 50));
  const full = document.createElement("canvas");
  full.width = shot.width;
  full.height = shot.height;
  full.getContext("2d")!.putImageData(shot.img, 0, 0);
  const n = Math.max(1, Math.min(4, Math.round((x1 - x0) / 420)));
  const step = (x1 - x0) / n;
  const out: Tile[] = [];
  for (let i = 0; i < n; i++) {
    const tx0 = Math.max(x0, Math.round(x0 + i * step - step * 0.15)), tx1 = Math.min(x1, Math.round(x0 + (i + 1) * step + step * 0.15));
    const w = tx1 - tx0, h = y1 - y0;
    if (w < 60 || h < 60) continue;
    const k = Math.min(3, 1400 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.max(100, Math.round(w * k));
    c.height = Math.max(100, Math.round(h * k));
    const cx = c.getContext("2d")!;
    cx.imageSmoothingQuality = "high";
    cx.drawImage(full, tx0, y0, w, h, 0, 0, c.width, c.height);
    out.push({ b64: c.toDataURL("image/jpeg", 0.92).split(",")[1], w: c.width, h: c.height, x0: tx0, y0, k: c.width / w });
  }
  return out;
}

/** Markers read from the zoomed tiles → shot pixels, with the same marker seen in two overlapping tiles merged. */
export function mergeTileMarkers(tiles: Tile[], reads: ({ executions: ChartRead["executions"] } | null)[]): ChartRead["executions"] {
  const all: ChartRead["executions"] = [];
  reads.forEach((rd, i) => {
    const t = tiles[i];
    if (!rd || !t) return;
    for (const e of rd.executions) {
      const x = t.x0 + e.x / t.k, y = t.y0 + e.y / t.k;
      if (all.some((q) => q.side === e.side && Math.abs(q.x - x) < 8 && Math.abs(q.y - y) < 14)) continue;
      all.push({ ...e, x, y });
    }
  });
  return all;
}

export interface FromShot {
  bars: Bar[];
  interval: number;
  execs: Exec[];
  /** what the picture tells about the trade, to fill gaps in the journal entry */
  entryPrice?: number;
  exitPrice?: number;
  entryTime?: string;
  exitTime?: string;
}

export function buildFromShot(trade: Trade, shot: Shot, ai: ChartRead): FromShot | { error: string } {
  const r = extractCandles(shot.img);
  if (!r) return { error: "Couldn't find candles in this screenshot." };
  const cs = r.candles;
  // execution anchor → nearest candle
  const nearest = (x: number) => {
    let best = 0;
    for (let i = 1; i < cs.length; i++) if (Math.abs(cs[i].x - x) < Math.abs(cs[best].x - x)) best = i;
    return best;
  };
  const exs = ai.executions.filter((e) => e.x >= r.plot.x0 - 30 && e.x <= r.plot.x1 + 30);
  const byJournal = exs.length < 2 && !!trade.entryPrice && !!trade.exitPrice && toMin(trade.entryTime) !== null && toMin(trade.exitTime) !== null;
  if (exs.length < 2 && !byJournal) return { error: "I couldn't see the buy / sell markers on the chart." };

  // pixel row → price
  const pairs = ai.priceAxis.map((p) => ({ y: p.y, price: p.price }));
  let toPrice = calibrate(pairs);
  if (!toPrice) {
    const withPrice = exs.filter((e) => e.price && e.price > 0).map((e) => ({ y: e.y, price: e.price as number }));
    toPrice = calibrate(withPrice);
  }
  if (!toPrice) return { error: "Couldn't read the price scale of the chart." };

  // candle index → minutes of the day
  const pitch = (() => {
    const g = cs.slice(1).map((c, i) => c.x - cs[i].x).sort((a, b) => a - b);
    return g[Math.floor(g.length / 2)] || 1;
  })();
  let size = ai.candleMinutes && ai.candleMinutes > 0 ? ai.candleMinutes : 0;
  let minAt: (x: number) => number;
  const tx = ai.timeAxis.map((t) => ({ x: t.x, m: toMin(t.time) })).filter((t): t is { x: number; m: number } => t.m !== null).sort((a, b) => a.x - b.x);
  for (let i = 1; i < tx.length; i++) while (tx[i].m < tx[i - 1].m) tx[i].m += 1440; // past midnight
  if (tx.length >= 2 && tx[tx.length - 1].x > tx[0].x) {
    // piecewise between the clock labels (the chart skips closed hours and weekends, so one global slope would drift)
    const seg = (x: number) => {
      let i = 0;
      while (i < tx.length - 2 && x > tx[i + 1].x) i++;
      return i;
    };
    const perPxAt = (i: number) => (tx[i + 1].m - tx[i].m) / Math.max(1, tx[i + 1].x - tx[i].x);
    if (!size) {
      const mid = perPxAt(seg(cs[Math.floor(cs.length / 2)].x));
      size = SIZES.reduce((b, v) => (Math.abs(v - pitch * mid) < Math.abs(b - pitch * mid) ? v : b), 1);
    }
    minAt = (x) => {
      const i = seg(x);
      return tx[i].m + (x - tx[i].x) * perPxAt(i);
    };
  } else {
    size = size || 1;
    if (!exs.length) return { error: "I couldn't read the time axis of this chart." };
    const firstT = toMin(exs[0].time) ?? toMin(trade.entryTime) ?? (() => { const d = new Date(trade.datetime); return d.getHours() * 60 + d.getMinutes(); })();
    const x0 = exs[0].x;
    minAt = (x) => firstT + ((x - x0) / pitch) * size;
  }
  // the trade's own day carries the executions: the chart's earlier days go before it
  const tradeDay = new Date(trade.datetime);
  tradeDay.setHours(0, 0, 0, 0);
  const tradeDay0 = tradeDay.getTime();
  const refX = exs.length ? exs[0].x : cs[cs.length - 1].x;
  const day0 = tradeDay0 - Math.floor(minAt(refX) / 1440) * 86_400_000;
  const bars: Bar[] = cs.map((c: PxCandle) => {
    const m = Math.round(minAt(c.x) / size) * size;
    const o = toPrice!(c.up ? c.bot : c.top), cl = toPrice!(c.up ? c.top : c.bot);
    return { t: day0 + m * 60_000, o, h: toPrice!(c.hi), l: toPrice!(c.lo), c: cl };
  });
  // strictly increasing times (rounding can collide when candles are very dense)
  for (let i = 1; i < bars.length; i++) if (bars[i].t <= bars[i - 1].t) bars[i].t = bars[i - 1].t + size * 60_000;

  const qtyDefault = trade.quantity && trade.quantity > 0 ? trade.quantity : 1;
  if (byJournal) {
    // no markers drawn: place the journal's own entry / exit on the candles of those times
    const at = (hm: string | undefined) => {
      const m = toMin(hm);
      if (m === null) return -1;
      let best = -1, bd = Infinity;
      bars.forEach((b, i) => { const d = Math.abs(b.t - (tradeDay0 + m * 60_000)); if (d < bd) { bd = d; best = i; } });
      return bd <= Math.max(size, 5) * 60_000 * 2 ? best : -1;
    };
    let ie = at(trade.entryTime), ix = at(trade.exitTime);
    if (ie < 0 || ix < 0 || ie >= ix) {
      // the clock didn't line up (other time zone / not on screen): find the candles by price instead — the trade is
      // normally at the right end of its own screenshot, so take the last candle that touched the exit, and the last one
      // before it that touched the entry
      const ep = trade.entryPrice as number, xp = trade.exitPrice as number;
      const tol = Math.max(...bars.map((b) => b.h)) * 0 + (Math.max(...bars.map((b) => b.h)) - Math.min(...bars.map((b) => b.l))) * 0.004;
      const hit = (b: Bar, p: number) => p >= b.l - tol && p <= b.h + tol;
      ix = -1;
      for (let i = bars.length - 1; i >= 0; i--) if (hit(bars[i], xp)) { ix = i; break; }
      ie = -1;
      if (ix > 0) for (let i = ix - 1; i >= 0; i--) if (hit(bars[i], ep)) { ie = i; break; }
      if (ie < 0 || ix < 0) return { error: "I couldn't find your entry and exit on this chart." };
    }
    const long = (trade.direction ?? "Long") !== "Short";
    const mk = (id: string, side: "B" | "S", price: number, i: number): Exec => ({ id, side, price, time: hhmm((bars[i].t - tradeDay0) / 60_000), qty: qtyDefault });
    const ex2 = [mk("s0", long ? "B" : "S", trade.entryPrice as number, ie), mk("s1", long ? "S" : "B", trade.exitPrice as number, ix)];
    if (!looksLikePrice(bars)) return { error: "This screenshot doesn't look like a normal candle chart I can trace." };
    return { bars, interval: size * 60_000, execs: ex2 };
  }
  const execs: Exec[] = exs
    .map((e) => {
      const i = nearest(e.x);
      const b = bars[i];
      let p = e.price && e.price > 0 ? e.price : toPrice!(e.y);
      const span = Math.max(b.h - b.l, 1e-9);
      if (p < b.l - span * 3 || p > b.h + span * 3) p = Math.min(b.h, Math.max(b.l, toPrice!(e.y)));
      return { x: e.x, side: e.side, price: p, qty: e.qty && e.qty > 0 ? e.qty : qtyDefault, t: b.t };
    })
    .sort((a, b) => a.t - b.t)
    .map((e, k): Exec => ({ id: `s${k}`, side: e.side, price: Math.round(e.price * 1e4) / 1e4, time: hhmm((e.t - tradeDay0) / 60_000), qty: e.qty }));
  if (!looksLikePrice(bars)) return { error: "This screenshot doesn't look like a normal candle chart I can trace." };
  const first = execs[0], last = execs[execs.length - 1];
  return { bars, interval: size * 60_000, execs, entryPrice: first.price, exitPrice: last.price, entryTime: first.time, exitTime: last.time };
}
