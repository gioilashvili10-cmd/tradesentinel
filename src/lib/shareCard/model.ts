import type { Trade } from "@/lib/trades";
import type { TradeLine } from "@/lib/tradeLine";

export type ShareRatio = "9:16" | "4:5" | "1:1" | "16:9";
export type ShareTheme = "midnight" | "emerald" | "mono" | "sunset";

export interface TradeShareOptions {
  showPrices: boolean;
  showSize: boolean;
  showUsername: boolean;
  showLogo: boolean;
  showDate: boolean;
  /** your own chart screenshot as the backdrop (when the price line is off) */
  showChart: boolean;
  /** thin price line with the entry / exit markers */
  showLine: boolean;
  blurChart: boolean;
  /** show the return on the risk (%) instead of dollars */
  hideAmount: boolean;
  ratio: ShareRatio;
  theme: ShareTheme;
  /** 0..1 extra darkening of the backdrop */
  dim: number;
}

export const DEFAULT_SHARE_OPTIONS: TradeShareOptions = {
  showPrices: true,
  showSize: true,
  showUsername: true,
  showLogo: true,
  showDate: true,
  showChart: true,
  showLine: true,
  blurChart: false,
  hideAmount: false,
  ratio: "4:5",
  theme: "midnight",
  dim: 0.25,
};

export const RATIOS: Record<ShareRatio, { w: number; h: number }> = {
  "9:16": { w: 1080, h: 1920 },
  "4:5": { w: 1080, h: 1350 },
  "1:1": { w: 1080, h: 1080 },
  "16:9": { w: 1920, h: 1080 },
};

export interface ShareThemeSpec {
  base: string;
  glow: string;
  pos: string;
  neg: string;
  pillPos: string;
  pillNeg: string;
  ink: string;
  aura: string;
}

export const THEMES: Record<ShareTheme, ShareThemeSpec> = {
  midnight: { base: "#080b0a", glow: "rgba(92,227,154,0.20)", pos: "#7CF6A8", neg: "#FF8B8B", pillPos: "#22E584", pillNeg: "#FF5F7E", ink: "#08130d", aura: "#5ce39a" },
  emerald: { base: "#04100b", glow: "rgba(52,211,153,0.30)", pos: "#6EE7B7", neg: "#FCA5A5", pillPos: "#10D97A", pillNeg: "#FB4D6D", ink: "#032218", aura: "#34d399" },
  mono: { base: "#0a0a0a", glow: "rgba(255,255,255,0.14)", pos: "#F5F5F5", neg: "#BDBDBD", pillPos: "#F5F5F5", pillNeg: "#8a8a8a", ink: "#0a0a0a", aura: "#e5e5e5" },
  sunset: { base: "#120806", glow: "rgba(251,146,60,0.26)", pos: "#FDBA74", neg: "#F87171", pillPos: "#FFAB4A", pillNeg: "#F8504F", ink: "#1c0b04", aura: "#fb923c" },
};

/** The schedule (0..1 of the animation): the line draws while the result counts along it, the rest is already in place. */
export const RECAP = { lineA: 0.08, lineB: 0.78 } as const;
/** Animation length in ms (the line takes most of it). */
export const CARD_ANIM_MS = 9000;

export const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
/** Map global progress onto a sub-range with ease-out cubic. */
export function phase(p: number, start: number, end: number) {
  const t = clamp01((p - start) / (end - start));
  return 1 - Math.pow(1 - t, 3);
}

/** Country flag for a futures/CFD ticker root (best-effort; defaults to US). */
export function tickerFlag(ticker: string): string {
  const t = ticker.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const root = t.replace(/(U6|Z6|H6|M6|U5|Z5|H5|M5|[FGHJKMNQUVXZ]\d{1,2})$/i, "");
  const MAP: Record<string, string> = {
    "6E": "🇪🇺", "6J": "🇯🇵", "6B": "🇬🇧", "6A": "🇦🇺", "6C": "🇨🇦", "6S": "🇨🇭", "6N": "🇳🇿",
    EURUSD: "🇪🇺", GBPUSD: "🇬🇧", USDJPY: "🇯🇵", AUDUSD: "🇦🇺", USDCAD: "🇨🇦", USDCHF: "🇨🇭", NZDUSD: "🇳🇿",
    DAX: "🇩🇪", FDAX: "🇩🇪", FESX: "🇪🇺", STOXX: "🇪🇺", FTSE: "🇬🇧", Z: "🇬🇧", CAC: "🇫🇷",
    N225: "🇯🇵", NK225: "🇯🇵", NKY: "🇯🇵", HSI: "🇭🇰", XAUUSD: "🌐", XAGUSD: "🌐",
    BTC: "₿", MBT: "₿", ETH: "Ξ", SOL: "🌐", XRP: "🌐", DOGE: "🌐",
  };
  if (MAP[root]) return MAP[root];
  if (MAP[t]) return MAP[t];
  return "🇺🇸"; // US indices, energy, metals, rates, stocks…
}

