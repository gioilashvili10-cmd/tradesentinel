/** Candle stamps for the drawing board: single candles, swing points and fair value gaps, and "attach" snapping. */
import { uid, type CandleShape, type Shape, type Size } from "./geometry";

export type CandleColors = { body: string; border: string; wick: string };
export type Attach = "wick" | "body";
export type Stamp = "bull" | "bear" | "swingHigh" | "swingLow" | "fvgBull" | "fvgBear";
export type CandlePrefs = { bull: CandleColors; bear: CandleColors; attach: Attach; stamp: Stamp };

export const DEFAULT_CANDLES: CandlePrefs = {
  bull: { body: "#089981", border: "#089981", wick: "#089981" },
  bear: { body: "#f23645", border: "#f23645", wick: "#f23645" },
  attach: "wick",
  stamp: "bull",
};

/** Candles as [open, high, low, close] on a 0–100 price scale. `gap` = the price range of the fair value gap. */
export const STAMPS: { id: Stamp; label: string; bars: [number, number, number, number][]; gap?: [number, number] }[] = [
  { id: "bull", label: "Bullish", bars: [[22, 96, 6, 80]] },
  { id: "bear", label: "Bearish", bars: [[78, 94, 4, 20]] },
  { id: "swingHigh", label: "Swing high", bars: [[18, 62, 8, 54], [56, 98, 46, 66], [62, 68, 16, 24]] },
  { id: "swingLow", label: "Swing low", bars: [[82, 92, 38, 46], [44, 54, 2, 34], [38, 84, 32, 76]] },
  { id: "fvgBull", label: "Bullish FVG", bars: [[8, 36, 0, 28], [30, 92, 24, 86], [84, 100, 62, 94]], gap: [36, 62] },
  { id: "fvgBear", label: "Bearish FVG", bars: [[92, 100, 64, 72], [70, 76, 8, 14], [16, 38, 0, 6]], gap: [38, 64] },
];

const SCALE: Record<Size, number> = { s: 0.7, m: 1, l: 1.5, xl: 2.2 };
export const FVG_COLOR = "#a855f7";

/** The shapes of one stamp, centred on (cx, cy). Several shapes come grouped so they move as one. */
export function buildStamp(stamp: Stamp, cx: number, cy: number, size: Size, prefs: CandlePrefs): Shape[] {
  const def = STAMPS.find((s) => s.id === stamp) ?? STAMPS[0];
  const k = SCALE[size];
  const w = 18 * k;
  const step = w * 1.5;
  const unit = 1.3 * k;
  const Y = (price: number) => cy + (50 - price) * unit;
  const group = def.bars.length > 1 ? uid() : undefined;
  const x0 = cx - (step * (def.bars.length - 1)) / 2;
  const candles: Shape[] = def.bars.map(([o, h, l, c], i) => {
    const bull = c >= o;
    const col = bull ? prefs.bull : prefs.bear;
    const range = Math.max(1, h - l);
    return {
      id: uid(),
      type: "candle",
      x: x0 + i * step - w / 2,
      y: Y(h),
      w,
      h: range * unit,
      top: (h - Math.max(o, c)) / range,
      bot: (h - Math.min(o, c)) / range,
      bull,
      color: col.body,
      border: col.border,
      wick: col.wick,
      size,
      ...(group ? { group } : {}),
    };
  });
  if (!def.gap) return candles;
  const [lo, hi] = def.gap;
  const gap: Shape = { id: uid(), type: "rect", x: x0, y: Y(hi), w: step * 2 + w * 1.6, h: (hi - lo) * unit, fill: true, color: FVG_COLOR, size: "s", dash: "dashed", group };
  return [gap, ...candles];
}

export const isCandle = (s: Shape): s is CandleShape => s.type === "candle";

/** High, body top, body bottom and low of a candle, as board y positions. */
export const levels = (c: CandleShape) => ({ hi: c.y, bt: c.y + c.h * c.top, bb: c.y + c.h * c.bot, lo: c.y + c.h });

