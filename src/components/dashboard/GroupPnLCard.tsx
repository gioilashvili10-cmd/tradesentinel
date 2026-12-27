import { syncedSet } from "@/lib/storage";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronDown, Share2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

import { accountEquity, loadAccounts } from "@/lib/accounts";
import { loadTrades, type Trade } from "@/lib/trades";
import type { PnlCardData } from "@/lib/shareCard/model";
import { money, periodFacts } from "./overview/dashStats";

// the share dialog (canvas renderer, video export) is only fetched when someone opens it
const ShareDialog = lazy(() => import("@/components/journal/TradeShareDialog").then((m) => ({ default: m.TradeShareDialog })));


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
const CARD_TITLES: Record<Period, string> = { today: "Daily P&L", week: "7-Day P&L", month: "30-Day P&L", all: "All-Time P&L" };

/** "Dec 20, 2026" · "Dec 14 – 20, 2026" · "Nov 21 – Dec 20, 2026" · "Dec 30, 2025 – Jan 4, 2026" */
function rangeLabel(a: Date, b: Date): string {
  const md = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (a.toDateString() === b.toDateString()) return `${md(a)}, ${a.getFullYear()}`;
  if (a.getFullYear() !== b.getFullYear()) return `${md(a)}, ${a.getFullYear()} – ${md(b)}, ${b.getFullYear()}`;
  if (a.getMonth() === b.getMonth()) return `${md(a)} – ${b.getDate()}, ${b.getFullYear()}`;
  return `${md(a)} – ${md(b)}, ${b.getFullYear()}`;
}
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
  const shown = useTween(pnl);
  const tone = pnl > 0 ? "pos" : pnl < 0 ? "neg" : "flat";
  // balance at the start of the period: today's balance minus what the period made
  const startBal = totalBalance - pnl;
  const pct = startBal > 0 ? (pnl / startBal) * 100 : 0;
  const heroInt = Math.abs(shown).toLocaleString("en-US", { maximumFractionDigits: 0 });
  const heroSign = shown > 0.004 ? "+" : shown < -0.004 ? "−" : "";
  const label = PERIODS.find((p) => p.id === period)!.label;
  const facts = useMemo(() => periodFacts(trades, inRange), [trades, inRange]);

  // what the share card shows: the same figure, the dates it covers, and how many accounts / trades made it
  const [shareOpen, setShareOpen] = useState(false);
  const [shareSeen, setShareSeen] = useState(false);
  const card = useMemo<PnlCardData>(() => {
    const today = new Date();
    const dates = inRange.map((t) => new Date(t.datetime).getTime()).filter((n) => !Number.isNaN(n));
    let from = today;
    let to = today;
    if (period === "week") from = new Date(startOfDay(today) - 6 * 86_400_000);
    else if (period === "month") from = new Date(startOfDay(today) - 29 * 86_400_000);
    else if (period === "all" && dates.length) {
      from = new Date(Math.min(...dates));
      to = new Date(Math.max(...dates));
    }
    return {
      title: CARD_TITLES[period],
      range: rangeLabel(from, to),
      amount: pnl,
      pct: startBal > 0 ? Math.round(pct * 100) / 100 : null,
      trades: inRange.length,
      accounts: new Set(inRange.map((t) => t.accountId)).size,
    };
  }, [inRange, period, pnl, pct, startBal]);

  const pick = (p: Period) => {
    setPeriod(p);
    try {
      syncedSet("ts-pnl-period", p);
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
        <DropdownMenuContent align="center" sideOffset={10} className="gp-menu">
          {PERIODS.map((p) => (
            <DropdownMenuItem key={p.id} onSelect={() => pick(p.id)} className="gp-menu-item" data-active={p.id === period ? "true" : undefined}>
              {p.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="gp-figure-row">
        <div className={`metric-num gp-hero-num ${pnl > 0 ? "neon-pos" : pnl < 0 ? "neon-neg" : "gp-flat"}`} aria-label={usd(pnl, true)} style={{ ["--gp-n" as string]: heroSign.length + 1 + heroInt.length }}>
          <span className="gp-aff">
            <span className="gp-sign">{heroSign}</span>
            <span className="gp-cur">$</span>
          </span>
          {heroInt}
          {/* invisible twin of the sign + $ on the right, so the digits themselves sit at the exact centre at any length */}
          <span className="gp-aff gp-aff-ghost" aria-hidden>
            <span className="gp-sign">{heroSign}</span>
            <span className="gp-cur">$</span>
          </span>
        </div>
      </div>

      <div className="gp-pills">
        {inRange.length > 0 && (
          <span className={`gp-pill gp-pill-${tone} metric-num`}>
            {pnl < 0 ? <ArrowDownRight className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
            {`${Math.round(pct * 100) > 0 ? "+" : Math.round(pct * 100) < 0 ? "−" : ""}${Math.abs(pct).toFixed(2)}%`}
          </span>
        )}
        <button type="button" className="gp-share" onClick={() => { setShareSeen(true); setShareOpen(true); }} aria-label="Share this P&L as a card or video">
          <Share2 className="h-3.5 w-3.5" />
          Share
        </button>
      </div>
      {shareSeen && (
        <Suspense fallback={null}>
          <ShareDialog trade={null} pnl={card} open={shareOpen} onClose={() => setShareOpen(false)} />
        </Suspense>
      )}
      {inRange.length > 0 && (
        <p className="gp-facts">
          {facts.streak > 0 && <span>{facts.streak} consecutive {facts.streakWon ? (facts.streak === 1 ? "win" : "wins") : facts.streak === 1 ? "loss" : "losses"}</span>}
          <span>Peak drawdown {money(facts.drawdown, { cents: true })}</span>
          {facts.top && <span>Top trade: {money(facts.top.returned, { signed: true })} ({facts.top.ticker})</span>}
        </p>
      )}
    </section>
  );
}
