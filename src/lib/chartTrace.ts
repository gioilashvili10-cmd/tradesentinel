/**
 * Reads the trader's own chart screenshot (a TradingView-style candlestick chart) and rebuilds the price journey of the
 * trade from it, so the share card's thin line follows what the chart really did: every swing, every wick that took a
 * high or a low.
 *
 * Nothing is invented. The pixels are measured: each candle's high, low and body come from the picture, the up/down
 * colour of the body decides the order the candle visited its extremes, and the buy / sell execution arrows the chart
 * draws on the entry and exit bars place the B and S markers. If the picture cannot be read with confidence (no
 * candles, no arrows, arrows that contradict the logged direction) the result is null and the card falls back to its
 * labelled illustrative line.
 */
import type { LineMark, TradeLine } from "@/lib/tradeLine";
import type { Trade } from "@/lib/trades";

export interface ImgData {
  data: Uint8ClampedArray | ArrayLike<number>;
  width: number;
  height: number;
}

export interface Candle {
  /** pixel x of the wick */
  x: number;
  /** pixel y (downwards) of the high, the low and the body edges */
  hi: number;
  lo: number;
  bodyTop: number;
  bodyBot: number;
  /** true = closed up, false = closed down, null = could not tell */
  up: boolean | null;
}

export interface Arrow {
  /** pixel x of the centre */
  x: number;
  /** pixel y of the arrow's tip (the side that touches the bar) */
  tip: number;
}

export interface ChartRead {
  width: number;
  height: number;
  pitch: number;
  candles: Candle[];
  /** blue up-arrows (buys) and red down-arrows (sells), left to right */
  buys: Arrow[];
  sells: Arrow[];
}

const FG_DIST = 34;

const isBlue = (r: number, g: number, b: number) => b >= 130 && b - r >= 70 && b - g >= 40;
const isRed = (r: number, g: number, b: number) => r >= 170 && r - g >= 85 && r - b >= 55;

