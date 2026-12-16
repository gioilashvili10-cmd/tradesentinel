/** Illustrative sample data for the marketing previews only. None of it is real performance. */
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r = mulberry32(20261);
/** 90 trading days of equity, drifting up with real-looking drawdowns. */
export const EQUITY: number[] = (() => {
  const out: number[] = [];
  let v = 0;
  for (let i = 0; i < 90; i++) {
    const swing = (r() + r() + r() - 1.5) * 520;
    const drift = i < 22 ? 60 : i < 40 ? -45 : i < 55 ? 95 : i < 66 ? -70 : 110;
    v += swing + drift;
    out.push(Math.round(v));
  }
  const shift = 12480 - out[out.length - 1];
  return out.map((x, i) => Math.round(x + (shift * i) / (out.length - 1)));
})();

/** Daily P&L for a 5-week calendar: Mon–Fri, null = no trading. */
export const CAL: (number | null)[] = (() => {
  const c = mulberry32(77);
  const out: (number | null)[] = [];
  for (let w = 0; w < 5; w++) {
    for (let d = 0; d < 7; d++) {
      if (d > 4) { out.push(null); continue; }
      if (c() < 0.14) { out.push(null); continue; }
      const v = (c() - 0.36) * 1500;
      out.push(Math.round(v / 10) * 10);
    }
  }
  return out;
})();

export const TRADES = [
  { sym: "MNQ", side: "Long", time: "09:42", r: 2.4, pnl: 612, tag: "Opening drive" },
  { sym: "MNQ", side: "Short", time: "10:18", r: -1, pnl: -255, tag: "Range fade" },
  { sym: "ES", side: "Long", time: "11:05", r: 1.6, pnl: 410, tag: "Liquidity sweep" },
  { sym: "MNQ", side: "Long", time: "13:31", r: 0.8, pnl: 204, tag: "Trend pullback" },
  { sym: "NQ", side: "Short", time: "14:22", r: -1, pnl: -480, tag: "News spike" },
] as const;

export const SESSIONS = [
  { name: "New York", pct: 78, pnl: 8420 },
  { name: "London", pct: 46, pnl: 3260 },
  { name: "Asia", pct: 14, pnl: 800 },
] as const;

export const R_BUCKETS = [3, 6, 11, 18, 26, 19, 13, 8, 5, 2] as const;

export const SETUPS = [
  { name: "Opening drive", win: 64, n: 58 },
  { name: "Liquidity sweep", win: 61, n: 47 },
  { name: "Trend pullback", win: 57, n: 71 },
  { name: "Range fade", win: 41, n: 38 },
] as const;

export const fmtUsd = (n: number, signed = false) => {
  const s = Math.abs(Math.round(n)).toLocaleString("en-US");
  return `${n < 0 ? "-" : signed ? "+" : ""}$${s}`;
};

/** Smooth path (Catmull-Rom → cubic Bézier) through points. */
export function smoothPath(pts: [number, number][]) {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}