const anchorsY = (c: CandleShape, attach: Attach) => {
  const l = levels(c);
  return attach === "wick" ? [l.hi, l.lo] : [l.bt, l.bb];
};

/**
 * Pull a point onto the nearest candle: its wick tips, or its body edges. Away from any candle the point still takes a
 * nearby level's height, so a level line drawn out to the right stays on the wick (or body) it started from.
 */
export function snapPoint(x: number, y: number, shapes: Shape[], attach: Attach, radius: number, skip?: ReadonlySet<string>): [number, number] {
  let best: [number, number] | null = null;
  let bestD = radius;
  let level: number | null = null;
  let levelD = radius * 0.6;
  for (const s of shapes) {
    if (!isCandle(s) || skip?.has(s.id)) continue;
    const xs = attach === "wick" ? [s.x + s.w / 2] : [s.x + s.w / 2, s.x, s.x + s.w];
    for (const ay of anchorsY(s, attach)) {
      for (const ax of xs) {
        const d = Math.hypot(x - ax, y - ay);
        if (d < bestD) {
          bestD = d;
          best = [ax, ay];
        }
      }
      if (Math.abs(y - ay) < levelD) {
        levelD = Math.abs(y - ay);
        level = ay;
      }
    }
  }
  return best ?? [x, level ?? y];
}

/** How far to nudge candles being placed or moved so they sit in the next slot and line up with their neighbours. */
export function snapCandles(moving: Shape[], others: Shape[], attach: Attach, radius: number): [number, number] {
  const mine = moving.filter(isCandle);
  const skip = new Set(moving.map((s) => s.id));
  const rest = others.filter((s): s is CandleShape => isCandle(s) && !skip.has(s.id));
  if (!mine.length || !rest.length) return [0, 0];
  let dx: number | null = null;
  for (const m of mine) {
    for (const o of rest) {
      const slot = ((o.w + m.w) / 2) * 1.5;
      for (const target of [o.x + o.w / 2 - slot, o.x + o.w / 2 + slot]) {
        const d = target - (m.x + m.w / 2);
        if (Math.abs(d) < radius && (dx === null || Math.abs(d) < Math.abs(dx))) dx = d;
      }
    }
  }
  let dy: number | null = null;
  for (const m of mine) {
    for (const o of rest) {
      if (Math.abs(o.x - (m.x + (dx ?? 0))) > o.w * 8) continue; // only neighbours, not a candle across the board
      for (const t of anchorsY(o, attach)) {
        for (const a of anchorsY(m, attach)) {
          if (Math.abs(t - a) < radius && (dy === null || Math.abs(t - a) < Math.abs(dy))) dy = t - a;
        }
      }
    }
  }
  return [dx ?? 0, dy ?? 0];
}

/** Drag one handle of a candle. Pulling a body edge past the other one turns the candle the other way round. */
export function dragCandle(c: CandleShape, handle: "hi" | "lo" | "bt" | "bb" | "cw", x: number, y: number, prefs: CandlePrefs): CandleShape {
  if (handle === "cw") {
    const mid = c.x + c.w / 2;
    const w = Math.max(4, Math.abs(x - mid) * 2);
    return { ...c, x: mid - w / 2, w };
  }
  let { hi, bt, bb, lo } = levels(c);
  let { bull, color, border, wick } = c;
  if (handle === "hi") hi = Math.min(y, bt);
  else if (handle === "lo") lo = Math.max(y, bb);
  else {
    const fixed = handle === "bt" ? bb : bt;
    const crossed = handle === "bt" ? y > fixed : y < fixed;
    bt = Math.min(y, fixed);
    bb = Math.max(y, fixed);
    hi = Math.min(hi, bt);
    lo = Math.max(lo, bb);
    if (crossed) {
      bull = !bull;
      ({ body: color, border, wick } = bull ? prefs.bull : prefs.bear);
    }
  }
  const h = Math.max(1, lo - hi);
  return { ...c, y: hi, h, top: (bt - hi) / h, bot: (bb - hi) / h, bull, color, border, wick };
}
