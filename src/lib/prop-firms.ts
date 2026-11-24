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
  dll?: number;
}

export interface Firm {
  id: string;
  name: string;
  /** Two-letter monogram + accent colour for the mark when no logo file is present. */
  mono: string;
  accent: string;
  market: "Futures" | "Forex / CFD";
  dd: DrawdownKind;
  /** Whether the trailing floor stops at the starting balance. */
  locks: boolean;
  /** Stages the user can pick between; "funded" has no profit target. */
  stages: ("Evaluation" | "Funded")[];
  sizes: FirmSize[];
  note?: string;
}

const pct = (size: number, t: number, m: number, d?: number): FirmSize => ({
  size,
  target: Math.round(size * t),
  mll: Math.round(size * m),
  dll: d ? Math.round(size * d) : undefined,
});

export const FIRMS: Firm[] = [
  {
    id: "topstep", name: "Topstep", mono: "TS", accent: "#4ade80", market: "Futures", dd: "eod", locks: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 50_000, target: 3000, mll: 2000, dll: 1000 },
      { size: 100_000, target: 6000, mll: 3000, dll: 2000 },
      { size: 150_000, target: 9000, mll: 4500, dll: 3000 },
    ],
    note: "Trailing max loss locks at the starting balance.",
  },
  {
    id: "apex", name: "Apex Trader Funding", mono: "AP", accent: "#f87171", market: "Futures", dd: "eod", locks: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 25_000, target: 1500, mll: 1000, dll: 500 },
      { size: 50_000, target: 3000, mll: 2000, dll: 1000 },
      { size: 100_000, target: 6000, mll: 3000, dll: 1500 },
      { size: 150_000, target: 9000, mll: 4000, dll: 2000 },
    ],
  },
  {
    id: "tradeify", name: "Tradeify", mono: "TF", accent: "#38bdf8", market: "Futures", dd: "eod", locks: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 25_000, target: 1500, mll: 1000 },
      { size: 50_000, target: 3000, mll: 2000 },
      { size: 100_000, target: 6000, mll: 3000 },
      { size: 150_000, target: 9000, mll: 4500 },
    ],
  },
  {
    id: "mffu", name: "My Funded Futures", mono: "MF", accent: "#a78bfa", market: "Futures", dd: "eod", locks: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 25_000, target: 1500, mll: 1000 },
      { size: 50_000, target: 3000, mll: 2000 },
      { size: 100_000, target: 6000, mll: 3000 },
      { size: 150_000, target: 9000, mll: 4500 },
    ],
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
  },
  {
    id: "lucid", name: "Lucid Trading", mono: "LU", accent: "#2dd4bf", market: "Futures", dd: "eod", locks: true, stages: ["Evaluation", "Funded"],
    sizes: [
      { size: 25_000, target: 1250, mll: 1000 },
      { size: 50_000, target: 3000, mll: 2000 },
      { size: 100_000, target: 6000, mll: 3000 },
      { size: 150_000, target: 9000, mll: 4500 },
    ],
  },
  {
    id: "ftmo", name: "FTMO", mono: "FT", accent: "#60a5fa", market: "Forex / CFD", dd: "static", locks: false, stages: ["Evaluation", "Funded"],
    sizes: [10_000, 25_000, 50_000, 100_000, 200_000].map((s) => pct(s, 0.1, 0.1, 0.05)),
    note: "Challenge: 10% target · max loss 10% · daily loss 5%.",
  },
  {
    id: "fundednext", name: "FundedNext", mono: "FN", accent: "#c084fc", market: "Forex / CFD", dd: "static", locks: false, stages: ["Evaluation", "Funded"],
    sizes: [6_000, 15_000, 25_000, 50_000, 100_000, 200_000].map((s) => pct(s, 0.1, 0.1, 0.05)),
    note: "Phase 1: 10% target · max loss 10% · daily loss 5%.",
  },
];

export const firmById = (id?: string | null) => FIRMS.find((f) => f.id === id);

/** Rules for a firm + size + stage (a funded account has no profit target). */
export function rulesFor(firm: Firm, size: FirmSize, stage: "Evaluation" | "Funded"): AccountRules {
  return { target: stage === "Evaluation" ? size.target : 0, mll: size.mll, dll: size.dll, dd: firm.dd };
}

export const fmtSize = (n: number) => (n >= 1000 ? `${n / 1000}K` : String(n));

export const DD_LABEL: Record<DrawdownKind, string> = {
  static: "Static",
  eod: "End-of-day trailing",
  intraday: "Intraday trailing",
};
