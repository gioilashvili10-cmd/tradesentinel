import type { Bar } from "./core";
import { sessionDay, type Anchor } from "./session";
import { SCRIPTS, isScriptKind, type ScriptKind } from "./scripts";
import { defaultsOf, emptyFigures, type Figures, type Opts } from "./scripts/types";
import { effectiveIndDefaults } from "./indDefaults";

export type IndKind = "ema" | "sma" | "vwap" | "bb" | "rsi" | "vol" | ScriptKind;
export interface IndConfig {
  id: string;
  kind: IndKind;
  period: number;
  on: boolean;
  /** Hidden from the chart but still listed in the legend (the eye button). */
  hide?: boolean;
  color: string;
  /** Settings of script-style indicators (killzones, SMT, true opens). */
  opts?: Opts;
}

export const DEFAULT_INDICATORS: IndConfig[] = [
  { id: "ema1", kind: "ema", period: 20, on: false, color: "#7ff2ff" },
  { id: "ema2", kind: "ema", period: 50, on: false, color: "#ffb020" },
  { id: "sma1", kind: "sma", period: 200, on: false, color: "#b46eff" },
  { id: "vwap", kind: "vwap", period: 0, on: false, color: "#f2f2ee" },
  { id: "bb", kind: "bb", period: 20, on: false, color: "#8aa4ff" },
  { id: "rsi", kind: "rsi", period: 14, on: false, color: "#ff8fd0" },
  { id: "vol", kind: "vol", period: 0, on: false, color: "#9aa0a6" },
];

export type Series = (number | null)[];
export interface LineOverlay { type: "line"; id: string; label: string; color: string; values: Series }
export interface BandOverlay { type: "band"; id: string; label: string; color: string; upper: Series; lower: Series; mid: Series }
export type Overlay = LineOverlay | BandOverlay;
export interface RsiPane { type: "rsi"; id: string; label: string; color: string; values: Series }
export interface VolPane { type: "vol"; id: string; label: string; values: Series; up: boolean[] }
export type Pane = RsiPane | VolPane;

