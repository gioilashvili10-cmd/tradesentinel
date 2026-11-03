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
  const { width: W, height: H } = img;
  const R: PxRegion = region ?? { x0: Math.round(W * 0.01), x1: Math.round(W * 0.935), y0: Math.round(H * 0.07), y1: Math.round(H * 0.93) };
  const col = extractColour(img, R);
  const mono = extractMono(img, R);
  if (!col) return mono;
  if (!mono) return col;
  // coloured candles win unless the black/white reading found clearly more of them
  return mono.candles.length > col.candles.length * 1.25 ? mono : col;
}

function extractColour(img: PxImage, R: PxRegion): PxResult | null {
  const { width: W, data } = img;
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
  return mainRun(candles);
}

/** Drop strays far away from the main run (header text, a stray arrow…): keep the longest run with regular gaps. */
function mainRun(candles: PxCandle[]): PxResult | null {
  if (candles.length < 5) return null;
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

/**
 * Black & white / grey charts (no green-red): ink = pixels clearly lighter or darker than the background.
 * Candles are the columns with a vertical stroke of at least 2 px (grid lines, dotted price lines and 1 px level lines
 * are too faint or too thin). Up / down is not visible in grey, so it is inferred: an open sits where the previous close was.
 */
function extractMono(img: PxImage, R: PxRegion): PxResult | null {
  const { width: W, data } = img;
  const bw = R.x1 - R.x0, bh = R.y1 - R.y0;
  if (bw < 40 || bh < 40) return null;
  const L = new Uint8Array(bw * bh);
  const hist = new Float64Array(64);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const i = ((R.y0 + y) * W + R.x0 + x) * 4;
      const l = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      L[y * bw + x] = l;
      hist[l >> 2] += 1;
    }
  }
  let bk = 0;
  for (let k = 1; k < 64; k++) if (hist[k] > hist[bk]) bk = k;
  const bg = bk * 4 + 2;
  const THR = 42;
  const raw = (x: number, y: number) => Math.abs(L[y * bw + x] - bg) >= THR;
  // frames, borders and full-width level lines are not candles: rows / columns that are ink nearly all the way across
  const badRow = new Uint8Array(bh), badCol = new Uint8Array(bw);
  for (let y = 0; y < bh; y++) {
    let n = 0;
    for (let x = 0; x < bw; x++) if (raw(x, y)) n++;
    if (n > bw * 0.8) badRow[y] = 1;
  }
  for (let x = 0; x < bw; x++) {
    let n = 0, strokes = 0, prev = false;
    for (let y = 0; y < bh; y++) {
      const on = raw(x, y);
      if (on) n++;
      if (on && !prev) strokes++;
      prev = on;
    }
    // solid full-height lines, and dashed vertical lines (crosshair, session separators): many strokes in one column
    if (n > bh * 0.85 || (strokes >= 8 && n > bh * 0.2)) badCol[x] = 1;
  }
  // thin horizontal lines (position / price levels): long ink runs with nothing 2 px above and below
  const lineMask = new Uint8Array(bw * bh);
  for (let y = 2; y < bh - 2; y++) {
    let a = -1;
    for (let x = 0; x <= bw; x++) {
      const on = x < bw && raw(x, y);
      if (on && a < 0) a = x;
      if (!on && a >= 0) {
        if (x - a >= 30) for (let k = a; k < x; k++) if (!raw(k, y - 2) && !raw(k, y + 2)) lineMask[y * bw + k] = 1;
        a = -1;
      }
    }
  }
  const ink = (x: number, y: number) => !badRow[y] && !badCol[x] && !lineMask[y * bw + x] && raw(x, y);

  // vertical strokes (>= 2 px) of every column; neighbouring columns join one candle only when their strokes overlap,
  // so text sitting under / over the candles stays a separate (and later discarded) object
  type G = { xa: number; xb: number; hi: number; lo: number };
  const groups: G[] = [];
  let open: G[] = [];
  for (let x = 0; x < bw; x++) {
    const next: G[] = [];
    let a = -1;
    for (let y = 0; y <= bh; y++) {
      const on = y < bh && ink(x, y);
      if (on && a < 0) a = y;
      if (!on && a >= 0) {
        const b = y - 1;
        if (b - a + 1 >= 2 && b - a + 1 < bh * 0.9) {
          const g = open.find((q) => a <= q.lo + 2 && b >= q.hi - 2) ?? next.find((q) => q.xa === x && a <= q.lo + 2 && b >= q.hi - 2);
          if (g) {
            g.xb = x;
            g.hi = Math.min(g.hi, a);
            g.lo = Math.max(g.lo, b);
            if (!next.includes(g)) next.push(g);
          } else {
            const ng: G = { xa: x, xb: x, hi: a, lo: b };
            groups.push(ng);
            next.push(ng);
          }
        }
        a = -1;
      }
    }
    open = next;
  }
  if (groups.length < 5) return null;
  const widths = groups.map((g) => g.xb - g.xa + 1).sort((p, q) => p - q);
  const medW = widths[Math.floor(widths.length / 2)];

  interface M { x: number; hi: number; lo: number; top: number; bot: number; hollow: boolean; body: boolean }
  const ms: M[] = [];
  const push = (xa: number, xb: number, hi: number, lo: number) => {
    if (lo - hi < 1) return;
    const w = xb - xa + 1;
    const need = w <= 3 ? w : w === 4 ? 3 : Math.ceil(w * 0.7);
    let bt = Infinity, bb = -Infinity;
    if (w >= 3) {
      for (let y = hi; y <= lo; y++) {
        let n = 0;
        for (let x = xa; x <= xb; x++) if (ink(x, y)) n++;
        if (n >= need) { if (y < bt) bt = y; if (y > bb) bb = y; }
      }
    }
    const body = Number.isFinite(bt) && bb > bt;
    if (!body) { bt = bb = (hi + lo) / 2; }
    // filled or hollow: is the middle of the body ink?
    let hollow = false;
    if (body && bb - bt >= 4 && w >= 4) {
      const cy = Math.round((bt + bb) / 2), cx = Math.round((xa + xb) / 2);
      hollow = !ink(cx, cy);
    }
    ms.push({ x: R.x0 + (xa + xb) / 2, hi: R.y0 + hi, lo: R.y0 + lo, top: R.y0 + bt, bot: R.y0 + bb, hollow, body });
  };
  for (const g of groups) {
    const w = g.xb - g.xa + 1;
    if (w > Math.max(24, medW * 5)) continue;
    if (medW >= 3 && w > medW * 1.7) {
      const n = Math.round(w / (medW + 1));
      const each = w / n;
      for (let k = 0; k < n; k++) push(Math.round(g.xa + k * each), Math.max(Math.round(g.xa + (k + 1) * each) - 1, Math.round(g.xa + k * each)), g.hi, g.lo);
    } else push(g.xa, g.xb, g.hi, g.lo);
  }
  ms.sort((p, q) => p.x - q.x);
  const run = mainRun(ms.map((m) => ({ x: m.x, hi: m.hi, lo: m.lo, top: m.top, bot: m.bot, up: false })));
  if (!run) return null;
  let keep = ms.filter((m) => m.x >= run.candles[0].x && m.x <= run.candles[run.candles.length - 1].x);
  // text of the time axis / labels that looks like candles: it forms its own band of rows, cut off from the price action
  {
    const cover = new Int32Array(bh + 2);
    for (const m of keep) for (let y = Math.max(0, Math.floor(m.hi - R.y0)); y <= Math.min(bh - 1, Math.ceil(m.lo - R.y0)); y++) cover[y]++;
    const bands: { a: number; b: number; n: number }[] = [];
    let cur: { a: number; b: number; n: number } | null = null;
    for (let y = 0; y < bh; y++) {
      if (cover[y] > 0) {
        if (cur && y - cur.b <= 12) cur.b = y;
        else { cur = { a: y, b: y, n: 0 }; bands.push(cur); }
      }
    }
    for (const m of keep) {
      const bd = bands.find((q) => m.hi - R.y0 >= q.a - 1 && m.lo - R.y0 <= q.b + 1);
      if (bd) bd.n++;
    }
    if (bands.length > 1) {
      const main = bands.reduce((p, q) => (q.n > p.n ? q : p));
      const bad = bands.filter((q) => q !== main && (q.n < main.n * 0.15 || q.a > bh * 0.88 || q.b < bh * 0.08));
      keep = keep.filter((m) => !bad.some((q) => m.hi - R.y0 >= q.a - 1 && m.lo - R.y0 <= q.b + 1));
    }
  }

  // direction: choose, for every candle, which end of the body is the close — the one nearest the next open
  const cost = (c: M, down: boolean, n: M, nDown: boolean) => {
    const close = down ? c.bot : c.top;
    const nOpen = nDown ? n.top : n.bot;
    return Math.abs(close - nOpen);
  };
  const fixed = (c: M): boolean | null => null;
  void fixed;
  const hollowN = keep.filter((m) => m.body && m.hollow).length, solidN = keep.filter((m) => m.body && !m.hollow).length;
  const twoKinds = hollowN >= keep.length * 0.12 && solidN >= keep.length * 0.12;
  const n = keep.length;
  let down: boolean[];
  if (twoKinds) {
    // two kinds of body (e.g. black / white): decide which kind is "down" by how well the opens follow the closes
    const score = (solidIsDown: boolean) => {
      let t = 0;
      for (let i = 0; i + 1 < n; i++) t += cost(keep[i], keep[i].hollow !== solidIsDown, keep[i + 1], keep[i + 1].hollow !== solidIsDown);
      return t;
    };
    const solidIsDown = score(true) <= score(false);
    down = keep.map((m) => m.hollow !== solidIsDown);
  } else {
    // one kind of body: pick the direction chain with the smallest open/close mismatch (2-state Viterbi)
    const best = [[0, 0]], from: number[][] = [[0, 0]];
    for (let i = 1; i < n; i++) {
      best[i] = [0, 0];
      from[i] = [0, 0];
      for (let s = 0; s < 2; s++) {
        let bv = Infinity, bp = 0;
        for (let p = 0; p < 2; p++) {
          const v = best[i - 1][p] + cost(keep[i - 1], p === 1, keep[i], s === 1);
          if (v < bv) { bv = v; bp = p; }
        }
        best[i][s] = bv;
        from[i][s] = bp;
      }
    }
    let s = best[n - 1][1] < best[n - 1][0] ? 1 : 0;
    down = new Array(n).fill(false);
    for (let i = n - 1; i >= 0; i--) { down[i] = s === 1; s = from[i][s]; }
  }
  const candles = keep.map((m, i) => ({ x: m.x, hi: m.hi, lo: m.lo, top: m.top, bot: m.bot, up: !down[i] }));
  return { candles, plot: run.plot };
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
