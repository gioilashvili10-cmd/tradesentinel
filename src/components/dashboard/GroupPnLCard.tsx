import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Eye, EyeOff, User } from "lucide-react";
import { Card } from "@/components/ui/card";
import { loadAccounts, type Account } from "@/lib/accounts";
import { loadTrades } from "@/lib/trades";
import { getSession } from "@/lib/auth";
import { fmtMoney } from "@/lib/format";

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

  useEffect(() => {
    const sync = () => {
      const accs = loadAccounts();
      setAccounts(accs);
      const validIds = new Set(accs.map((a) => a.id));
      // Only count trades that belong to accounts that still exist. Otherwise
      // deleting an account leaves its trades inflating Today's P&L.
      const trades = loadTrades().filter((t) => !!t.accountId && validIds.has(t.accountId));
      const todays = trades.filter((t) => isToday(t.datetime));
      setTodayPnl(todays.reduce((s, t) => s + t.returned, 0));
      const per = accs.map((a) => {
        const accTrades = trades.filter((t) => t.accountId === a.id);
        const netPnl = accTrades.reduce((s, t) => s + t.returned, 0);
        const todayForAcc = todays
          .filter((t) => t.accountId === a.id)
          .reduce((s, t) => s + t.returned, 0);
        return { id: a.id, pnl: todayForAcc, equity: a.balance + netPnl };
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

  return (
    <Card className="relative overflow-hidden border-border/60 bg-[#0a0a0c]/90 p-0 backdrop-blur">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border/40 px-5 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_8px_rgba(0,255,102,0.8)]" />
          Group P&L Card
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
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
      <div className="grid gap-4 p-5 lg:grid-cols-[1.4fr_1fr]">
        {/* Left */}
        <div className="rounded-xl border border-border/40 bg-background/40 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border/60 bg-background/80 text-muted-foreground">
                <User className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xl font-bold tracking-tight text-foreground">
                  {showUsername ? displayName : "•••••••"}
                </div>
                <div className="text-[11px] font-medium text-primary">Synced Portfolio</div>
                <div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                  @{showUsername ? handle : "•••••••"}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Total Balance</div>
              <div className="metric-num mt-1 font-mono text-sm font-bold text-amber-300">
                {showBalance ? `$${totalBalance.toLocaleString()}` : "$" + "•".repeat(6)}
              </div>

            </div>
          </div>

          <div className="mt-8 text-center">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
              Today's Group P&amp;L
            </div>
            <div
              className={`metric-num mt-2 flex items-center justify-center gap-2 font-mono text-3xl font-bold tabular-nums sm:text-4xl ${
                positive ? "text-primary" : "text-destructive"
              }`}
              style={{ textShadow: positive ? "0 0 22px rgba(0,255,102,0.4)" : "0 0 22px rgba(255,51,68,0.35)" }}
            >
              {fmtMoney(todayPnl)}
              {positive ? (
                <ArrowUpRight className="h-6 w-6 animate-pulse" />
              ) : (
                <ArrowDownRight className="h-6 w-6 animate-pulse" />
              )}
            </div>

          </div>
        </div>

        {/* Right */}
        <div className="rounded-xl border border-border/40 bg-background/40 p-4">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-foreground">Accounts</div>
            <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
              {accounts.length} total
            </span>
          </div>
          <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto pr-1">
            {accounts.map((a) => {
              const entry = perAccount.find((p) => p.id === a.id);
              const pnl = entry?.pnl ?? 0;
              const equity = entry?.equity ?? a.balance;
              const pos = pnl >= 0;
              return (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-md border border-border/40 bg-background/60 px-3 py-2"
                >

                  <div className="flex min-w-0 items-center gap-2">
                    <span className="text-base">{a.icon ?? "💼"}</span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold uppercase tracking-wider text-foreground">{a.name}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">
                        {showBalance ? `$${equity.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "•••••"}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`metric-num font-mono text-xs font-bold tabular-nums ${pos ? "text-primary" : "text-destructive"}`}>
                      {fmtMoney(pnl)}
                    </div>
                    <div className="text-[9px] uppercase tracking-wider text-muted-foreground">Today P&L</div>
                  </div>

                </div>
              );
            })}
            {accounts.length === 0 && (
              <div className="py-6 text-center text-xs text-muted-foreground">No accounts yet.</div>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-border/40 px-5 py-2 text-[10px] text-muted-foreground">
        <span>
          Powered by <span className="font-semibold text-foreground">Trade Sentinel</span>
        </span>
        <span className="font-mono">{new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>
      </div>
    </Card>
  );
}

function PillButton({ label, icon, onClick }: { label: string; icon?: React.ReactNode; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background/60 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-foreground/80 transition-colors hover:border-primary/40 hover:text-primary"
    >
      {icon}
      {label}
    </button>
  );
}
