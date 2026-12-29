import { Activity, Flame } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The mark of a traded symbol: the company's or index's own logo where it has one (public/tickers), two flags for a
 * currency pair, a plain symbol for a commodity. It stands bare on whatever is behind it, with no tile or outline.
 * Used by the News tickers, the Backtest symbol search and the header of a single trade.
 */

/** Two bars of bullion, one resting on the other. */
function Ingots() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M8.6 5h6.8l2.1 6.2h-11z" />
      <path d="M3.9 12.8h6.6l1.9 6.2H2z" />
      <path d="M13.5 12.8h6.6l1.9 6.2H11.6z" />
    </svg>
  );
}

/** An oil barrel with a drop cut out of it: crude. */
function Barrel() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <rect x="4.6" y="1.8" width="14.8" height="2.6" rx="1.3" />
      <rect x="4.6" y="19.6" width="14.8" height="2.6" rx="1.3" />
      <path fillRule="evenodd" d="M6 5.3h12c1.200 2.100 1.800 4.300 1.800 6.700s-.6 4.600-1.800 6.700H6c-1.200-2.100-1.800-4.300-1.800-6.700S4.800 7.400 6 5.300zM12 7.400c-1.900 2.400-3.100 4.300-3.100 5.900a3.100 3.100 0 0 0 6.200 0c0-1.600-1.200-3.500-3.100-5.900z" />
    </svg>
  );
}

type Badge = { mark: ReactNode; ink?: string; shape?: "round" | "wide" };

const pic = (file: string, shape?: Badge["shape"]): Badge => ({ shape, mark: <img src={`/tickers/${file}`} alt="" draggable={false} /> });
/** A one-colour logo, painted in `ink` or, without one, in the colour of the text around it so it shows on any theme. */
const mono = (file: string, ink?: string, shape?: Badge["shape"]): Badge => ({
  ink,
  shape,
  mark: <span className="sym-mono" style={{ maskImage: `url(/tickers/${file})`, WebkitMaskImage: `url(/tickers/${file})` }} />,
});
const text = (mark: string, ink?: string): Badge => ({ mark, ink });
const icon = (mark: ReactNode, ink?: string): Badge => ({ mark, ink });
const flags = (a: string, b: string): Badge => ({
  shape: "wide",
  mark: (
    <span className="sym-pair">
      <img src={`/tickers/flag-${a}.svg`} alt="" draggable={false} />
      <img src={`/tickers/flag-${b}.svg`} alt="" draggable={false} />
    </span>
  ),
});

const NASDAQ = pic("nasdaq.png", "wide");
const SP500 = text("S&P", "#e8213c");
const DOW = pic("dow.png");
const RUSSELL = text("RTY", "#1f9c8e");
const GOLD = icon(<Ingots />, "#d8a12a");
const US = pic("flag-us.svg", "round");
const SPDR = mono("spdr.png", undefined, "wide");

const BADGES: Record<string, Badge> = {
  NQ: NASDAQ, MNQ: NASDAQ, NDX: NASDAQ,
  ES: SP500, MES: SP500, GSPC: SP500,
  YM: DOW, MYM: DOW, DJI: DOW,
  RTY: RUSSELL, M2K: RUSSELL, RUT: RUSSELL,
  GC: GOLD, MGC: GOLD,
  SI: icon(<Ingots />, "#97a1b2"),
  CL: icon(<Barrel />, "#e2743b"),
  NG: icon(<Flame fill="currentColor" strokeWidth={0} />, "#2f7de0"),
  VIX: mono("cboe.png", undefined, "wide"),
  "^VIX": mono("cboe.png", undefined, "wide"),
  DXY: US, "10Y": US, "DX-Y.NYB": US, ZB: US, ZN: US,
  SPY: SPDR, DIA: SPDR, GLD: SPDR,
  QQQ: mono("invesco.png", undefined, "wide"),
  IWM: text("IWM"),
  TLT: text("TLT"),
  NVDA: mono("nvda.svg", "#76b900", "wide"),
  AAPL: mono("aapl.svg"),
  MSFT: pic("msft.svg"),
  AMZN: mono("amzn.svg"),
  META: pic("meta.svg", "wide"),
  GOOGL: pic("googl.svg"),
  TSLA: mono("tsla.svg", "#e82127"),
  AMD: pic("amd.png"),
  NFLX: pic("nflx.png"),
  JPM: pic("jpm.png"),
  COIN: pic("coin.png", "round"),
  BTC: pic("btc.svg", "round"),
  ETH: pic("eth.svg", "round"),
  SOL: pic("sol.svg", "round"),
  XRP: pic("xrp.svg", "round"),
  EURUSD: flags("eu", "us"), GBPUSD: flags("gb", "us"), USDJPY: flags("us", "jp"), AUDUSD: flags("au", "us"),
  USDCAD: flags("us", "ca"), USDCHF: flags("us", "ch"), NZDUSD: flags("nz", "us"), EURJPY: flags("eu", "jp"), GBPJPY: flags("gb", "jp"),
};

/**
 * "NQ=F", "EURUSD=X", "EUR/USD", "BTC-USD", "^GSPC" and plain "NQ" all name the same badge, and so do the ways a
 * journal writes a futures contract: "NQH6", "MNQZ2026", "ES1!", "NQ 03-26".
 */
function badgeFor(symbol: string): Badge {
  const key = symbol.trim().toUpperCase().split(/\s/)[0]!.replace(/\//g, "").replace(/=F$|=X$|-USD$|\d!$/, "");
  const root = key.replace(/[FGHJKMNQUVXZ]\d{1,4}$/, "");
  return BADGES[key] ?? BADGES[key.replace(/^\^/, "")] ?? BADGES[root] ?? text(key.replace(/[^A-Z0-9]/g, "").slice(0, 2));
}

export function SymbolBadge({ symbol, className = "" }: { symbol: string; className?: string }) {
  const b = badgeFor(symbol);
  return (
    <i className={`sym ${b.shape ? `is-${b.shape}` : ""} ${className}`} style={b.ink ? { color: b.ink } : undefined} aria-hidden>
      {b.mark}
    </i>
  );
}