/** Pixel analysis only (no DOM), so it can run anywhere and be tested. */
export function readChart(img: ImgData): ChartRead | null {
  const { width: W, height: H } = img;
  const d = img.data;
  if (W < 200 || H < 120) return null;

  // ── the background colour: the most common exact colour
  const hist = new Map<number, number>();
  for (let i = 0; i < W * H; i += 3) {
    const k = (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2];
    hist.set(k, (hist.get(k) ?? 0) + 1);
  }
  let bgKey = 0;
  let bgN = -1;
  for (const [k, n] of hist) if (n > bgN) { bgN = n; bgKey = k; }
  const bgR = (bgKey >> 16) & 255;
  const bgG = (bgKey >> 8) & 255;
  const bgB = bgKey & 255;

  const fg = new Uint8Array(W * H);
  const colour = new Uint8Array(W * H); // 1 = blue-ish, 2 = red-ish (execution arrow candidates)
  // Background colours: the chart itself plus every big flat area on it (position boxes, shaded zones). A colour is
  // "background" when it covers a real share of the picture AND most of its pixels sit in flat patches. Candle colours cover
  // thin strokes, so they never qualify, however many there are.
  const same = (i: number, j: number) =>
    Math.abs(d[i] - d[j]) <= 10 && Math.abs(d[i + 1] - d[j + 1]) <= 10 && Math.abs(d[i + 2] - d[j + 2]) <= 10;
  const bins = new Map<number, { n: number; flat: number; r: number; g: number; b: number }>();
  for (let y = 2; y < H - 2; y++)
    for (let x = 2; x < W - 2; x++) {
      const i = (y * W + x) * 4;
      const key = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      let e = bins.get(key);
      if (!e) { e = { n: 0, flat: 0, r: 0, g: 0, b: 0 }; bins.set(key, e); }
      e.n++;
      e.r += d[i]; e.g += d[i + 1]; e.b += d[i + 2];
      if (same(i, i - 8) && same(i, i + 8) && same(i, i - W * 8) && same(i, i + W * 8)) e.flat++;
    }
  const bgs: Array<[number, number, number]> = [];
  for (const e of bins.values())
    if (e.n >= W * H * 0.004 && e.flat >= e.n * 0.6) bgs.push([e.r / e.n, e.g / e.n, e.b / e.n]);
  if (!bgs.length) bgs.push([bgR, bgG, bgB]);
  for (let i = 0; i < W * H; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    if (isBlue(r, g, b)) colour[i] = 1;
    else if (isRed(r, g, b)) colour[i] = 2;
    let dist = 1e9;
    for (const [br, bg, bb] of bgs) dist = Math.min(dist, Math.max(Math.abs(r - br), Math.abs(g - bg), Math.abs(b - bb)));
    if (dist >= FG_DIST) fg[i] = 1;
  }

  // ── execution arrows: small, hollow-ish blobs of blue (buy) and red (sell). Candle bodies are solid, so they fail the fill test.
  const near = new Uint8Array(W * H); // colour mask dilated by 2px so the white inner edge of an arrow does not split it
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (colour[y * W + x]) {
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && xx < W && yy >= 0 && yy < H) near[yy * W + xx] = colour[y * W + x];
          }
      }
  const seen = new Uint8Array(W * H);
  const buys: Arrow[] = [];
  const sells: Arrow[] = [];
  const claimed: Array<[number, number, number, number]> = [];
  let blobs = 0;
  const stack: number[] = [];
  for (let s = 0; s < W * H; s++) {
    if (!near[s] || seen[s]) continue;
    const kind = near[s];
    let minx = W, maxx = 0, miny = H, maxy = 0, area = 0, cnt = 0;
    stack.length = 0;
    stack.push(s);
    seen[s] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      const px = p % W, py = (p / W) | 0;
      cnt++;
      if (colour[p] === kind) {
        area++;
        if (px < minx) minx = px;
        if (px > maxx) maxx = px;
        if (py < miny) miny = py;
        if (py > maxy) maxy = py;
      }
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = px + dx, yy = py + dy;
          if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
          const q = yy * W + xx;
          if (near[q] === kind && !seen[q]) { seen[q] = 1; stack.push(q); }
        }
    }
    if (area < 12) continue;
    blobs++;
    const w = maxx - minx + 1;
    const h = maxy - miny + 1;
    const fill = area / (w * h);
    if (w < 6 || w > 28 || h < 8 || h > 36 || fill > 0.82 || w / h < 0.4 || w / h > 1.4) continue;
    claimed.push([minx - 1, maxx + 1, miny - 1, maxy + 1]);
    const a: Arrow = { x: (minx + maxx) / 2, tip: kind === 1 ? miny : maxy };
    (kind === 1 ? buys : sells).push(a);
  }
  // a chart whose own candles are red or blue produces dozens of blobs: then the arrows cannot be told apart
  const arrowsOk = blobs <= 40 && buys.length <= 6 && sells.length <= 6;
  if (!arrowsOk) { buys.length = 0; sells.length = 0; }
  buys.sort((a, b) => a.x - b.x);
  sells.sort((a, b) => a.x - b.x);
  if (arrowsOk) {
    // the arrows are not part of any candle
    // (the whole icon box, its pale outline included, is cleared: the outline would otherwise glue the bars around it together)
    for (const [x0, x1, y0, y1] of claimed)
      for (let y = Math.max(0, y0 - 1); y <= Math.min(H - 1, y1 + 1); y++)
        for (let x = Math.max(0, x0 - 1); x <= Math.min(W - 1, x1 + 1); x++) fg[y * W + x] = 0;
  }

  // ── drawn lines are not candles: drop long horizontal runs (levels, trend lines) and long vertical ones (v-lines, crosshair)
  // The axes are the long lines under and beside the plot: everything past them is labels, not candles.
  const longRun = Math.max(36, Math.round(W * 0.03));
  let axisY = H;
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      if (!fg[y * W + x]) { x++; continue; }
      let e = x;
      while (e < W && fg[y * W + e]) e++;
      if (e - x >= longRun) {
        for (let k = x; k < e; k++) fg[y * W + k] = 0;
        if (e - x >= W * 0.6 && y > H * 0.7 && y < axisY) axisY = y;
      }
      x = e;
    }
  }
  // A screenshot with a dark frame round the chart often has its axis line in the frame colour, which counts as background
  // above and so was never seen as a line: find it as the first row under the plot that is entirely frame colour.
  if (axisY === H) {
    const near = (i: number, j: number) => Math.abs(d[i] - d[j]) <= 10 && Math.abs(d[i + 1] - d[j + 1]) <= 10 && Math.abs(d[i + 2] - d[j + 2]) <= 10;
    const frameShare = (y: number) => {
      let n = 0;
      for (let x = 0; x < W; x++) if (near((y * W + x) * 4, 0)) n++;
      return n / W;
    };
    for (let y = Math.max(1, Math.round(H * 0.7)); y < H; y++) {
      if (frameShare(y) >= 0.85 && frameShare(y - 1) <= 0.2) { axisY = y; break; }
    }
  }
  const tallRun = Math.round(H * 0.8);
  const tallXs: number[] = [];
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H) {
      if (!fg[y * W + x]) { y++; continue; }
      let e = y;
      while (e < H && fg[e * W + x]) e++;
      if (e - y >= tallRun) {
        for (let k = y; k < e; k++) fg[k * W + x] = 0;
        tallXs.push(x);
      }
      y = e;
    }
  }
  // The pane the trade is in: with two charts open side by side (the second symbol, a second timeframe) the bars of the
  // other pane must not be read. The long vertical lines are the pane borders and price axes, so the pane runs from the
  // nearest one left of the execution arrows to the nearest one right of them. Without arrows: the right axis as before.
  let axisX = W;
  let paneL = 0;
  const arrows = [...buys, ...sells];
  if (arrows.length) {
    const ax0 = Math.min(...arrows.map((a) => a.x));
    const ax1 = Math.max(...arrows.map((a) => a.x));
    for (const x of tallXs) {
      if (x > ax1 + 3) { axisX = x; break; }
    }
    for (let i = tallXs.length - 1; i >= 0; i--) {
      if (tallXs[i] < ax0 - 3 && ax0 - tallXs[i] >= W * 0.1) { paneL = tallXs[i] + 1; break; }
    }
  } else {
    for (const x of tallXs) if (x > W * 0.6) { axisX = x; break; }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (y >= axisY || x >= axisX || x < paneL) fg[y * W + x] = 0;

  // ── per column: the longest vertical run (a candle is at least 3 px tall; thin diagonal lines are not)
  const top = new Int32Array(W).fill(-1);
  const bot = new Int32Array(W).fill(-1);
  for (let x = 0; x < W; x++) {
    let best = 0;
    let y = 0;
    while (y < H) {
      if (!fg[y * W + x]) { y++; continue; }
      let e = y;
      while (e < H && fg[e * W + x]) e++;
      if (e - y > best) { best = e - y; top[x] = y; bot[x] = e - 1; }
      y = e;
    }
    if (best < 3) { top[x] = -1; bot[x] = -1; }
  }

  // ── columns → candles
  // First the bar spacing, from the narrow, isolated groups of columns (a lone wick is 1-3 px wide).
  const narrow: number[] = [];
  for (let x = 0; x < W; ) {
    if (top[x] < 0) { x++; continue; }
    let e = x;
    let best = x;
    while (e < W && top[e] >= 0) { if (bot[e] - top[e] > bot[best] - top[best]) best = e; e++; }
    if (e - x <= 3) narrow.push(best);
    x = e;
  }
  const spacing: number[] = [];
  for (let i = 1; i < narrow.length; i++) {
    const dx = narrow[i] - narrow[i - 1];
    if (dx >= 3 && dx <= 90) spacing.push(dx);
  }
  if (spacing.length < 5) return null;
  spacing.sort((p, q) => p - q);
  const pitch = spacing[Math.floor(spacing.length / 2)];

  // Then one candle per tall column: the wick is the longest column of its bar, so every column within a bar's width of a
  // taller one belongs to that bar's body. This keeps neighbouring bars apart even where something drawn across them
  // (a box edge, a trend line) touches several of them.
  const order: number[] = [];
  for (let x = 0; x < W; x++) if (top[x] >= 0) order.push(x);
  order.sort((p, q) => bot[q] - top[q] - (bot[p] - top[p]) || p - q);
  const taken = new Uint8Array(W);
  const R = Math.max(1, Math.round(pitch * 0.4));
  const peaks: number[] = [];
  for (const x of order) {
    if (taken[x]) continue;
    peaks.push(x);
    for (let k = Math.max(0, x - R); k <= Math.min(W - 1, x + R); k++) taken[k] = 1;
  }
  peaks.sort((p, q) => p - q);
  const bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  /** Up or down from the colours inside the body: green / hollow = up, red / black = down. */
  const classify = (x0: number, x1: number, y0: number, y1: number): boolean | null => {
    let n = 0, green = 0, red = 0, dark = 0, hollow = 0;
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
      for (let x = x0; x <= x1; x++) {
        const i = (y * W + x) * 4;
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        n++;
        if (g > r + 30 && g >= b - 20) green++;
        else if (r > g + 40 && r > b + 30) red++;
        else if (luma < 70) dark++;
        else if (Math.abs(luma - bgLuma) < 30 || (luma > 200 && bgLuma < 120)) hollow++;
      }
    if (!n) return null;
    if (green / n >= 0.2) return true;
    if (red / n >= 0.2) return false;
    if (dark / n >= 0.55) return false;
    if (hollow / n >= 0.3) return true;
    return null;
  };

  const candles: Candle[] = [];
  for (const c of peaks) {
    const hi = top[c];
    const lo = bot[c];
    if (lo - hi < 2) continue;
    if (lo - hi > H * 0.45) continue; // the straight edge of a drawn box or zone, not a candle
    // body: the shorter columns right next to the wick
    const bt: number[] = [];
    const bb: number[] = [];
    for (let k = Math.max(0, c - R - 1); k <= Math.min(W - 1, c + R + 1); k++) {
      if (k === c || top[k] < 0) continue;
      if (bot[k] < hi - 1 || top[k] > lo + 1) continue; // not part of this bar
      bt.push(top[k]);
      bb.push(bot[k]);
    }
    let bodyTop = hi;
    let bodyBot = lo;
    let up: boolean | null = null;
    if (bt.length) {
      bt.sort((p, q) => p - q);
      bb.sort((p, q) => p - q);
      bodyTop = Math.max(hi, bt[Math.floor(bt.length / 2)]);
      bodyBot = Math.min(lo, bb[Math.floor(bb.length / 2)]);
      if (bodyBot < bodyTop) { bodyTop = hi; bodyBot = lo; }
      up = classify(Math.max(0, c - R - 1), Math.min(W - 1, c + R + 1), bodyTop, bodyBot);
    }
    candles.push({ x: c, hi, lo, bodyTop, bodyBot, up });
  }
  // The row of time labels under the plot (its axis line is often too faint to see): its glyphs read as a long row of tiny,
  // equally placed "bars" near the bottom of the picture. Find that row and drop everything from it down.
  {
    const small = candles.filter((k) => k.lo - k.hi <= 12 && k.hi > H * 0.85).map((k) => k.hi).sort((p, q) => p - q);
    let bestN = 0;
    let bestTop = 0;
    for (let i = 0, j = 0; i < small.length; i++) {
      while (small[i] - small[j] > 8) j++;
      if (i - j + 1 > bestN) { bestN = i - j + 1; bestTop = small[j]; }
    }
    if (bestN >= 12) {
      const cut = bestTop - 5;
      for (let i = candles.length - 1; i >= 0; i--) if (candles[i].hi >= cut) candles.splice(i, 1);
    }
  }
  if (candles.length < 8) return null;
  return { width: W, height: H, pitch, candles, buys, sells };
}