const fmtPrice = (v: number | string | undefined): string | undefined => {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  if (Number.isNaN(n)) return String(v);
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/** An image or a playing video drawn as the backdrop. */
export interface CardBackdrop {
  el: CanvasImageSource;
  w: number;
  h: number;
  /** blur it (the chart screenshot with "Blur chart" on) */
  blur?: boolean;
}

/** A P&L card (a day, a week, a month, all time) instead of one trade: the same renderer, a different layout. */
export interface PnlCardData {
  /** "Daily P&L", "7-Day P&L" … (upper-cased by the renderer) */
  title: string;
  /** "Dec 20, 2026" or "Dec 14 – 20, 2026" */
  range: string;
  amount: number;
  /** return on the balance the period started with, in % (null when it is not known) */
  pct: number | null;
  trades: number;
  accounts: number;
}

/** Everything the renderer needs, as plain data. */
export interface CardSpec {
  /** set = draw the P&L layout; the trade fields below are then unused */
  pnl?: PnlCardData | null;
  /** the verified seal next to the name: blue for a lifetime plan, gold for the admin */
  badge?: "lifetime" | "admin" | null;
  options: TradeShareOptions;
  ticker: string;
  displayName: string;
  handle: string;
  dateLabel: string | null;
  long: boolean;
  returned: number;
  risk: number;
  /** Contracts / Entry / Exit rows (the Total P&L row is added by the renderer) */
  rows: Array<[string, string]>;
  line: TradeLine | null;
  bg: CardBackdrop | null;
}

export function buildCardSpec(args: {
  trade: Trade;
  options: TradeShareOptions;
  entryPrice?: number | string;
  exitPrice?: number | string;
  size?: number | string;
  /** the result worked out from the prices (futures): it replaces the typed-in amount so the card always adds up */
  calc?: { pnl: number; points: number } | null;
  displayName: string;
  handle: string;
  badge?: "lifetime" | "admin" | null;
  line: TradeLine | null;
  bg: CardBackdrop | null;
}): CardSpec {
  const { trade, options } = args;
  const rows: Array<[string, string]> = [];
  const e = fmtPrice(args.entryPrice);
  const x = fmtPrice(args.exitPrice);
  if (options.showSize && args.size !== undefined && args.size !== "") rows.push(["Contracts", String(args.size)]);
  if (options.showPrices && e) rows.push(["Entry Price", e]);
  if (options.showPrices && x) rows.push(["Exit Price", x]);
  if (options.showPrices && args.calc) rows.push(["Points", `${args.calc.points > 0 ? "+" : ""}${args.calc.points.toLocaleString("en-US", { maximumFractionDigits: 2 })}`]);
  return {
    badge: args.badge ?? null,
    options,
    ticker: trade.ticker.toUpperCase(),
    displayName: args.displayName,
    handle: args.handle,
    dateLabel: options.showDate ? new Date(trade.datetime).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : null,
    long: trade.direction === "Long",
    returned: args.calc ? args.calc.pnl : trade.returned,
    risk: trade.risked > 0 ? trade.risked : 0,
    rows,
    line: options.showLine ? args.line : null,
    bg: args.bg,
  };
}

/** The spec of a P&L card: the trade-only fields stay empty. */
export function buildPnlSpec(args: {
  pnl: PnlCardData;
  options: TradeShareOptions;
  displayName: string;
  handle: string;
  badge?: "lifetime" | "admin" | null;
  bg: CardBackdrop | null;
}): CardSpec {
  const { pnl, options } = args;
  return {
    pnl,
    badge: args.badge ?? null,
    options,
    ticker: "",
    displayName: args.displayName,
    handle: args.handle,
    dateLabel: null,
    long: true,
    returned: pnl.amount,
    risk: 0,
    rows: [],
    line: null,
    bg: args.bg,
  };
}
