/** Deterministic SAMPLE trade series for the landing-page instrument. Not real results. */
export function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const RISK_USD = 150;
export const RULE_AT = 56; // trade # where the "rules" start in the sample story

export type Equity = {
  r: number[]; // R multiple per trade
  eq: number[]; // cumulative $ (eq[0] = 0)
  stats: { win: number; avgR: number; pf: number; exp: number; total: number };
  low: number; // index of the drawdown low before the rules
  high: number; // index of the best equity after the rules
};

export function buildEquity(seed = 42, n = 150): Equity {
  const rnd = mulberry32(seed);
  const r: number[] = [];
  for (let i = 1; i <= n; i++) {
    const ruled = i >= RULE_AT;
    const tilt = !ruled && i >= 36 && i <= 50; // a revenge-trading stretch
    const pWin = ruled ? 0.6 : tilt ? 0.22 : 0.47;
    const win = rnd() < pWin;
    const size = tilt ? 1.2 + rnd() * 1.3 : ruled ? 0.8 + rnd() * 0.5 : 0.7 + rnd() * 0.6;
    r.push(win ? (ruled ? 1.1 + rnd() * 1.7 : 0.9 + rnd() * 1.3) : -size);
  }
  const eq = [0];
  for (const x of r) eq.push(eq[eq.length - 1] + x * RISK_USD);
  let wins = 0, gw = 0, gl = 0, sum = 0;
  for (const x of r) { sum += x; if (x > 0) { wins++; gw += x; } else gl += -x; }
  let low = 20;
  for (let i = 20; i <= RULE_AT; i++) if (eq[i] < eq[low]) low = i;
  let high = RULE_AT;
  for (let i = RULE_AT; i < eq.length; i++) if (eq[i] > eq[high]) high = i;
  return {
    r, eq, low, high,
    stats: { win: (wins / n) * 100, avgR: sum / n, pf: gw / Math.max(gl, 1e-9), exp: (sum / n) * RISK_USD, total: eq[n] },
  };
}
