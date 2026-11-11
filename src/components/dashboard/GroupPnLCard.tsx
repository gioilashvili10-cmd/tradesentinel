import { useEffect, useRef, useState } from "react";
import { Glyph } from "@/components/Glyph";
import { ArrowDownRight, ArrowUpRight, Eye, EyeOff, Share2, User } from "lucide-react";
import { toPng } from "html-to-image";
import { toast } from "sonner";

import { accountEquity, loadAccounts, type Account } from "@/lib/accounts";
import { loadTrades } from "@/lib/trades";
import { getSession } from "@/lib/auth";
import { fmtMoney } from "@/lib/format";
import { ShareablePnLCard, SHARE_VARIANTS, type ShareVariant } from "./ShareablePnLCard";
import { syncedSet } from "@/lib/storage";


function isToday(iso: string) {
  const d = new Date(iso);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}

export function GroupPnLCard() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [todayPnl, setTodayPnl] = useState(0);
  const [totalBalance, setTotalBalance] = useState(0);
  const [perAccount, setPerAccount] = useState<
    { id: string; pnl: number; equity: number }[]
  >([]);
  const [showBalance, setShowBalance] = useState(true);
  const [showUsername, setShowUsername] = useState(true);
  const [variant, setVariant] = useState<ShareVariant>(() => {
    try {
      const v = localStorage.getItem("ts-sharecard-variant");
      return v === "chill" || v === "paper" || v === "neon" ? v : "chill";
    } catch { return "chill"; }
  });
  const pickVariant = (v: ShareVariant) => { setVariant(v); syncedSet("ts-sharecard-variant", v); };

  useEffect(() => {
    const sync = () => {
      const accs = loadAccounts();
      setAccounts(accs);
      const validIds = new Set(accs.map((a) => a.id));
      const all = loadTrades();
      // Only trades belonging to existing accounts count toward balances;
      // trades from deleted accounts must not inflate totals.
      const trades = all.filter((t) => !!t.accountId && validIds.has(t.accountId));
      const todays = trades.filter((t) => isToday(t.datetime));
      setTodayPnl(todays.reduce((s, t) => s + t.returned, 0));
      const per = accs.map((a) => {
        const accTrades = trades.filter((t) => t.accountId === a.id);
        const netPnl = accTrades.reduce((s, t) => s + t.returned, 0);
        const todayForAcc = todays
          .filter((t) => t.accountId === a.id)
          .reduce((s, t) => s + t.returned, 0);
        return { id: a.id, pnl: todayForAcc, equity: accountEquity(a, netPnl) };
      });
      setPerAccount(per);
      setTotalBalance(per.reduce((s, p) => s + p.equity, 0));

    };
    sync();
    const evt = () => sync();
    window.addEventListener("ts-trades-change", evt);
    window.addEventListener("ts-accounts-change", evt);
    window.addEventListener("storage", evt);
    return () => {
      window.removeEventListener("ts-trades-change", evt);
      window.removeEventListener("ts-accounts-change", evt);
      window.removeEventListener("storage", evt);
    };
  }, []);


  const sess = getSession();
  const username = sess?.fullName || "Username";
  const handle = username.toLowerCase().replace(/\s+/g, "");
  const displayName = username.toUpperCase();
  const positive = todayPnl >= 0;
  const shareRef = useRef<HTMLDivElement>(null);
  const [sharing, setSharing] = useState(false);

  const handleShare = async () => {
    if (!shareRef.current || sharing) return;
    setSharing(true);
    try {
      const dataUrl = await toPng(shareRef.current, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: variant === "paper" ? "#f6f3ec" : variant === "chill" ? "#080909" : "#050708",
      });
      const blob = await (await fetch(dataUrl)).blob();
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success("Copied to clipboard!", { description: "Paste it anywhere to share." });
      } catch {
        // Fallback: download
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `trade-sentinel-pnl-${Date.now()}.png`;
        a.click();
        toast.success("Downloaded share card");
      }
    } catch (err) {
      console.error(err);
      toast.error("Couldn't generate image");
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="premium-card dashboard-widget overflow-hidden p-0">
      {/* Off-screen shareable card */}
      <div
        aria-hidden
        style={{ position: "fixed", left: -99999, top: 0, pointerEvents: "none", opacity: 0 }}
      >
        <ShareablePnLCard
          ref={shareRef}
          displayName={displayName}
          handle={handle}
          todayPnl={todayPnl}
          totalBalance={totalBalance}
          showBalance={showBalance}
          showUsername={showUsername}
          variant={variant}
        />
      </div>

      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-white/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground sm:text-xs">
          <span className="signal-dot h-3 w-3 shrink-0">
            <span className="signal-core h-1.5 w-1.5" />
          </span>
          <span className="truncate">Group P&amp;L Card</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label="Share card style" className="inline-flex rounded-md border border-white/10 bg-white/[0.03] p-0.5">
            {SHARE_VARIANTS.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={variant === o.id}
                onClick={() => pickVariant(o.id)}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                  variant === o.id ? "bg-primary/20 text-primary" : "text-foreground/60 hover:text-foreground"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <PillButton
            label={sharing ? "Generating…" : "Share Card"}
            icon={<Share2 className="h-3 w-3" />}
            onClick={handleShare}
            highlight
          />
          <PillButton
            label={showBalance ? "Hide Balance" : "Show Balance"}
            icon={showBalance ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            onClick={() => setShowBalance((v) => !v)}
          />
          <PillButton
            label={showUsername ? "Hide Username" : "Show Username"}
            icon={<User className="h-3 w-3" />}
            onClick={() => setShowUsername((v) => !v)}
          />
        </div>
      </div>



      {/* Body */}
      <div className="grid items-stretch gap-4 p-4 sm:gap-6 sm:p-6 lg:grid-cols-5 lg:p-8">
        {/* Left */}
        <div className="relative flex h-full min-h-[280px] flex-col overflow-hidden rounded-xl border border-white/5 bg-black/40 p-4 sm:p-6 lg:col-span-3">
          <div
            className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-60"
            style={{ background: "radial-gradient(closest-side, rgba(var(--theme-ui-rgb),0.18), transparent 70%)" }}
          />
          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <div className="icon-halo h-11 w-11 shrink-0">
                <User className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-bold tracking-tight text-foreground sm:text-xl">
                  {showUsername ? displayName : "•••••••"}
                </div>
                <div className="text-[11px] font-medium text-primary">Synced Portfolio</div>
                <div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                  @{showUsername ? handle : "•••••••"}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2 sm:block sm:border-0 sm:bg-transparent sm:p-0 sm:text-right">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Total Balance</div>
              <div className="metric-num font-mono text-base font-extrabold neon-pos sm:mt-1">
                {showBalance ? `$${totalBalance.toLocaleString()}` : "$" + "•".repeat(6)}
              </div>
            </div>
          </div>

          <div className="relative mt-6 flex flex-1 flex-col items-center justify-center pt-2 text-center sm:mt-auto sm:pt-6">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
              Today's Group P&amp;L
            </div>
            <div
              className={`metric-num mt-2 flex items-center justify-center gap-2 font-mono text-[28px] font-extrabold tabular-nums sm:text-[42px] ${
                positive ? "neon-pos" : "neon-neg"
              }`}
            >
              {fmtMoney(todayPnl)}
              {positive ? (
                <ArrowUpRight className="h-5 w-5 shrink-0 animate-pulse sm:h-6 sm:w-6" />
              ) : (
                <ArrowDownRight className="h-5 w-5 shrink-0 animate-pulse sm:h-6 sm:w-6" />
              )}
            </div>
          </div>
        </div>


        {/* Right */}
        <div className="flex h-full min-h-[240px] flex-col rounded-xl border border-white/5 bg-black/40 p-4 sm:min-h-[320px] sm:p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-foreground">Accounts</div>
            <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
              {accounts.length} total
            </span>
          </div>
          <div className="mt-3 flex-1 space-y-1.5 overflow-y-auto pr-1">
            {accounts.map((a) => {
              const entry = perAccount.find((p) => p.id === a.id);
              const pnl = entry?.pnl ?? 0;
              const equity = entry?.equity ?? accountEquity(a, 0);
              const pos = pnl >= 0;
              return (
                <div
                  key={a.id}
                  className="group flex items-center justify-between rounded-md border border-white/5 bg-white/[0.02] px-3 py-2 transition-colors hover:border-primary/30 hover:bg-primary/[0.04]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Glyph value={a.icon} className="h-[17px] w-[17px] shrink-0" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold uppercase tracking-wider text-foreground">{a.name}</div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {showBalance ? `$${equity.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "•••••"}
                        </span>
                        {!!a.payouts && a.payouts > 0 && (
                          <span className="rounded-full border border-primary/25 bg-primary/10 px-1.5 py-[1px] font-mono text-[9px] font-semibold text-primary">
                            {showBalance ? `−$${a.payouts.toLocaleString(undefined, { maximumFractionDigits: 2 })} paid out` : "payout"}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`metric-num font-mono text-xs font-extrabold tabular-nums ${pos ? "neon-pos" : "neon-neg"}`}>
                      {fmtMoney(pnl)}
                    </div>
                    <div className="text-[9px] uppercase tracking-wider text-muted-foreground">Today P&L</div>
                  </div>
                </div>
              );
            })}
            {accounts.length === 0 && (
              <div className="flex h-full items-center justify-center py-6 text-center text-xs text-muted-foreground">No accounts yet.</div>
            )}
          </div>
        </div>
      </div>


      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 px-4 py-2 text-[10px] text-muted-foreground sm:px-5">
        <span className="truncate">
          Powered by <span className="font-semibold text-foreground">Trade Sentinel</span>
        </span>
        <span className="font-mono">{new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>
      </div>

    </div>
  );
}

function PillButton({ label, icon, onClick, highlight }: { label: string; icon?: React.ReactNode; onClick?: () => void; highlight?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        highlight
          ? "inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary transition-all hover:border-primary hover:bg-primary/25 hover:shadow-[0_0_20px_-2px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]"
          : "inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-foreground/80 transition-all hover:border-primary/50 hover:bg-primary/10 hover:text-primary hover:shadow-[0_0_16px_-4px_rgba(var(--theme-ui-rgb),calc(0.5*var(--glow)))]"
      }
    >
      {icon}
      {label}
    </button>
  );

}
