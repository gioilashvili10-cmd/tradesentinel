/**
 * Prop-firm presets: pick a firm and a size, the rules fill themselves in.
 * Values follow each firm's published evaluation terms at the time of writing and are only a starting point —
 * every number can be edited on the account afterwards, because firms change their terms often.
 */

export type DrawdownKind = "static" | "eod" | "intraday";

export interface AccountRules {
  /** Profit target in $ (0 / undefined = none, e.g. a funded account). */
  target?: number;
  /** Max loss limit in $ (MLL). Trailing or static depending on `dd`. */
  mll?: number;
  /** Daily loss limit in $ (DLL). Undefined = the firm has none. */
  dll?: number;
  /** static: floor never moves · eod: trails the end-of-day high · intraday: trails every new high. */
  dd?: DrawdownKind;
}

export interface FirmSize {
  size: number;
  target: number;
  mll: number;
  /** Daily loss limit in $ that applies from the start (evaluation and funded). */
  dll?: number;
  /** A daily loss limit that only applies once the account is funded (none in the evaluation). */
  dllFunded?: number;
}

export type Market = "Futures" | "Forex / CFD";

/** The rules that depend on which market an account is in (some firms run a futures arm and a CFD arm). */
export interface MarketRules {
  market: Market;
  dd: DrawdownKind;
  /** Whether the trailing floor stops at the starting balance. */
  locks: boolean;
  /** The daily limit is the trader's choice (picked at purchase or a platform setting), so it starts switched off. */
  dllOptional?: boolean;
  sizes: FirmSize[];
  note?: string;
}

export interface Firm extends MarketRules {
  id: string;
  name: string;
  /** Two-letter monogram + accent colour for the mark when no logo file is present. */
  mono: string;
  accent: string;
  /** Stages the user can pick between; "funded" has no profit target. */
  stages: ("Evaluation" | "Funded")[];
  /** Set when the firm also offers the other market: the same firm, a second set of rules. */
  alt?: MarketRules;
}

/** Markets a firm offers, main one first. */
export const marketsOf = (f: Firm): Market[] => (f.alt ? [f.market, f.alt.market] : [f.market]);

/** The firm as it applies in one market (a firm with a single market ignores the argument). */
export function withMarket(f: Firm, m: Market): Firm {
  return f.alt && f.alt.market === m ? { ...f, ...f.alt, alt: f.alt } : f;
}

export const MARKET_SHORT: Record<Market, string> = { Futures: "Futures", "Forex / CFD": "CFD" };

const pct = (size: number, t: number, m: number, d?: number): FirmSize => ({
  size,
  target: Math.round(size * t),
  mll: Math.round(size * m),
  dll: d ? Math.round(size * d) : undefined,
});