export function sma(closes: number[], period: number): Series {
  const out: Series = new Array(closes.length).fill(null);
  if (period < 1) return out;
  let sum = 0;
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i];
    if (i >= period) sum -= closes[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(closes: number[], period: number): Series {
  const out: Series = new Array(closes.length).fill(null);
  if (period < 1 || closes.length < period) return out;
  const k = 2 / (period + 1);
  let prev = closes.slice(0, period).reduce((a, b) => a + b, 0) / period; // seed with SMA
  out[period - 1] = prev;
  for (let i = period; i < closes.length; i++) {
    prev = closes[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Wilder's RSI. */
export function rsi(closes: number[], period: number): Series {
  const out: Series = new Array(closes.length).fill(null);
  if (period < 1 || closes.length <= period) return out;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

export function bollinger(closes: number[], period: number, mult: number) {
  const mid = sma(closes, period);
  const upper: Series = new Array(closes.length).fill(null);
  const lower: Series = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const m = mid[i];
    if (m == null) continue;
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) v += (closes[j] - m) ** 2;
    const sd = Math.sqrt(v / period);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { mid, upper, lower };
}

/**
 * Session VWAP. It restarts with each trading day of the symbol's own calendar: 18:00 New York for CME futures
 * (not at UTC midnight, which would cut the evening session in two), the New York day for stocks, UTC for crypto.
 * Falls back to an equal-weighted typical price when there is no volume.
 */
export function vwap(bars: Bar[], anchor: Anchor = "utc"): Series {
  const out: Series = [];
  let day = Number.NaN, pv = 0, vv = 0;
  for (const b of bars) {
    const d = sessionDay(b.t, anchor);
    if (d !== day) {
      day = d;
      pv = 0;
      vv = 0;
    }
    const tp = (b.h + b.l + b.c) / 3;
    const w = b.v && b.v > 0 ? b.v : 1;
    pv += tp * w;
    vv += w;
    out.push(pv / vv);
  }
  return out;
}

export function computeIndicators(bars: Bar[], cfg: IndConfig[], anchor: Anchor = "utc"): { overlays: Overlay[]; panes: Pane[] } {
  const closes = bars.map((b) => b.c);
  const overlays: Overlay[] = [];
  const panes: Pane[] = [];
  for (const c of cfg) {
    if (!c.on) continue;
    const p = Math.max(1, Math.round(c.period));
    if (c.kind === "ema") overlays.push({ type: "line", id: c.id, label: `EMA ${p}`, color: c.color, values: ema(closes, p) });
    else if (c.kind === "sma") overlays.push({ type: "line", id: c.id, label: `SMA ${p}`, color: c.color, values: sma(closes, p) });
    else if (c.kind === "vwap") overlays.push({ type: "line", id: c.id, label: "VWAP", color: c.color, values: vwap(bars, anchor) });
    else if (c.kind === "bb") {
      const b = bollinger(closes, p, 2);
      overlays.push({ type: "band", id: c.id, label: `BB ${p}, 2`, color: c.color, upper: b.upper, lower: b.lower, mid: b.mid });
    } else if (c.kind === "rsi") panes.push({ type: "rsi", id: c.id, label: `RSI ${p}`, color: c.color, values: rsi(closes, p) });
    else if (c.kind === "vol") panes.push({ type: "vol", id: c.id, label: "Volume", values: bars.map((b) => b.v ?? 0), up: bars.map((b) => b.c >= b.o) });
  }
  return { overlays, panes };
}

export const INDICATOR_CATALOG: { kind: IndKind; name: string; desc: string; period: number }[] = [
  ...(Object.keys(SCRIPTS) as ScriptKind[]).map((k) => ({ kind: k as IndKind, name: SCRIPTS[k].name, desc: SCRIPTS[k].desc, period: 0 })),
  { kind: "ema", name: "Exponential Moving Average (EMA)", desc: "Trend · overlay", period: 20 },
  { kind: "sma", name: "Simple Moving Average (SMA)", desc: "Trend · overlay", period: 50 },
  { kind: "vwap", name: "VWAP (daily)", desc: "Volume-weighted price · overlay", period: 0 },
  { kind: "bb", name: "Bollinger Bands", desc: "Volatility · overlay", period: 20 },
  { kind: "rsi", name: "Relative Strength Index (RSI)", desc: "Momentum · pane", period: 14 },
  { kind: "vol", name: "Volume", desc: "Activity · pane", period: 0 },
];
const PALETTE = ["#7ff2ff", "#ffb020", "#b46eff", "#f2f2ee", "#8aa4ff", "#ff8fd0", "#9aa0a6", "#7dffa1", "#ff7a7a"];
export function newIndicator(kind: IndKind, existing: IndConfig[]): IndConfig {
  const cat = INDICATOR_CATALOG.find((c) => c.kind === kind)!;
  return {
    id: `${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    kind,
    period: cat.period,
    on: true,
    color: PALETTE[existing.length % PALETTE.length],
    ...(isScriptKind(kind) ? { opts: effectiveIndDefaults(kind, SCRIPTS[kind].schema) } : {}),
  };
}
export function indicatorName(c: IndConfig): string {
  const cat = INDICATOR_CATALOG.find((x) => x.kind === c.kind);
  if (isScriptKind(c.kind)) return SCRIPTS[c.kind].name;
  const short = ({ ema: "EMA", sma: "SMA", vwap: "VWAP", bb: "Bollinger Bands", rsi: "RSI", vol: "Volume" } as Record<string, string>)[c.kind];
  return c.period > 0 ? `${short} ${c.period}` : (cat?.name ?? short);
}

/** Instruments (besides the chart's own) that the enabled script indicators need data for. */
export function scriptNeeds(cfg: IndConfig[]): string[] {
  const out = new Set<string>();
  for (const c of cfg) {
    if (!c.on || !isScriptKind(c.kind)) continue;
    const def = SCRIPTS[c.kind];
    const o = { ...defaultsOf(def.schema), ...(c.opts ?? {}) };
    for (const s of def.needs?.(o) ?? []) out.add(s);
  }
  return [...out];
}

/** Figures (boxes, lines, labels, tables) of every enabled script indicator. */
export function computeFigures(cfg: IndConfig[], ctx: import("./scripts/types").RunCtx): Figures {
  const all = emptyFigures();
  for (const c of cfg) {
    if (!c.on || !isScriptKind(c.kind)) continue;
    const def = SCRIPTS[c.kind];
    const o = { ...defaultsOf(def.schema), ...(c.opts ?? {}) };
    try {
      const f = def.run(ctx, o);
      all.lines.push(...f.lines); all.boxes.push(...f.boxes); all.labels.push(...f.labels); all.tables.push(...f.tables);
      if (f.reserve) all.reserve = { top: Math.max(all.reserve?.top ?? 0, f.reserve.top), bottom: Math.max(all.reserve?.bottom ?? 0, f.reserve.bottom) };
    } catch (e) {
      console.error(`indicator ${def.name} failed`, e);
    }
  }
  return all;
}
