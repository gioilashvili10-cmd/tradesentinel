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

const FG_DIST = 100;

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
  for (let i = 0; i < W * H; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    const dist = Math.max(Math.abs(r - bgR), Math.abs(g - bgG), Math.abs(b - bgB));
    if (dist >= FG_DIST) fg[i] = 1;
    if (isBlue(r, g, b)) colour[i] = 1;
    else if (isRed(r, g, b)) colour[i] = 2;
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
    for (const [x0, x1, y0, y1] of claimed)
      for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
        for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) if (colour[y * W + x]) fg[y * W + x] = 0;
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
  const tallRun = Math.round(H * 0.8);
  let axisX = W;
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H) {
      if (!fg[y * W + x]) { y++; continue; }
      let e = y;
      while (e < H && fg[e * W + x]) e++;
      if (e - y >= tallRun) {
        for (let k = y; k < e; k++) fg[k * W + x] = 0;
        if (x > W * 0.6 && x < axisX) axisX = x;
      }
      y = e;
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (y >= axisY || x >= axisX) fg[y * W + x] = 0;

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
  interface Raw { x0: number; x1: number; hi: number; lo: number; wick: number }
  const raws: Raw[] = [];
  for (let x = 0; x < W; ) {
    if (top[x] < 0) { x++; continue; }
    let e = x;
    while (e < W && top[e] >= 0) e++;
    let hi = H, lo = 0, wick = x, wl = -1;
    for (let k = x; k < e; k++) {
      if (top[k] < hi) hi = top[k];
      if (bot[k] > lo) lo = bot[k];
      if (bot[k] - top[k] > wl) { wl = bot[k] - top[k]; wick = k; }
    }
    raws.push({ x0: x, x1: e - 1, hi, lo, wick });
    x = e;
  }
  if (raws.length < 8) return null;

  const centres = raws.map((r) => r.wick);
  const diffs: number[] = [];
  for (let i = 1; i < centres.length; i++) {
    const dx = centres[i] - centres[i - 1];
    if (dx >= 3 && dx <= 90) diffs.push(dx);
  }
  if (diffs.length < 5) return null;
  diffs.sort((a, b) => a - b);
  const pitch = diffs[Math.floor(diffs.length / 2)];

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
  for (const r of raws) {
    const width = r.x1 - r.x0 + 1;
    if (width > pitch * 1.8 || r.lo - r.hi < 2) continue;
    // body = the columns that are shorter than the wick column
    const full = bot[r.wick] - top[r.wick];
    const bodyCols: number[] = [];
    for (let k = r.x0; k <= r.x1; k++) if (bot[k] - top[k] < full * 0.92 || (width >= 3 && (k === r.x0 || k === r.x1) && k !== r.wick)) bodyCols.push(k);
    let bodyTop = r.hi;
    let bodyBot = r.lo;
    let up: boolean | null = null;
    if (bodyCols.length) {
      const tops = bodyCols.map((k) => top[k]).sort((a, b) => a - b);
      const bots = bodyCols.map((k) => bot[k]).sort((a, b) => a - b);
      bodyTop = tops[Math.floor(tops.length / 2)];
      bodyBot = bots[Math.floor(bots.length / 2)];
    }
    if (width >= 3) up = classify(r.x0, r.x1, bodyTop, bodyBot);
    candles.push({ x: r.wick, hi: r.hi, lo: r.lo, bodyTop, bodyBot, up });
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
    return Math.abs(candles[bi].x - x) <= pitch * 1.4 ? bi : -1;
  };
  const iE = idxAt(pair[0].x);
  const iX = idxAt(pair[1].x);
  if (iE < 0 || iX < 0 || iX < iE) return { fail: "no-candles" };
  const dur = iX - iE;
  const pad = Math.min(40, Math.max(10, Math.round(dur * 0.6)));
  const a = Math.max(0, iE - pad);
  const b = Math.min(candles.length - 1, iX + pad);
  if (b - a < 8) return { fail: "short" };

  // pixel path, time = x position in bars
  const px2t = (x: number) => (x / pitch) * 60_000;
  const path: Array<[number, number]> = [];
  let prevY: number | null = null;
  const bounds: Array<[number, number]> = []; // candle i → [first index in path, last]
  for (let i = a; i <= b; i++) {
    const p = candlePath(candles[i], prevY, pitch);
    // times must increase: skip an opening that is not after the last point
    const from = path.length;
    for (const pt of p) if (!path.length || pt[0] > path[path.length - 1][0] + 0.01) path.push(pt);
    bounds[i - a] = [from, path.length - 1];
    prevY = p[3][1];
  }

  // markers sit on the line: the point of the bar's own path closest to the execution arrow
  const place = (idx: number, arrow: Arrow) => {
    const [f, l] = bounds[idx - a];
    const sub = path.slice(f, l + 1);
    const hit = nearestOn(sub.length > 1 ? sub : [sub[0], sub[0]], arrow.x, arrow.tip);
    return { x: hit.x, y: hit.y, at: f + hit.seg };
  };
  const pe = place(iE, pair[0]);
  const px = place(iX, pair[1]);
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
    const read = readChart(ctx.getImageData(0, 0, w, h));
    if (!read) return null;
    const out = lineFromChart(read, trade, entryPrice, exitPrice);
    return "line" in out ? out.line : null;
  } catch {
    return null;
  }
}