/** The visit order inside a bar: an up bar dips to its low before it makes its high, a down bar does the opposite. */
function candlePath(c: Candle, prevY: number | null, pitch: number): Array<[number, number]> {
  let up = c.up;
  const oUp: [number, number] = [c.x - pitch * 0.36, c.bodyBot]; // up bar: open at the bottom of the body
  const oDn: [number, number] = [c.x - pitch * 0.36, c.bodyTop];
  if (up === null) {
    // unknown colour: open where the previous bar closed
    const dUp = prevY === null ? 0 : Math.abs(prevY - c.bodyBot);
    const dDn = prevY === null ? 1 : Math.abs(prevY - c.bodyTop);
    up = dUp <= dDn;
  }
  const first: [number, number] = up ? [c.x - pitch * 0.14, c.lo] : [c.x - pitch * 0.14, c.hi];
  const second: [number, number] = up ? [c.x + pitch * 0.14, c.hi] : [c.x + pitch * 0.14, c.lo];
  const close: [number, number] = up ? [c.x + pitch * 0.36, c.bodyTop] : [c.x + pitch * 0.36, c.bodyBot];
  return [up ? oUp : oDn, first, second, close];
}

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : undefined;
};

/** Nearest point on a short polyline to (px, py), with the segment index it lies on. */
function nearestOn(path: Array<[number, number]>, px: number, py: number): { x: number; y: number; seg: number; d: number } {
  let best = { x: path[0][0], y: path[0][1], seg: 0, d: Infinity };
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, ay] = path[i];
    const [bx, by] = path[i + 1];
    const vx = bx - ax, vy = by - ay;
    const L = vx * vx + vy * vy || 1;
    const t = Math.min(1, Math.max(0, ((px - ax) * vx + (py - ay) * vy) / L));
    const x = ax + vx * t, y = ay + vy * t;
    const d = Math.hypot(px - x, py - y);
    if (d < best.d) best = { x, y, seg: i, d };
  }
  return best;
}

