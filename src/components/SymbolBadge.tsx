import { Activity, Droplet, Flame } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The square badge of a traded symbol: the company's or index's own mark where it has one (public/tickers), two flags
 * for a currency pair, a plain symbol for a commodity. Used by the News tickers, the Backtest symbol search
 * and the header of a single trade.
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

type Badge = { bg: string; mark: ReactNode; ink?: string; fill?: boolean };

const pic = (file: string, bg: string, fill = false): Badge => ({ bg, fill, mark: <img src={`/tickers/${file}`} alt="" draggable={false} /> });
const text = (bg: string, mark: string, ink = "#fff"): Badge => ({ bg, mark, ink });
const icon = (bg: string, mark: ReactNode): Badge => ({ bg, mark });
const flags = (a: string, b: string): Badge => ({
  bg: "#e9edf3",
  mark: (
    <span className="sym-pair">
      <img src={`/tickers/flag-${a}.svg`} alt="" draggable={false} />
      <img src={`/tickers/flag-${b}.svg`} alt="" draggable={false} />
    </span>
  ),
});

const NASDAQ = pic("nasdaq.png", "#ffffff");
const SP500 = text("#ffffff", "S&P", "#d6002a");
const DOW = pic("dow.png", "#ffffff");
const RUSSELL = text("#1f8f83", "RTY");
const GOLD = icon("#d29b25", <Ingots />);
const US = pic("flag-us.svg", "#b22234", true);
const SPDR = pic("spdr.png", "#0c2340");

const BADGES: Record<string, Badge> = {
  NQ: NASDAQ, MNQ: NASDAQ, NDX: NASDAQ,
  ES: SP500, MES: SP500, GSPC: SP500,
  YM: DOW, MYM: DOW, DJI: DOW,
  RTY: RUSSELL, M2K: RUSSELL, RUT: RUSSELL,
  GC: GOLD, MGC: GOLD,
  SI: icon("#8b95a5", <Ingots />),
  CL: icon("#111318", <Droplet fill="currentColor" strokeWidth={0} />),
  NG: icon("#2766c9", <Flame fill="currentColor" strokeWidth={0} />),
  VIX: pic("cboe.png", "#0b2341"),
  "^VIX": pic("cboe.png", "#0b2341"),
  DXY: US, "10Y": US, "DX-Y.NYB": US, ZB: US, ZN: US,
  SPY: SPDR, DIA: SPDR, GLD: SPDR,
  QQQ: pic("invesco.png", "#000ab9"),
  IWM: text("#111318", "IWM"),
  TLT: text("#111318", "TLT"),
  NVDA: pic("nvda.svg", "#76b900"),
  AAPL: pic("aapl.svg", "#0b0b0d"),
  MSFT: pic("msft.svg", "#ffffff"),
  AMZN: pic("amzn.svg", "#232f3e"),
  META: pic("meta.svg", "#ffffff"),
  GOOGL: pic("googl.svg", "#ffffff"),
  TSLA: pic("tsla.svg", "#cc0000"),
  AMD: pic("amd.png", "#ffffff"),
  NFLX: pic("nflx.png", "#0b0b0d"),
  JPM: pic("jpm.png", "#ffffff"),
  COIN: pic("coin.png", "#ffffff", true),
  BTC: pic("btc.svg", "transparent", true),
  ETH: pic("eth.svg", "transparent", true),
  SOL: pic("sol.svg", "transparent", true),
  XRP: pic("xrp.svg", "transparent", true),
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
  return BADGES[key] ?? BADGES[key.replace(/^\^/, "")] ?? BADGES[root] ?? text("#56647a", key.replace(/[^A-Z0-9]/g, "").slice(0, 2));
}

export function SymbolBadge({ symbol, className = "" }: { symbol: string; className?: string }) {
  const b = badgeFor(symbol);
  return (
    <i className={`sym ${b.fill ? "is-fill" : ""} ${className}`} style={{ background: b.bg, color: b.ink ?? "#fff" }} aria-hidden>
      {b.mark}
    </i>
  );
}