export const FIRMS: Firm[] = [
  {
    id: "topstep", name: "Topstep", mono: "TS", accent: "#4ade80", market: "Futures", dd: "eod", locks: true, dllOptional: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 50_000, target: 3000, mll: 2000, dll: 1000 },
      { size: 100_000, target: 6000, mll: 3000, dll: 2000 },
      { size: 150_000, target: 9000, mll: 4500, dll: 3000 },
    ],
    note: "Trailing max loss locks at the starting balance. The daily limit is optional: it is chosen at purchase (and TopstepX has none).",
  },
  {
    id: "apex", name: "Apex Trader Funding", mono: "AP", accent: "#f87171", market: "Futures", dd: "eod", locks: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 25_000, target: 1500, mll: 1000, dll: 500, dllFunded: 500 },
      { size: 50_000, target: 3000, mll: 2000, dll: 1000, dllFunded: 1000 },
      { size: 100_000, target: 6000, mll: 3000, dll: 1500, dllFunded: 1750 },
      { size: 150_000, target: 9000, mll: 4000, dll: 2000, dllFunded: 2500 },
    ],
    note: "End-of-day account (the Intraday version has no daily limit). On a funded account the daily limit starts at the level shown and grows with your balance.",
  },
  {
    id: "tradeify", name: "Tradeify", mono: "TF", accent: "#38bdf8", market: "Futures", dd: "eod", locks: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 25_000, target: 1500, mll: 1000 },
      { size: 50_000, target: 3000, mll: 2000 },
      { size: 100_000, target: 6000, mll: 3000 },
      { size: 150_000, target: 9000, mll: 4500 },
    ],
    note: "Select plan: end-of-day max loss, no daily limit. The Growth plan has a larger max loss at 100K/150K and a daily limit.",
  },
  {
    id: "mffu", name: "My Funded Futures", mono: "MF", accent: "#a78bfa", market: "Futures", dd: "eod", locks: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 25_000, target: 1500, mll: 1000 },
      { size: 50_000, target: 3000, mll: 2000 },
      { size: 100_000, target: 6000, mll: 3000 },
      { size: 150_000, target: 9000, mll: 4500 },
    ],
    note: "No daily loss limit on any plan; the max loss is the only floor.",
  },
  {
    id: "tpt", name: "Take Profit Trader", mono: "TP", accent: "#fbbf24", market: "Futures", dd: "eod", locks: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 25_000, target: 1500, mll: 1500 },
      { size: 50_000, target: 3000, mll: 2000 },
      { size: 75_000, target: 4500, mll: 2500 },
      { size: 100_000, target: 6000, mll: 3000 },
      { size: 150_000, target: 9000, mll: 4500 },
    ],
    note: "No daily loss limit in any phase; the max loss is the only floor.",
  },
  {
    id: "lucid", name: "Lucid Trading", mono: "LU", accent: "#2dd4bf", market: "Futures", dd: "eod", locks: true, dllOptional: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 25_000, target: 1250, mll: 1000, dll: 600 },
      { size: 50_000, target: 3000, mll: 2000, dll: 1200 },
      { size: 100_000, target: 6000, mll: 3000, dll: 1800 },
      { size: 150_000, target: 9000, mll: 4500, dll: 2700 },
    ],
    note: "The daily limit is optional: you pick the version with or without it at checkout (it is soft: hitting it only locks you out for the day).",
  },
  {
    id: "alpha", name: "Alpha Futures", mono: "AF", accent: "#fb923c", market: "Futures", dd: "eod", locks: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 50_000, target: 3000, mll: 2000, dllFunded: 1000 },
      { size: 100_000, target: 6000, mll: 3000, dllFunded: 2000 },
      { size: 150_000, target: 9000, mll: 4500, dllFunded: 3000 },
    ],
    note: "Standard plan: end-of-day max loss, no daily limit in the evaluation (a daily guard applies once funded), 50% consistency rule. Zero and Advanced plans have different numbers.",
  },
  {
    id: "ftmo", name: "FTMO", mono: "FT", accent: "#60a5fa", market: "Forex / CFD", dd: "static", locks: false, stages: ["Evaluation", "Funded"],
    sizes: [10_000, 25_000, 50_000, 100_000, 200_000].map((s) => pct(s, 0.1, 0.1, 0.05)),
    note: "Challenge: 10% target · max loss 10% · daily loss 5%.",
    alt: {
      market: "Futures", dd: "eod", locks: true,
      sizes: [
        { size: 50_000, target: 3000, mll: 2000, dllFunded: 1000 },
        { size: 100_000, target: 6000, mll: 3000, dllFunded: 2000 },
        { size: 150_000, target: 9000, mll: 4500, dllFunded: 3000 },
      ],
      note: "Growth plan: end-of-day max loss, no daily limit in the evaluation (a soft one once funded). The Pro plan has a larger max loss and a hard daily limit.",
    },
  },
  {
    id: "fundednext", name: "FundedNext", mono: "FN", accent: "#c084fc", market: "Forex / CFD", dd: "static", locks: false, stages: ["Evaluation", "Funded"],
    sizes: [6_000, 15_000, 25_000, 50_000, 100_000, 200_000].map((s) => pct(s, 0.08, 0.1, 0.05)),
    note: "Stellar 2-Step, phase 1: 8% target · max loss 10% · daily loss 5%.",
    alt: {
      market: "Futures", dd: "eod", locks: true,
      sizes: [
        { size: 50_000, target: 2500, mll: 1500 },
        { size: 100_000, target: 5000, mll: 2500 },
        { size: 150_000, target: 8000, mll: 4000 },
      ],
      note: "Flex challenge: end-of-day max loss that locks near the start, no daily limit. Other FundedNext futures plans have different numbers.",
    },
  },
  {
    id: "gft", name: "GOAT Funded Trader", mono: "GF", accent: "#e5e7eb", market: "Forex / CFD", dd: "static", locks: false, stages: ["Evaluation", "Funded"],
    sizes: [5_000, 10_000, 25_000, 50_000, 100_000, 150_000].map((s) => pct(s, 0.08, 0.1, 0.04)),
    note: "2-Step GOAT, phase 1: 8% target · max loss 10% · daily loss 4%. Other GOAT models use different numbers.",
    alt: {
      market: "Futures", dd: "eod", locks: true,
      sizes: [
        { size: 50_000, target: 3000, mll: 2000 },
        { size: 100_000, target: 6000, mll: 3000 },
        { size: 150_000, target: 9000, mll: 4500 },
      ],
      note: "EOD challenge: end-of-day max loss that locks at the start, no daily limit in the evaluation.",
    },
  },
  {
    id: "the5ers", name: "The5ers", mono: "5%", accent: "#34d399", market: "Futures", dd: "eod", locks: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 25_000, target: 1500, mll: 750 },
      { size: 50_000, target: 3000, mll: 1500 },
    ],
    note: "Futures evaluation: 6% target · max loss 3% end-of-day, no hidden daily limit.",
    alt: {
      market: "Forex / CFD", dd: "static", locks: false,
      sizes: [5_000, 10_000, 20_000, 100_000].map((s) => pct(s, 0.08, 0.1, 0.05)),
      note: "High Stakes, step 1: 8% target · max loss 10% · daily loss 5%.",
    },
  },
];

export const firmById = (id?: string | null) => FIRMS.find((f) => f.id === id);

/** The firm's own daily loss limit for a size and stage (undefined = the firm has none). */
export const firmDll = (size: FirmSize, stage: "Evaluation" | "Funded"): number | undefined =>
  stage === "Funded" ? size.dllFunded ?? size.dll : size.dll;

/** Rules for a firm + size + stage (a funded account has no profit target). */
export function rulesFor(firm: Firm, size: FirmSize, stage: "Evaluation" | "Funded"): AccountRules {
  return { target: stage === "Evaluation" ? size.target : 0, mll: size.mll, dll: firmDll(size, stage), dd: firm.dd };
}

export const fmtSize = (n: number) => (n >= 1000 ? `${n / 1000}K` : String(n));

export const DD_LABEL: Record<DrawdownKind, string> = {
  static: "Static",
  eod: "End-of-day trailing",
  intraday: "Intraday trailing",
};
