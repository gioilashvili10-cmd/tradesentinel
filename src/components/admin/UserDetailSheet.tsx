import { welcomeTrialEndMs } from "@/lib/welcome-trial";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { adminGetUserDetail, adminSetBan, adminSetRole, adminDeleteUser } from "@/lib/admin.functions";
import { grantProAccess, revokeUserAccess } from "@/lib/admin-access.functions";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Loader2, Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

function fmt(s?: string | null) {
  if (!s) return "—";
  return new Date(s).toLocaleString(undefined, { year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function fmtMoney(n?: number | null) {
  if (n == null) return "—";
  return n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}
function relative(s?: string | null) {
  if (!s) return "never";
  const diff = Date.now() - new Date(s).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo}mo ago`;
  return `${(d / 365).toFixed(1)}y ago`;
}
function initials(name?: string | null, email?: string) {
  const src = (name || email || "?").trim();
  return src.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

export function UserDetailSheet({ userId, open, onOpenChange }: { userId: string | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const detailFn = useServerFn(adminGetUserDetail);
  const grantFn = useServerFn(grantProAccess);
  const revokeFn = useServerFn(revokeUserAccess);
  const qc = useQueryClient();
  const [grantDuration, setGrantDuration] = useState<"1m" | "6m" | "1y" | "lifetime">("1m");
  const [confirm, setConfirm] = useState<null | "revoke" | "lifetime">(null);
  const banFn = useServerFn(adminSetBan);
  const roleFn = useServerFn(adminSetRole);
  const deleteFn = useServerFn(adminDeleteUser);
  const [act, setAct] = useState<null | "ban" | "admin" | "delete">(null);
  const [banReason, setBanReason] = useState("");
  const [typed, setTyped] = useState("");

  const q = useQuery({
    queryKey: ["admin-user-detail", userId],
    queryFn: () => detailFn({ data: { userId: userId! } }),
    enabled: !!userId && open,
  });

  const d = q.data;
  const activeSub = d?.subscriptions.find((s) => s.status === "active" || s.status === "trialing" || s.status === "past_due");
  const tier = d?.profile?.subscription_tier ?? "free";
  const isLifetime = tier === "lifetime_pro";
  const proUntil = (d?.profile as { pro_access_until?: string | null } | undefined)?.pro_access_until ?? null;
  const hasTempPro = tier === "pro" && proUntil && new Date(proUntil).getTime() > Date.now();
  const isAdmin = d?.roles.includes("admin");
  const isPaid = isLifetime || !!activeSub || Boolean(hasTempPro);
  // card-less 7-day welcome trial (same rule as the app)
  const wEnd = d && !isPaid && !isAdmin && d.subscriptions.length === 0 && !proUntil ? welcomeTrialEndMs(d.createdAt) : null;
  const trialActive = wEnd !== null && wEnd > Date.now();
  const trialEnded = wEnd !== null && wEnd <= Date.now();

  const grantMut = useMutation({
    mutationFn: async () => grantFn({ data: { email: d!.email, duration: grantDuration } }),
    onSuccess: () => {
      toast.success(`Access granted (${grantDuration})`);
      qc.invalidateQueries({ queryKey: ["admin-user-detail", userId] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: Error) => toast.error(e.message || "Failed to grant"),
  });

  const revokeMut = useMutation({
    mutationFn: async () => revokeFn({ data: { userId: userId! } }),
    onSuccess: (res) => {
      toast.success(
        res.subscriptionsCanceled > 0
          ? `Revoked — ${res.subscriptionsCanceled} subscription(s) canceled`
          : "Access revoked",
      );
      qc.invalidateQueries({ queryKey: ["admin-user-detail", userId] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: Error) => toast.error(e.message || "Failed to revoke"),
  });

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ["admin-user-detail", userId] });
    qc.invalidateQueries({ queryKey: ["admin-users"] });
  };
  const banMut = useMutation({
    mutationFn: async (banned: boolean) => banFn({ data: { userId: userId!, banned, reason: banned ? banReason.trim() || undefined : undefined } }),
    onSuccess: (_r, banned) => { toast.success(banned ? "Account suspended" : "Account restored"); setAct(null); setBanReason(""); refreshAll(); },
    onError: (e: Error) => toast.error(e.message || "Failed"),
  });
  const roleMut = useMutation({
    mutationFn: async (grant: boolean) => roleFn({ data: { userId: userId!, role: "admin", grant } }),
    onSuccess: (_r, grant) => { toast.success(grant ? "Admin role granted" : "Admin role removed"); setAct(null); refreshAll(); },
    onError: (e: Error) => toast.error(e.message || "Failed"),
  });
  const deleteMut = useMutation({
    mutationFn: async () => deleteFn({ data: { userId: userId! } }),
    onSuccess: () => { toast.success("User deleted"); setAct(null); setTyped(""); qc.invalidateQueries({ queryKey: ["admin-users"] }); onOpenChange(false); },
    onError: (e: Error) => toast.error(e.message || "Failed to delete"),
  });

  const secH = "text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground/70";
  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text).then(() => toast.success(`${label} copied`)).catch(() => toast.error("Couldn't copy"));
  };
  const day = (s?: string | number | null) => (s ? new Date(s).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—");
  const daysLeft = (ms: number) => Math.max(1, Math.ceil((ms - Date.now()) / 86_400_000));

  // one line that says where this person stands
  let planName = "Free";
  let planNote = "No subscription";
  if (d) {
    if (isLifetime) { planName = "Lifetime Pro"; planNote = "No end date"; }
    else if (hasTempPro) { planName = "Pro · granted"; planNote = `Until ${day(proUntil)}`; }
    else if (activeSub) {
      planName = "Pro · paid";
      planNote = `${activeSub.cancel_at_period_end ? "Ends" : "Renews"} ${day(activeSub.next_billed_at ?? activeSub.current_period_end)}`;
    } else if (trialActive && wEnd) { planName = "Free trial"; planNote = `Ends ${day(wEnd)} · ${daysLeft(wEnd)} day(s) left`; }
    else if (trialEnded && wEnd) { planNote = `Trial ended ${day(wEnd)}`; }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto border-l border-border/60 bg-background p-0 sm:max-w-md">
        <SheetHeader className="sr-only">
          <SheetTitle>User details</SheetTitle>
        </SheetHeader>

        {q.isError && !d ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-10 text-center">
            <div className="text-sm font-semibold text-destructive">Couldn't load this user</div>
            <div className="max-w-xs text-xs text-muted-foreground">{(q.error as Error)?.message || "Unknown error"}</div>
            <Button size="sm" variant="outline" onClick={() => void q.refetch()}>Try again</Button>
          </div>
        ) : q.isLoading || !d ? (
          <div className="flex h-full items-center justify-center p-10 text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : (
          <div className="flex flex-col pb-8">
            {/* who */}
            <header className="flex items-center gap-4 px-6 pb-6 pt-8 pr-14">
              <Avatar className={cn("h-14 w-14 ring-1", isLifetime ? "ring-amber-400/60" : isPaid ? "ring-primary/60" : "ring-border")}>
                {/^(https?:|data:)/.test(d.profile?.avatar_url ?? "") && <AvatarImage src={d.profile!.avatar_url!} alt="" />}
                <AvatarFallback className="bg-muted text-base font-semibold text-foreground">{initials(d.profile?.full_name, d.email)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="truncate text-xl font-semibold tracking-tight">{d.profile?.full_name || d.profile?.username || d.email.split("@")[0]}</h2>
                  {isAdmin && <Badge className="border-primary/40 bg-primary/10 text-primary">Admin</Badge>}
                  {d.profile?.is_banned && <Badge className="border-destructive/40 bg-destructive/10 text-destructive">Suspended</Badge>}
                </div>
                <button type="button" title="Copy email" onClick={() => copyText(d.email, "Email")} className="mt-0.5 block max-w-full truncate text-left text-sm text-muted-foreground transition-colors hover:text-foreground">
                  {d.email}
                </button>
                <div className="mt-1 text-xs text-muted-foreground/70">Joined {day(d.createdAt)} · active {relative(d.lastActiveAt)}</div>
              </div>
            </header>

            {d.profile?.is_banned && (
              <div className="mx-6 mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs">
                <div className="font-semibold text-destructive">Account suspended</div>
                <div className="mt-0.5 text-muted-foreground">
                  {d.profile.banned_reason ?? "No reason recorded"}
                  {d.profile.banned_at ? ` · ${day(d.profile.banned_at)}` : ""}
                </div>
              </div>
            )}

            <div className="space-y-7 px-6">
              {/* access */}
              <section className="space-y-3">
                <h3 className={secH}>Access</h3>
                <div className={cn("rounded-xl border p-4", isLifetime ? "border-amber-400/30 bg-amber-400/5" : isPaid ? "border-primary/30 bg-primary/5" : "border-border/60 bg-card/40")}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className={cn("text-base font-semibold", isLifetime && "text-amber-300", isPaid && !isLifetime && "text-primary")}>{planName}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{planNote}</div>
                    </div>
                    {(isPaid || hasTempPro || isLifetime) && (
                      <Button size="sm" variant="ghost" onClick={() => setConfirm("revoke")} disabled={revokeMut.isPending} className="h-8 text-destructive hover:bg-destructive/10 hover:text-destructive">
                        {revokeMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Revoke"}
                      </Button>
                    )}
                  </div>
                  <div className="mt-4 flex items-center gap-2 border-t border-border/50 pt-4">
                    <Select value={grantDuration} onValueChange={(v) => setGrantDuration(v as typeof grantDuration)}>
                      <SelectTrigger className="h-9 flex-1"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1m">1 month</SelectItem>
                        <SelectItem value="6m">6 months</SelectItem>
                        <SelectItem value="1y">1 year</SelectItem>
                        <SelectItem value="lifetime">Lifetime</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button size="sm" className="h-9 px-4" onClick={() => (grantDuration === "lifetime" ? setConfirm("lifetime") : grantMut.mutate())} disabled={grantMut.isPending}>
                      {grantMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Grant Pro"}
                    </Button>
                  </div>
                </div>
              </section>

              {/* numbers */}
              <section className="grid grid-cols-3 divide-x divide-border/50 rounded-xl border border-border/60 bg-card/40 py-3 text-center">
                {[
                  { label: "Accounts", value: String(d.accounts.length) },
                  { label: "Trades", value: String(d.tradeCount) },
                  { label: "Last trade", value: d.lastActivityAt ? relative(d.lastActivityAt) : "never" },
                ].map((s) => (
                  <div key={s.label} className="px-2">
                    <div className="metric-num text-lg font-semibold tabular-nums">{s.value}</div>
                    <div className="mt-0.5 text-[10px] uppercase tracking-[0.16em] text-muted-foreground/70">{s.label}</div>
                  </div>
                ))}
              </section>

              {/* details */}
              <section className="space-y-1">
                <h3 className={cn(secH, "pb-2")}>Details</h3>
                {[
                  { k: "Sign-in", v: d.provider },
                  { k: "Email verified", v: d.emailConfirmed ? "Yes" : "No" },
                  { k: "Last sign-in", v: fmt(d.lastSignInAt) },
                  { k: "First trade", v: d.firstTradeAt ? day(d.firstTradeAt) : "—" },
                ].map((r) => (
                  <div key={r.k} className="flex items-center justify-between border-b border-border/40 py-2.5 text-sm">
                    <span className="text-muted-foreground">{r.k}</span>
                    <span className="font-medium">{r.v}</span>
                  </div>
                ))}
                <button type="button" title="Copy user ID" onClick={() => copyText(d.id, "User ID")} className="flex w-full items-center justify-between py-2.5 text-sm transition-colors hover:text-foreground">
                  <span className="text-muted-foreground">User ID</span>
                  <span className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">{d.id.slice(0, 8)}…{d.id.slice(-4)} <Copy className="h-3 w-3" /></span>
                </button>
              </section>

              {d.accounts.length > 0 && (
                <section className="space-y-2">
                  <h3 className={secH}>Trading accounts</h3>
                  <div className="divide-y divide-border/40 rounded-xl border border-border/60 bg-card/40">
                    {d.accounts.map((a) => (
                      <div key={a.id} className="flex items-center justify-between px-4 py-2.5">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{a.name}</div>
                          <div className="text-[11px] text-muted-foreground">{a.type ?? "—"} · {a.status ?? "active"}</div>
                        </div>
                        <div className="metric-num text-sm font-semibold tabular-nums">{fmtMoney(Number(a.balance ?? 0))}</div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {d.recentTrades.length > 0 && (
                <section className="space-y-2">
                  <h3 className={secH}>Recent trades</h3>
                  <div className="divide-y divide-border/40 rounded-xl border border-border/60 bg-card/40">
                    {d.recentTrades.slice(0, 6).map((t) => {
                      const pnl = Number(t.returned ?? 0) - Number(t.risked ?? 0);
                      const signed = t.status === "loss" ? -Math.abs(pnl) : t.status === "win" ? Math.abs(pnl) : 0;
                      return (
                        <div key={t.id} className="flex items-center justify-between px-4 py-2.5">
                          <div className="min-w-0">
                            <div className="text-sm font-medium">
                              {t.ticker} <span className={cn("ml-1 text-[10px] font-normal uppercase tracking-wider", t.direction === "long" ? "text-primary" : "text-destructive")}>{t.direction}</span>
                            </div>
                            <div className="text-[11px] text-muted-foreground">{day(t.datetime)}</div>
                          </div>
                          <div className={cn("metric-num text-sm font-semibold tabular-nums", signed > 0 ? "text-primary" : signed < 0 ? "text-destructive" : "text-muted-foreground")}>
                            {signed >= 0 ? "+" : ""}{fmtMoney(signed)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* admin actions */}
              <section className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-5">
                {d.profile?.is_banned ? (
                  <Button variant="outline" size="sm" disabled={banMut.isPending} onClick={() => banMut.mutate(false)}>
                    {banMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Restore access"}
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => { setBanReason(""); setAct("ban"); }}>Suspend</Button>
                )}
                <Button variant="outline" size="sm" onClick={() => setAct("admin")}>{isAdmin ? "Remove admin" : "Make admin"}</Button>
                <Button variant="ghost" size="sm" className="ml-auto text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => { setTyped(""); setAct("delete"); }}>
                  Delete user
                </Button>
              </section>
            </div>
          </div>
        )}
      </SheetContent>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "revoke" ? "Revoke Pro access?" : "Grant Lifetime Pro?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "revoke"
                ? "The user goes back to the Free plan right away, and any active paid subscription is cancelled immediately."
                : <>Lifetime access has no end date. It will replace the current plan of <span className="font-semibold text-foreground">{d?.email}</span>.</>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => (confirm === "revoke" ? revokeMut.mutate() : grantMut.mutate())}
              className={confirm === "revoke" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}
            >
              {confirm === "revoke" ? "Revoke" : "Grant Lifetime"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={act !== null} onOpenChange={(o) => { if (!o) { setAct(null); setTyped(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{act === "ban" ? "Suspend this account?" : act === "admin" ? (isAdmin ? "Remove admin role?" : "Make this user an admin?") : "Delete this user?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {act === "ban" && "They are signed out and can't use the app until you restore access."}
              {act === "admin" && (isAdmin ? "They lose access to the admin panel." : "They get full access to the admin panel, including deleting users.")}
              {act === "delete" && <>This permanently removes <span className="font-semibold text-foreground">{d?.email}</span> and their data. It cannot be undone{activeSub ? ", and the Whop subscription is NOT cancelled — revoke access first" : ""}.</>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {act === "ban" && <Input placeholder="Reason (optional)" value={banReason} maxLength={500} onChange={(e) => setBanReason(e.target.value)} />}
          {act === "delete" && <Input placeholder="Type the email to confirm" value={typed} onChange={(e) => setTyped(e.target.value)} />}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={act === "delete" && typed.trim().toLowerCase() !== (d?.email ?? "").toLowerCase()}
              className={act !== "admin" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}
              onClick={(e) => {
                if (act === "delete" && typed.trim().toLowerCase() !== (d?.email ?? "").toLowerCase()) { e.preventDefault(); return; }
                if (act === "ban") banMut.mutate(true);
                else if (act === "admin") roleMut.mutate(!isAdmin);
                else if (act === "delete") deleteMut.mutate();
              }}
            >
              {act === "ban" ? "Suspend" : act === "admin" ? (isAdmin ? "Remove admin" : "Make admin") : "Delete user"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