export type TraceFail = "no-candles" | "no-arrows" | "direction" | "prices" | "short";

/**
 * Turns a chart read into the share card's line. The window is the trade plus some market before and after it.
 * Prices are measured in pixels, then scaled with the logged entry/exit prices when they are consistent with the picture.
 */
export function lineFromChart(
  read: ChartRead,
  trade: Pick<Trade, "direction">,
  entryPrice?: number | string,
  exitPrice?: number | string,
): { line: TradeLine; pixels: Array<[number, number]> } | { fail: TraceFail } {
  const long = trade.direction === "Long";
  const entryArrows = long ? read.buys : read.sells;
  const exitArrows = long ? read.sells : read.buys;
  if (!entryArrows.length || !exitArrows.length) return { fail: "no-arrows" };
  const { candles, pitch } = read;

  // the pair whose middle is closest to the centre of the picture (the screenshot is usually taken around the trade)
  let pair: [Arrow, Arrow] | null = null;
  let bestScore = Infinity;
  for (const e of entryArrows)
    for (const x of exitArrows) {
      if (x.x <= e.x + pitch * 0.5) continue;
      const score = Math.abs((e.x + x.x) / 2 - read.width * 0.46);
      if (score < bestScore) { bestScore = score; pair = [e, x]; }
    }
  if (!pair) return { fail: "direction" };
  const idxAt = (x: number) => {
    let bi = 0;
    for (let i = 1; i < candles.length; i++) if (Math.abs(candles[i].x - x) < Math.abs(candles[bi].x - x)) bi = i;
    return Math.abs(candles[bi].x - x) <= pitch * 3 ? bi : -1; // the arrow icon hides the bar it points at, so allow a few bars of slack
  };
  const iE = idxAt(pair[0].x);
  let iX = idxAt(pair[1].x);
  if (iE < 0 || iX < 0 || iX < iE) return { fail: "no-candles" };
  if (iX === iE && iE + 1 < candles.length) iX = iE + 1;
  const dur = iX - iE;
  const pad = Math.min(45, Math.max(24, Math.round(dur * 0.6)));
  // the run of bars the trade sits in: stop at the first big gap (the price axis, the edge of the pane)
  const gapMax = Math.max(pitch * 5, 30);
  let lo = iE;
  while (lo > 0 && candles[lo].x - candles[lo - 1].x <= gapMax) lo--;
  let hi = iX;
  while (hi < candles.length - 1 && candles[hi + 1].x - candles[hi].x <= gapMax) hi++;
  const a = Math.max(lo, iE - pad);
  const b = Math.min(hi, iX + pad);
  if (b - a < 8) return { fail: "short" };

  // Drop anything that is not a bar of this run: text and drawn lines (a legend, a label) sit apart from the bars on both
  // sides, while every real bar touches the one before or after it (each opens where the last closed).
  const touches = (p: Candle | undefined, q: Candle | undefined) => {
    if (!p || !q) return false;
    const slack = 4 + 0.15 * Math.max(p.lo - p.hi, q.lo - q.hi);
    return p.hi <= q.lo + slack && q.hi <= p.lo + slack;
  };
  let win = candles.slice(a, b + 1);
  const keepA = candles[iE];
  const keepB = candles[iX];
  for (let pass = 0; pass < 3; pass++) {
    const next = win.filter((c, i) => c === keepA || c === keepB || touches(c, win[i - 1]) || touches(c, win[i + 1]));
    if (next.length === win.length) break;
    win = next;
  }
  // After the exit only bars that follow on from the last real one count. Axis labels sit far below the bars but are spaced
  // like bars (and touch each other), so they are cut here: a bar that starts more than a few bar-heights away ends the run.
  {
    let i1 = win.indexOf(keepB);
    const gapOk = (p: Candle, q: Candle) => {
      const slack = Math.max(12, 0.5 * Math.max(p.lo - p.hi, q.lo - q.hi), read.height * 0.04);
      return p.hi <= q.lo + slack && q.hi <= p.lo + slack;
    };
    while (i1 >= 0 && i1 < win.length - 1 && gapOk(win[i1], win[i1 + 1])) i1++;
    if (i1 >= 0) win = win.slice(0, i1 + 1);
  }
  const wE = win.indexOf(keepA);
  const wX = win.indexOf(keepB);
  if (wE < 0 || wX < 0 || win.length < 8) return { fail: "short" };

  // pixel path, time = x position in bars
  const px2t = (x: number) => (x / pitch) * 60_000;
  const path: Array<[number, number]> = [];
  let prevY: number | null = null;
  const bounds: Array<[number, number]> = []; // bar i → [first index in path, last]
  for (let i = 0; i < win.length; i++) {
    const p = candlePath(win[i], prevY, pitch);
    // times must increase: skip an opening that is not after the last point
    const from = path.length;
    for (const pt of p) if (!path.length || pt[0] > path[path.length - 1][0] + 0.01) path.push(pt);
    bounds[i] = [from, path.length - 1];
    prevY = p[3][1];
  }

  // markers sit on the line: the point of the bar's own path closest to the execution arrow
  const place = (idx: number, arrow: Arrow) => {
    const [f, l] = bounds[idx];
    const sub = path.slice(f, l + 1);
    const hit = nearestOn(sub.length > 1 ? sub : [sub[0], sub[0]], arrow.x, arrow.tip);
    return { x: hit.x, y: hit.y, at: f + hit.seg };
  };
  const pe = place(wE, pair[0]);
  const px = place(wX, pair[1]);
  // insert the two marker points into the path (later one first so the indexes stay valid)
  const ins: Array<{ at: number; x: number; y: number }> = [pe, px].sort((p, q) => q.at - p.at);
  for (const m of ins) {
    const left = path[m.at];
    const right = path[m.at + 1];
    if (right && m.x > left[0] + 0.01 && m.x < right[0] - 0.01) path.splice(m.at + 1, 0, [m.x, m.y]);
    else if (!right || Math.abs(m.x - left[0]) <= 0.01) path[m.at] = [path[m.at][0], m.y];
  }
  if (pe.x >= px.x) return { fail: "direction" };

  // price scale
  const lp = num(entryPrice);
  const xp = num(exitPrice);
  const dy = pe.y - px.y; // pixels climbed between the markers (up = positive)
  let s = 0.1;
  if (lp !== undefined && xp !== undefined && xp !== lp) {
    if (Math.abs(dy) >= 8) {
      if ((xp - lp) * dy < 0) return { fail: "prices" }; // the picture and the log disagree about which way price went
      s = (xp - lp) / dy;
    } else s = Math.abs(xp - lp) / 8;
  }
  const base = lp ?? xp ?? 1000;
  const priceOf = (y: number) => base + (pe.y - y) * s;
  const pts: Array<[number, number]> = path.map(([x, y]) => [px2t(x), priceOf(y)]);
  const [es, xs]: ["B" | "S", "B" | "S"] = long ? ["B", "S"] : ["S", "B"];
  const entry: LineMark = { t: px2t(pe.x), price: priceOf(pe.y), side: es, fill: lp ?? priceOf(pe.y) };
  const exit: LineMark = { t: px2t(px.x), price: priceOf(px.y), side: xs, fill: xp ?? priceOf(px.y) };
  return { line: { kind: "traced", pts, entry, exit }, pixels: path };
}

