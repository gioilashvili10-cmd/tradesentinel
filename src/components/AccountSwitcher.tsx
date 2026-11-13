import { useEffect, useState } from "react";
import { Glyph, glyphId, ACCOUNT_GLYPHS } from "@/components/Glyph";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  ACCOUNT_TYPE_STYLES,
  ALL_ACCOUNTS_ID,
  accountEquity,
  type Account,
  type AccountType,
  deleteAccount,
  getActiveAccountId,
  isAllAccounts,
  loadAccounts,
  overallAccount,
  onAccountsChange,
  saveAccounts,
  setActiveAccountId,
  updateAccount,
} from "@/lib/accounts";
import { loadTrades } from "@/lib/trades";
import { Banknote, ChevronDown, Globe, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { usePlanLimits } from "@/hooks/usePlanLimits";

export function AccountSwitcher() {
  const limits = usePlanLimits();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [pnlByAccount, setPnlByAccount] = useState<Record<string, number>>({});
  const [allTradesPnL, setAllTradesPnL] = useState(0);

  useEffect(() => {
    const sync = () => {
      const list = loadAccounts();
      setAccounts(list);
      setActiveId(getActiveAccountId());
      const map: Record<string, number> = {};
      let total = 0;
      const valid = new Set(list.map((a) => a.id));
      for (const t of loadTrades()) {
        // Trades from deleted accounts must not inflate current balances.
        if (!t.accountId || !valid.has(t.accountId)) continue;
        total += t.returned;
        map[t.accountId] = (map[t.accountId] ?? 0) + t.returned;
      }
      setPnlByAccount(map);
      setAllTradesPnL(total);
    };
    sync();
    const off = onAccountsChange(sync);
    window.addEventListener("ts-trades-change", sync);
    return () => {
      off();
      window.removeEventListener("ts-trades-change", sync);
    };
  }, []);


  const overall = overallAccount(accounts);
  const allActive = isAllAccounts(activeId);
  const overallPnL = allTradesPnL;
  const active = allActive
    ? overall
    : (accounts.find((a) => a.id === activeId) ?? accounts[0]);
  const activePnL = allActive ? overallPnL : (pnlByAccount[active?.id ?? ""] ?? 0);

  if (!active) return null;

  function handleDelete(e: React.MouseEvent, a: Account) {
    e.preventDefault();
    e.stopPropagation();
    if (accounts.length <= 1) {
      toast.error("You must keep at least one account.");
      return;
    }
    if (!confirm(`Delete "${a.name}"? This will not delete its trades.`)) return;
    deleteAccount(a.id);
    toast.success("Account successfully deleted");
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="group flex max-w-[52vw] items-center gap-2 rounded-md border border-border/60 bg-background/60 px-2.5 py-1.5 text-left transition-all hover:border-primary/40 hover:shadow-[0_0_16px_rgba(var(--theme-ui-rgb),calc(0.15*var(--glow)))] sm:max-w-none sm:px-3">
            <Glyph value={active.icon} className="h-[18px] w-[18px] shrink-0" />
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-[11px] font-semibold text-foreground">{active.name}</span>
              <span className="hidden font-mono text-[10px] text-muted-foreground sm:inline">${accountEquity(active, activePnL).toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
            </div>
            <span className={`hidden rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider md:inline ${ACCOUNT_TYPE_STYLES[active.type]}`}>
              {active.type}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-80 border-primary/20 bg-background">
          <DropdownMenuLabel className="flex items-center justify-between text-xs uppercase tracking-widest text-muted-foreground">
            Trading Accounts
            <span className="rounded-full border border-border/60 bg-background/60 px-2 py-0.5 text-[10px] font-semibold text-foreground/80">
              {accounts.length} Account{accounts.length === 1 ? "" : "s"}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator className="bg-border/40" />
          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault();
              setActiveAccountId(ALL_ACCOUNTS_ID);
            }}
            className="relative cursor-pointer focus:bg-primary/5"
          >
            {allActive && (
              <span className="absolute left-0 top-1/2 h-6 w-0.5 -translate-y-1/2 rounded-r-full bg-primary shadow-[0_0_8px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]" />
            )}
            <div className="flex w-full items-center gap-2 pl-1.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-primary/30 bg-primary/10 text-primary">
                <Globe className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-semibold text-foreground">
                    Overall Performance
                  </span>
                  {allActive && (
                    <span className="rounded-full bg-primary/20 px-1.5 py-0.5 text-[9px] font-bold text-primary">
                      ACTIVE
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-semibold text-amber-300">
                    ${accountEquity(overall, overallPnL).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    all {accounts.length} account{accounts.length === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
              <span
                title="Locked — this view is always available"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground/60"
              >
                <Lock className="h-3.5 w-3.5" />
              </span>
            </div>
          </DropdownMenuItem>
          <DropdownMenuSeparator className="bg-border/40" />
          {accounts.map((a) => {
            const isActive = a.id === activeId;
            return (
              <DropdownMenuItem
                key={a.id}
                onSelect={(e) => {
                  e.preventDefault();
                  setActiveAccountId(a.id);
                }}
                className="relative cursor-pointer focus:bg-primary/5"
              >
                {isActive && (
                  <span className="absolute left-0 top-1/2 h-6 w-0.5 -translate-y-1/2 rounded-r-full bg-primary shadow-[0_0_8px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]" />
                )}
                <div className="flex w-full items-center gap-2 pl-1.5">
                  <Glyph value={a.icon} className="h-5 w-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-foreground">{a.name}</span>
                      {isActive && (
                        <span className="rounded-full bg-primary/20 px-1.5 py-0.5 text-[9px] font-bold text-primary">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold text-amber-300">
                        ${accountEquity(a, pnlByAccount[a.id] ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </span>
                      {!!a.payouts && a.payouts > 0 && (
                        <span className="rounded-full border border-primary/25 bg-primary/10 px-1.5 py-[1px] font-mono text-[9px] font-semibold text-primary">
                          −${a.payouts.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${ACCOUNT_TYPE_STYLES[a.type]}`}>
                    {a.type}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setEditing(a);
                    }}
                    className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground/70 transition-colors hover:bg-primary/10 hover:text-primary"
                    aria-label={`Edit ${a.name}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDelete(e, a)}
                    disabled={accounts.length <= 1}
                    className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground/70 transition-colors hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-30"
                    aria-label={`Delete ${a.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </DropdownMenuItem>
            );
          })}
          <DropdownMenuSeparator className="bg-border/40" />
          <DropdownMenuItem onSelect={(e) => { e.preventDefault(); if (limits.canAddAccount()) setOpen(true); }} className="cursor-pointer focus:bg-primary/5">
            <div className="flex w-full items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/15 text-primary">
                <Plus className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold text-primary">Create New Account</div>
                <div className="text-[10px] text-muted-foreground">Add another trading account</div>
              </div>
            </div>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateAccountDialog open={open} onOpenChange={setOpen} />
      <EditAccountDialog
        account={editing}
        netPnL={editing ? pnlByAccount[editing.id] ?? 0 : 0}
        onClose={() => setEditing(null)}
      />
    </>
  );
}

function CreateAccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [name, setName] = useState("");
  const [balance, setBalance] = useState("10000");
  const [type, setType] = useState<AccountType>("Demo");
  const [icon, setIcon] = useState("wallet");
  const icons = ACCOUNT_GLYPHS;

  function submit() {
    if (!name.trim()) return;
    const list = loadAccounts();
    const a: Account = {
      id: crypto.randomUUID(),
      name: name.trim(),
      balance: Number(balance) || 0,
      type,
      icon,
      createdAt: new Date().toISOString(),
    };
    list.push(a);
    saveAccounts(list);
    setActiveAccountId(a.id);
    setName("");
    setBalance("10000");
    setType("Demo");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-primary/20 bg-background">
        <DialogHeader>
          <DialogTitle>Create New Account</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Account Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="FTMO Challenge" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Initial Balance ($)</Label>
              <Input type="number" value={balance} onChange={(e) => setBalance(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Account Type</Label>
              <Select value={type} onValueChange={(v) => setType(v as AccountType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Live">Live</SelectItem>
                  <SelectItem value="Funded">Funded</SelectItem>
                  <SelectItem value="Evaluation">Evaluation</SelectItem>
                  <SelectItem value="Demo">Demo</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Icon</Label>
            <div className="flex flex-wrap gap-2">
              {icons.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setIcon(e)}
                  aria-label={e}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-all ${
                    glyphId(icon) === e ? "border-primary bg-primary/15 shadow-[0_0_12px_rgba(var(--theme-ui-rgb),calc(0.3*var(--glow)))]" : "border-border/60 bg-background/40 hover:border-white/30"
                  }`}
                >
                  <Glyph value={e} className="h-[19px] w-[19px]" />
                </button>
              ))}
            </div>
          </div>
          <Button onClick={submit} className="w-full font-semibold">Create Account</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const ICONS = ACCOUNT_GLYPHS;

function EditAccountDialog({
  account,
  netPnL,
  onClose,
}: {
  account: Account | null;
  netPnL: number;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [balance, setBalance] = useState("0");
  const [type, setType] = useState<AccountType>("Demo");
  const [icon, setIcon] = useState("briefcase");
  const [payout, setPayout] = useState("");

  useEffect(() => {
    if (!account) return;
    setName(account.name);
    setBalance(String(account.balance));
    setType(account.type);
    setIcon(glyphId(account.icon));
    setPayout("");
  }, [account]);

  if (!account) return null;

  const paidOut = account.payouts ?? 0;
  const equity = accountEquity({ ...account, balance: Number(balance) || 0 }, netPnL);
  const pendingPayout = Math.max(0, Number(payout) || 0);

  function save() {
    if (!account) return;
    if (!name.trim()) {
      toast.error("Account name can't be empty.");
      return;
    }
    if (pendingPayout > equity) {
      toast.error("Payout is larger than the account equity.");
      return;
    }
    updateAccount(account.id, {
      name: name.trim(),
      balance: Number(balance) || 0,
      type,
      icon,
      payouts: paidOut + pendingPayout,
    });
    toast.success(
      pendingPayout > 0
        ? `Payout of $${pendingPayout.toLocaleString()} recorded`
        : "Account updated",
    );
    onClose();
  }

  function resetPayouts() {
    if (!account) return;
    updateAccount(account.id, { payouts: 0 });
    toast.success("Payout history cleared");
    onClose();
  }

  return (
    <Dialog open={!!account} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="border-primary/20 bg-background">
        <DialogHeader>
          <DialogTitle>Edit Account</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Account Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Starting Balance ($)</Label>
              <Input type="number" value={balance} onChange={(e) => setBalance(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Account Type</Label>
              <Select value={type} onValueChange={(v) => setType(v as AccountType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Live">Live</SelectItem>
                  <SelectItem value="Funded">Funded</SelectItem>
                  <SelectItem value="Evaluation">Evaluation</SelectItem>
                  <SelectItem value="Demo">Demo</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Icon</Label>
            <div className="flex flex-wrap gap-2">
              {ICONS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setIcon(e)}
                  aria-label={e}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-all ${
                    glyphId(icon) === e
                      ? "border-primary bg-primary/15 shadow-[0_0_12px_rgba(var(--theme-ui-rgb),calc(0.3*var(--glow)))]"
                      : "border-border/60 bg-background/40 hover:border-white/30"
                  }`}
                >
                  <Glyph value={e} className="h-[19px] w-[19px]" />
                </button>
              ))}
            </div>
          </div>

          {/* Payout */}
          <div className="space-y-2 rounded-lg border border-primary/20 bg-primary/[0.04] p-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary">
              <Banknote className="h-3.5 w-3.5" /> Record Payout
            </div>
            <Input
              type="number"
              min="0"
              value={payout}
              onChange={(e) => setPayout(e.target.value)}
              placeholder="e.g. 2500"
            />
            <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono text-[11px]">
              <div>
                <div className="text-[9px] uppercase tracking-wider text-muted-foreground">Net P&amp;L</div>
                <div className={netPnL >= 0 ? "font-bold text-primary" : "font-bold text-destructive"}>
                  {netPnL >= 0 ? "+" : "−"}${Math.abs(netPnL).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase tracking-wider text-muted-foreground">Paid Out</div>
                <div className="font-bold text-amber-300">
                  ${(paidOut + pendingPayout).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase tracking-wider text-muted-foreground">Equity</div>
                <div className="font-bold text-foreground">
                  ${(equity - pendingPayout).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </div>
              </div>
            </div>
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Payouts lower your live equity and total balance but never change your logged P&amp;L,
              win rate or R:R stats.
            </p>
            {paidOut > 0 && (
              <button
                type="button"
                onClick={resetPayouts}
                className="text-[10px] font-semibold text-destructive underline-offset-2 hover:underline"
              >
                Clear payout history (${paidOut.toLocaleString()})
              </button>
            )}
          </div>

          <Button onClick={save} className="w-full font-semibold">Save Changes</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
