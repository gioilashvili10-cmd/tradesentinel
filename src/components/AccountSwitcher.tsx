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
  archiveAccount,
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
import { DD_LABEL, type DrawdownKind } from "@/lib/prop-firms";
import { CreateAccountDialog } from "@/components/CreateAccountDialog";
import { FirmMark } from "@/components/FirmMark";
import { Archive, Banknote, Globe, Pencil, Plus, Trash2 } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

const TYPE_DOT: Record<AccountType, string> = {
  Live: "bg-primary",
  Funded: "bg-primary",
  Evaluation: "bg-amber-300",
  Demo: "bg-muted-foreground/60",
};

export function AccountSwitcher() {
  const navigate = useNavigate();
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


  const visible = accounts.filter((a) => !a.archived);
  const archivedCount = accounts.length - visible.length;
  const overall = overallAccount(accounts);
  const allActive = isAllAccounts(activeId);
  const overallPnL = allTradesPnL;
  const active = allActive
    ? overall
    : (visible.find((a) => a.id === activeId) ?? visible[0] ?? accounts[0]);
  const activePnL = allActive ? overallPnL : (pnlByAccount[active?.id ?? ""] ?? 0);

  // A brand-new user has no account yet: offer the way to make the first one (otherwise nothing can be journaled).
  if (!active) {
    return (
      <>
        <button type="button" className="isl-chip" onClick={() => setOpen(true)} style={{ boxShadow: "0 0 0 1px rgba(var(--theme-ui-rgb), 0.35)", background: "rgba(var(--theme-ui-rgb), 0.08)" }}>
          <Plus className="h-[13px] w-[13px] shrink-0" />
          <span className="isl-name">Add your first account</span>
        </button>
        <CreateAccountDialog open={open} onOpenChange={setOpen} />
      </>
    );
  }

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

  function handleArchive(e: React.MouseEvent, a: Account) {
    e.preventDefault();
    e.stopPropagation();
    if (visible.length <= 1) {
      toast.error("Keep at least one account out of the archive.");
      return;
    }
    archiveAccount(a.id);
    toast.success(`"${a.name}" moved to Archives`, { description: "Restore it any time in Settings → Archives." });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="isl-chip">
            {active.firm ? <FirmMark id={active.firm} size={16} /> : <Glyph value={active.icon} className="h-[13px] w-[13px] shrink-0" />}
            <span className="isl-name truncate">{active.name}</span>
            <span className="isl-x">
              <span className="isl-x-in flex items-center gap-2">
                <span className="isl-sub !mt-0">${accountEquity(active, activePnL).toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
                <span className={`isl-type ${ACCOUNT_TYPE_STYLES[active.type]}`}>{active.type}</span>
              </span>
            </span>
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" sideOffset={10} className="max-h-[78vh] w-[340px] overflow-y-auto border-border/70 bg-background p-1.5 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)]">
          <div className="flex items-center justify-between px-2.5 pb-1.5 pt-2">
            <span className="text-[10px] font-medium uppercase tracking-[0.24em] text-muted-foreground">Trading accounts</span>
            <span className="text-[10px] font-medium tracking-wide text-muted-foreground">
              {visible.length} {visible.length === 1 ? "account" : "accounts"}
            </span>
          </div>

          {/* Overall — the whole book in one line */}
          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault();
              setActiveAccountId(ALL_ACCOUNTS_ID);
            }}
            className={`group/row relative mb-1 cursor-pointer rounded-xl px-2.5 py-2.5 focus:bg-foreground/[0.05] ${allActive ? "bg-primary/[0.07]" : ""}`}
          >
            {allActive && <span aria-hidden className="absolute left-0 top-1/2 h-7 w-[2px] -translate-y-1/2 rounded-r-full bg-primary" />}
            <div className="flex w-full items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-border/70 bg-foreground/[0.04] text-primary">
                <Globe className="!h-[17px] !w-[17px]" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-semibold tracking-tight text-foreground">Overall Performance</div>
                <div className="mt-0.5 flex items-center gap-2">
                  <span className="ap-mono text-[12px] font-medium text-foreground">
                    ${accountEquity(overall, overallPnL).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-[10.5px] text-muted-foreground">
                    {archivedCount > 0 ? `${visible.length} active · ${archivedCount} archived` : `${accounts.length} account${accounts.length === 1 ? "" : "s"}`}
                  </span>
                </div>
              </div>
              {allActive && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
            </div>
          </DropdownMenuItem>

          <div className="mx-2.5 my-1 h-px bg-border/50" />

          {visible.map((a) => {
            const isActive = a.id === activeId;
            return (
              <DropdownMenuItem
                key={a.id}
                onSelect={(e) => {
                  e.preventDefault();
                  setActiveAccountId(a.id);
                }}
                className={`group/row relative cursor-pointer rounded-xl px-2.5 py-2.5 focus:bg-foreground/[0.05] ${isActive ? "bg-primary/[0.07]" : ""}`}
              >
                {isActive && <span aria-hidden className="absolute left-0 top-1/2 h-7 w-[2px] -translate-y-1/2 rounded-r-full bg-primary" />}
                <div className="flex w-full items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-[10px]">
                    {a.firm ? (
                      <FirmMark id={a.firm} size={36} />
                    ) : (
                      <span className="grid h-9 w-9 place-items-center rounded-[10px] border border-border/70 bg-foreground/[0.04]">
                        <Glyph value={a.icon} className="h-[18px] w-[18px] shrink-0" />
                      </span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-semibold tracking-tight text-foreground">{a.name}</div>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span className="ap-mono text-[12px] font-medium text-foreground">
                        ${accountEquity(a, pnlByAccount[a.id] ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </span>
                      {!!a.payouts && a.payouts > 0 && (
                        <span className="text-[10.5px] text-muted-foreground">
                          paid out ${a.payouts.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* the stage label and the row actions share one slot: label at rest, actions on hover */}
                  <div className="grid shrink-0 items-center justify-items-end">
                    <span className="col-start-1 row-start-1 inline-flex items-center gap-1.5 text-[9.5px] font-medium uppercase tracking-[0.14em] text-muted-foreground transition-opacity duration-150 group-data-[highlighted]/row:opacity-0 [@media(hover:none)]:hidden">
                      <i className={`h-1.5 w-1.5 rounded-full ${TYPE_DOT[a.type]}`} />
                      {a.type}
                    </span>
                    <span className="col-start-1 row-start-1 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-data-[highlighted]/row:opacity-100 [@media(hover:none)]:opacity-100">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditing(a);
                        }}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.08] hover:text-foreground"
                        aria-label={`Edit ${a.name}`}
                        title="Edit"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleArchive(e, a)}
                        disabled={visible.length <= 1}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.08] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                        aria-label={`Archive ${a.name}`}
                        title="Move to Archives"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDelete(e, a)}
                        disabled={accounts.length <= 1}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors ap-danger disabled:cursor-not-allowed disabled:opacity-30"
                        aria-label={`Delete ${a.name}`}
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  </div>
                </div>
              </DropdownMenuItem>
            );
          })}

          <div className="mx-2.5 my-1 h-px bg-border/50" />
          <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setOpen(true); }} className="cursor-pointer rounded-xl px-2.5 py-2.5 focus:bg-foreground/[0.05]">
            <div className="flex w-full items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-dashed border-border/80 text-muted-foreground">
                <Plus className="!h-4 !w-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold tracking-tight text-foreground">New account</div>
                <div className="text-[10.5px] text-muted-foreground">Prop firm, personal or demo</div>
              </div>
            </div>
          </DropdownMenuItem>
          {archivedCount > 0 && (
            <DropdownMenuItem
              onSelect={() => navigate({ to: "/settings", search: { tab: "archives" } })}
              className="cursor-pointer rounded-xl px-2.5 py-2 text-[11.5px] text-muted-foreground focus:bg-foreground/[0.05]"
            >
              <Archive className="!h-3.5 !w-3.5" />
              <span className="flex-1">Archives</span>
              <span className="ap-mono text-[11px] text-muted-foreground">{archivedCount}</span>
            </DropdownMenuItem>
          )}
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
  const [rTarget, setRTarget] = useState("");
  const [rMll, setRMll] = useState("");
  const [rDll, setRDll] = useState("");
  const [rDd, setRDd] = useState<DrawdownKind>("eod");

  useEffect(() => {
    if (!account) return;
    setName(account.name);
    setBalance(String(account.balance));
    setType(account.type);
    setIcon(glyphId(account.icon));
    setPayout("");
    setRTarget(account.rules?.target ? String(account.rules.target) : "");
    setRMll(account.rules?.mll ? String(account.rules.mll) : "");
    setRDll(account.rules?.dll ? String(account.rules.dll) : "");
    setRDd(account.rules?.dd ?? "eod");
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
      rules: Number(rTarget) || Number(rMll) || Number(rDll)
        ? { target: Number(rTarget) || 0, mll: Number(rMll) || 0, dll: Number(rDll) || undefined, dd: rDd }
        : undefined,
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

          {/* Rules */}
          <div className="space-y-2 rounded-lg border border-border/60 bg-foreground/[0.02] p-3">
            <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Rules tracked on the dashboard</div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1"><Label className="text-[10px]">Profit target</Label><Input type="number" inputMode="decimal" value={rTarget} onChange={(e) => setRTarget(e.target.value)} placeholder="none" /></div>
              <div className="space-y-1"><Label className="text-[10px]">Max loss (MLL)</Label><Input type="number" inputMode="decimal" value={rMll} onChange={(e) => setRMll(e.target.value)} placeholder="none" /></div>
              <div className="space-y-1"><Label className="text-[10px]">Daily loss (DLL)</Label><Input type="number" inputMode="decimal" value={rDll} onChange={(e) => setRDll(e.target.value)} placeholder="none" /></div>
            </div>
            <Select value={rDd} onValueChange={(v) => setRDd(v as DrawdownKind)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(DD_LABEL) as DrawdownKind[]).map((k) => <SelectItem key={k} value={k}>{DD_LABEL[k]} max loss</SelectItem>)}
              </SelectContent>
            </Select>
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

