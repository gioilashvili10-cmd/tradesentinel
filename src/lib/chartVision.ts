/**
 * Reads the candles out of a chart screenshot (TradingView, TopStep, our own replay…) with plain pixel analysis:
 * no market data and no network. The two dominant saturated colours are the up / down candles; every group of
 * neighbouring columns of one colour is one candle (wick = thin column, body = wide part).
 * Output is in screenshot pixels — the caller calibrates y to prices (axis labels read by AI, or the trade's own prices).
 */
export interface PxImage {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}
export interface PxCandle {
  /** centre column */
  x: number;
  /** wick top / bottom (high / low) */
  hi: number;
  lo: number;
  /** body top / bottom */
  top: number;
  bot: number;
  up: boolean;
}
export interface PxRegion {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface PxResult {
  candles: PxCandle[];
  plot: PxRegion;
}

function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, mx === 0 ? 0 : d / mx, mx / 255];
}
const hueDist = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/**
 * @param region where to look (defaults to the middle of the picture: header text, price axis and time axis are left out)
 */
export function extractCandles(img: PxImage, region?: PxRegion): PxResult | null {
  const { width: W, height: H, data } = img;
  const R: PxRegion = region ?? { x0: Math.round(W * 0.01), x1: Math.round(W * 0.92), y0: Math.round(H * 0.07), y1: Math.round(H * 0.93) };
  const bw = R.x1 - R.x0, bh = R.y1 - R.y0;
  if (bw < 40 || bh < 40) return null;

  // 1) saturated pixels and their hue histogram (10° buckets)
  const hue = new Float32Array(bw * bh).fill(-1);
  const hist = new Float64Array(36);
  for (let y = R.y0; y < R.y1; y++) {
    for (let x = R.x0; x < R.x1; x++) {
      const i = (y * W + x) * 4;
      if (data[i + 3] < 200) continue;
      const [h, s, v] = hsv(data[i], data[i + 1], data[i + 2]);
      if (s < 0.22 || v < 0.35) continue;
      hue[(y - R.y0) * bw + (x - R.x0)] = h;
      hist[Math.min(35, Math.floor(h / 10))] += 1;
    }
  }
  // 2) two dominant hues (circular smoothing so green/red don't split across buckets)
  const sm = Array.from(hist, (_, k) => hist[k] + 0.5 * (hist[(k + 35) % 36] + hist[(k + 1) % 36]));
  let a = 0;
  for (let k = 1; k < 36; k++) if (sm[k] > sm[a]) a = k;
  const ha = a * 10 + 5;
  let b = -1;
  for (let k = 0; k < 36; k++) if (hueDist(k * 10 + 5, ha) > 50 && (b < 0 || sm[k] > sm[b])) b = k;
  if (sm[a] < 30 || b < 0 || sm[b] < sm[a] * 0.04) return null;
  const hb = b * 10 + 5;
  // the "up" colour is the greener one (hue closest to 140°)
  const upHue = hueDist(ha, 140) <= hueDist(hb, 140) ? ha : hb;
  const downHue = upHue === ha ? hb : ha;

  // 3) per-column occupancy for each class
  const cls = new Int8Array(bw * bh).fill(-1); // 1 = up, 0 = down
  for (let k = 0; k < cls.length; k++) {
    const h = hue[k];
    if (h < 0) continue;
    const du = hueDist(h, upHue), dd = hueDist(h, downHue);
    if (Math.min(du, dd) <= 28) cls[k] = du <= dd ? 1 : 0;
  }
  const colCount = new Int32Array(bw);
  const colCls = new Int8Array(bw).fill(-1);
  for (let x = 0; x < bw; x++) {
    let up = 0, dn = 0;
    for (let y = 0; y < bh; y++) {
      const c = cls[y * bw + x];
      if (c === 1) up++;
      else if (c === 0) dn++;
    }
    colCount[x] = up + dn;
    if (up + dn >= 2) colCls[x] = up >= dn ? 1 : 0;
  }

  // 4) groups of neighbouring columns with the same colour = one candle
  type G = { xa: number; xb: number; cls: number };
  const groups: G[] = [];
  for (let x = 0; x < bw; x++) {
    if (colCls[x] < 0) continue;
    const last = groups[groups.length - 1];
    if (last && last.cls === colCls[x] && x - last.xb <= 1) last.xb = x;
    else groups.push({ xa: x, xb: x, cls: colCls[x] });
  }
  if (groups.length < 5) return null;
  const widths = groups.map((g) => g.xb - g.xa + 1).sort((p, q) => p - q);
  const medW = widths[Math.floor(widths.length / 2)];

  const candles: PxCandle[] = [];
  const pushGroup = (g: G) => {
    let hi = Infinity, lo = -Infinity;
    const wCols = g.xb - g.xa + 1;
    // body rows: where most of the group's columns are painted
    let top = Infinity, bot = -Infinity;
    for (let y = 0; y < bh; y++) {
      let n = 0;
      for (let x = g.xa; x <= g.xb; x++) if (cls[y * bw + x] === g.cls) n++;
      if (n === 0) continue;
      if (y < hi) hi = y;
      if (y > lo) lo = y;
      if (n >= Math.max(1, Math.ceil(wCols * 0.6)) && wCols >= 3) {
        if (y < top) top = y;
        if (y > bot) bot = y;
      }
    }
    if (!Number.isFinite(hi) || lo - hi < 1) return;
    if (!Number.isFinite(top)) {
      top = hi + (lo - hi) * 0.35;
      bot = hi + (lo - hi) * 0.65; // too thin to see the body: keep the middle
    }
    candles.push({ x: R.x0 + (g.xa + g.xb) / 2, hi: R.y0 + hi, lo: R.y0 + lo, top: R.y0 + top, bot: R.y0 + bot, up: g.cls === 1 });
  };
  for (const g of groups) {
    const w = g.xb - g.xa + 1;
    // labels (last-price tag, text) are far wider than any candle
    if (w > Math.max(24, medW * 5)) continue;
    // touching same-coloured candles: cut at the typical width
    if (medW >= 3 && w > medW * 1.7) {
      const n = Math.round(w / (medW + 1));
      const each = w / n;
      for (let k = 0; k < n; k++) pushGroup({ xa: Math.round(g.xa + k * each), xb: Math.max(Math.round(g.xa + (k + 1) * each) - 1, Math.round(g.xa + k * each)), cls: g.cls });
    } else pushGroup(g);
  }
  if (candles.length < 5) return null;
  candles.sort((p, q) => p.x - q.x);
  // 5) drop strays far away from the main run (header text, a stray arrow…): keep the longest run with regular gaps
  const gaps = candles.slice(1).map((c, i) => c.x - candles[i].x).sort((p, q) => p - q);
  const pitch = Math.max(1, gaps[Math.floor(gaps.length / 2)]);
  let bestS = 0, bestLen = 0, s = 0;
  for (let i = 1; i <= candles.length; i++) {
    if (i === candles.length || candles[i].x - candles[i - 1].x > pitch * 6) {
      if (i - s > bestLen) { bestLen = i - s; bestS = s; }
      s = i;
    }
  }
  const run = candles.slice(bestS, bestS + bestLen);
  if (run.length < 5) return null;
  return { candles: run, plot: { x0: run[0].x, x1: run[run.length - 1].x, y0: Math.min(...run.map((c) => c.hi)), y1: Math.max(...run.map((c) => c.lo)) } };
}

/** Pixel y → price from two (or more) axis labels, least-squares line. */
export function calibrate(axis: { y: number; price: number }[]): ((y: number) => number) | null {
  const pts = axis.filter((p) => Number.isFinite(p.y) && Number.isFinite(p.price));
  if (pts.length < 2) return null;
  const n = pts.length;
  const my = pts.reduce((a, p) => a + p.y, 0) / n, mp = pts.reduce((a, p) => a + p.price, 0) / n;
  let num = 0, den = 0;
  for (const p of pts) { num += (p.y - my) * (p.price - mp); den += (p.y - my) ** 2; }
  if (den === 0 || num === 0) return null;
  const k = num / den;
  return (y: number) => mp + (y - my) * k;
}