/** Browser entry point: loads the screenshot, reads it, builds the line (null when it cannot be done reliably). */
let worker: Worker | null = null;
let jobId = 0;
const pending = new Map<number, (line: TradeLine | null) => void>();

/** Ask the worker to read the pixels. Resolves `undefined` when workers are unavailable, so the caller can fall back. */
function readInWorker(img: ImageData, direction: string, entry?: number | string, exit?: number | string): Promise<TradeLine | null | undefined> {
  return new Promise((resolve) => {
    try {
      if (typeof Worker === "undefined") return resolve(undefined);
      if (!worker) {
        worker = new Worker(new URL("./chartTrace.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (e: MessageEvent<{ id: number; line: TradeLine | null }>) => {
          const done = pending.get(e.data.id);
          pending.delete(e.data.id);
          done?.(e.data.line);
        };
        worker.onerror = () => {
          for (const done of pending.values()) done(undefined as never);
          pending.clear();
          worker?.terminate();
          worker = null;
        };
      }
      const id = ++jobId;
      pending.set(id, (line) => resolve(line));
      const buf = img.data.buffer.slice(0) as ArrayBuffer;
      worker.postMessage({ id, buf, w: img.width, h: img.height, direction, entry, exit }, [buf]);
    } catch {
      resolve(undefined);
    }
  });
}

export async function traceChartLine(
  src: string,
  trade: Pick<Trade, "direction">,
  entryPrice?: number | string,
  exitPrice?: number | string,
): Promise<TradeLine | null> {
  if (typeof document === "undefined" || !src) return null;
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image();
      if (!src.startsWith("data:")) im.crossOrigin = "anonymous";
      im.onload = () => res(im);
      im.onerror = () => rej(new Error("image"));
      im.src = src;
    });
    const scale = Math.min(1, 2600 / Math.max(img.naturalWidth, 1));
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    // the slow part (reading every pixel) runs in a worker; only if that is impossible does it run here
    const viaWorker = await readInWorker(data, trade.direction, entryPrice, exitPrice);
    if (viaWorker !== undefined) return viaWorker;
    const read = readChart(data);
    if (!read) return null;
    const out = lineFromChart(read, trade, entryPrice, exitPrice);
    return "line" in out ? out.line : null;
  } catch {
    return null;
  }
}
