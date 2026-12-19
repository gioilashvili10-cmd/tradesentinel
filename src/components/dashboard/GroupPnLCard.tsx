import { useEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

import { accountEquity, loadAccounts } from "@/lib/accounts";
import { loadTrades } from "@/lib/trades";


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

const sameDay = (iso: string) => {
  const d = new Date(iso);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
};

/** Just today's profit and loss, as one big figure: no frame, no chart, nothing else. */
export function GroupPnLCard() {
  const [todayPnl, setTodayPnl] = useState(0);
  const [todayCount, setTodayCount] = useState(0);
  const [totalBalance, setTotalBalance] = useState(0);

  useEffect(() => {
    const sync = () => {
      const accs = loadAccounts();
      const validIds = new Set(accs.map((a) => a.id));
      // Only trades belonging to existing accounts count toward balances;
      // trades from deleted accounts must not inflate totals.
      const trades = loadTrades().filter((t) => !!t.accountId && validIds.has(t.accountId));
      const todays = trades.filter((t) => sameDay(t.datetime));
      setTodayPnl(Math.round(todays.reduce((s, t) => s + t.returned, 0) * 100) / 100);
      setTodayCount(todays.length);
      setTotalBalance(
        accs.reduce((sum, a) => {
          const net = trades.filter((t) => t.accountId === a.id).reduce((s, t) => s + t.returned, 0);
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

  const shown = useTween(todayPnl);
  const tone = todayPnl > 0 ? "pos" : todayPnl < 0 ? "neg" : "flat";
  const startBal = totalBalance - todayPnl;
  const pct = startBal > 0 ? (todayPnl / startBal) * 100 : 0;
  const [heroInt, heroDec] = Math.abs(shown).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(".");
  const heroSign = shown > 0.004 ? "+" : shown < -0.004 ? "−" : "";

  return (
    <section className="gp-card gp-bare" data-tone={tone} aria-label="Today's profit and loss">
      <div className="gp-figure-row">
        <div className={`metric-num gp-hero-num ${todayPnl > 0 ? "neon-pos" : todayPnl < 0 ? "neon-neg" : "gp-flat"}`} aria-label={usd(todayPnl, true)}>
          <span className="gp-sign">{heroSign}</span>
          <span className="gp-cur">$</span>
          {heroInt}
          <span className="gp-dec">.{heroDec}</span>
        </div>
        {todayCount > 0 && (
          <span className={`gp-chip gp-chip-${tone}`}>
            {todayPnl < 0 ? <ArrowDownRight className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
            {`${Math.round(pct * 100) > 0 ? "+" : Math.round(pct * 100) < 0 ? "−" : ""}${Math.abs(pct).toFixed(2)}%`}
          </span>
        )}
      </div>
    </section>
  );
}
