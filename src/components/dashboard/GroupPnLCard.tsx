import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDownRight, ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

import { accountEquity, loadAccounts } from "@/lib/accounts";
import { loadTrades, type Trade } from "@/lib/trades";


const reducedMotion = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};

/** Eased count-up so the hero figure glides to its new value. */
function useTween(target: number, ms = 800) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reducedMotion()) { from.current = target; setV(target); return; }
    const a = from.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const cur = a + (target - a) * (1 - Math.pow(1 - k, 3));
      from.current = cur;
      setV(cur);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

const usd = (n: number, signed = false) => {
  const sign = n > 0 && signed ? "+" : n < 0 ? "−" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

type Period = "today" | "week" | "month" | "all";
const PERIODS: Array<{ id: Period; label: string }> = [
  { id: "today", label: "Today's P&L" },
  { id: "week", label: "7-day P&L" },
  { id: "month", label: "30-day P&L" },
  { id: "all", label: "All-time P&L" },
];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
function inPeriod(iso: string, p: Period) {
  if (p === "all") return true;
  const t = new Date(iso).getTime();
  const today = startOfDay(new Date());
  const from = p === "today" ? today : today - (p === "week" ? 6 : 29) * 86_400_000;
  return t >= from && t < today + 86_400_000;
}

/** The profit and loss figure for a period (today by default): one big number, no frame. */
export function GroupPnLCard() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [totalBalance, setTotalBalance] = useState(0);
  const [period, setPeriod] = useState<Period>(() => {
    try {
      const v = localStorage.getItem("ts-pnl-period");
      return v === "week" || v === "month" || v === "all" ? v : "today";
    } catch {
      return "today";
    }
  });

  useEffect(() => {
    const sync = () => {
      const accs = loadAccounts();
      const validIds = new Set(accs.map((a) => a.id));
      // Only trades belonging to existing accounts count toward balances;
      // trades from deleted accounts must not inflate totals.
      const valid = loadTrades().filter((t) => !!t.accountId && validIds.has(t.accountId));
      setTrades(valid);
      setTotalBalance(
        accs.reduce((sum, a) => {
          const net = valid.filter((t) => t.accountId === a.id).reduce((s, t) => s + t.returned, 0);
          return sum + accountEquity(a, net);
        }, 0),
      );
    };
    sync();
    window.addEventListener("ts-trades-change", sync);
    window.addEventListener("ts-accounts-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("ts-trades-change", sync);
      window.removeEventListener("ts-accounts-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const inRange = useMemo(() => trades.filter((t) => inPeriod(t.datetime, period)), [trades, period]);
  const pnl = Math.round(inRange.reduce((s, t) => s + t.returned, 0) * 100) / 100;
  const wins = inRange.filter((t) => t.returned > 0).length;
  const losses = inRange.filter((t) => t.returned < 0).length;
  const shown = useTween(pnl);
  const tone = pnl > 0 ? "pos" : pnl < 0 ? "neg" : "flat";
  // balance at the start of the period: today's balance minus what the period made
  const startBal = totalBalance - pnl;
  const pct = startBal > 0 ? (pnl / startBal) * 100 : 0;
  const [heroInt, heroDec] = Math.abs(shown).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(".");
  const heroSign = shown > 0.004 ? "+" : shown < -0.004 ? "−" : "";
  const label = PERIODS.find((p) => p.id === period)!.label;

  const pick = (p: Period) => {
    setPeriod(p);
    try {
      localStorage.setItem("ts-pnl-period", p);
    } catch {
      /* ignore */
    }
  };

  return (
    <section className="gp-card gp-bare" data-tone={tone} aria-label={label}>
      <DropdownMenu>
        <DropdownMenuTrigger className="gp-label" aria-label="Change period">
          {label}
          <ChevronDown className="h-3.5 w-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center">
          {PERIODS.map((p) => (
            <DropdownMenuItem key={p.id} onSelect={() => pick(p.id)} className={p.id === period ? "font-semibold" : ""}>
              {p.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="gp-figure-row">
        <div className={`metric-num gp-hero-num ${pnl > 0 ? "neon-pos" : pnl < 0 ? "neon-neg" : "gp-flat"}`} aria-label={usd(pnl, true)}>
          <span className="gp-sign">{heroSign}</span>
          <span className="gp-cur">$</span>
          {heroInt}
          <span className="gp-dec">.{heroDec}</span>
        </div>
      </div>

      <div className="gp-pills">
        <span className="gp-pill metric-num">
          {wins}W / {losses}L
        </span>
        {inRange.length > 0 && (
          <span className={`gp-pill gp-pill-${tone} metric-num`}>
            {pnl < 0 ? <ArrowDownRight className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
            {`${Math.round(pct * 100) > 0 ? "+" : Math.round(pct * 100) < 0 ? "−" : ""}${Math.abs(pct).toFixed(2)}%`}
          </span>
        )}
        <Link to="/log" className="gp-pill gp-pill-cta">
          Log a trade
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <div className="gp-rule" aria-hidden />
    </section>
  );
}
