import { welcomeTrialEndMs } from "@/lib/welcome-trial";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { adminGetUserDetail } from "@/lib/admin.functions";
import { grantProAccess, revokeUserAccess } from "@/lib/admin-access.functions";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Loader2, Crown, Sparkles, Mail, Calendar, LogIn, ShieldCheck, Wallet, TrendingUp, Ban, KeyRound, Activity, XCircle, Gift, X, Copy } from "lucide-react";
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

function Row({ icon: Icon, label, value, delay = 0 }: { icon: typeof Mail; label: string; value: React.ReactNode; delay?: number }) {
  return (
    <div
      className="flex items-start gap-3 rounded-lg border border-border/60 bg-black/30 p-3 opacity-0 [animation:fadeInUp_.4s_ease-out_forwards]"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-primary/30 bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="mt-0.5 truncate text-sm font-medium text-foreground">{value}</div>
      </div>
    </div>
  );
}

export function UserDetailSheet({ userId, open, onOpenChange }: { userId: string | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const detailFn = useServerFn(adminGetUserDetail);
  const grantFn = useServerFn(grantProAccess);
  const revokeFn = useServerFn(revokeUserAccess);
  const qc = useQueryClient();
  const [grantDuration, setGrantDuration] = useState<"1m" | "6m" | "1y" | "lifetime">("1m");
  const [confirm, setConfirm] = useState<null | "revoke" | "lifetime">(null);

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


  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto border-l border-primary/20 bg-background p-0 shadow-[0_0_80px_-20px_rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))] sm:max-w-xl"
      >
        <style>{`
          @keyframes fadeInUp { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
          @keyframes glowPulse { 0%,100% { box-shadow: 0 0 32px rgba(var(--theme-ui-rgb),calc(.3*var(--glow))), inset 0 0 0 2px rgba(var(--theme-ui-rgb),calc(.4*var(--glow))); } 50% { box-shadow: 0 0 60px rgba(var(--theme-ui-rgb),calc(.6*var(--glow))), inset 0 0 0 2px rgba(var(--theme-ui-rgb),calc(.7*var(--glow))); } }
          @keyframes goldPulse { 0%,100% { box-shadow: 0 0 32px rgba(250,204,21,.3), inset 0 0 0 2px rgba(250,204,21,.4); } 50% { box-shadow: 0 0 60px rgba(250,204,21,.6), inset 0 0 0 2px rgba(250,204,21,.7); } }
          @keyframes auraSweep { 0% { transform: translate(-30%, -30%) rotate(0deg); } 100% { transform: translate(-30%, -30%) rotate(360deg); } }
          @keyframes scanline { 0% { transform: translateY(-100%); } 100% { transform: translateY(400%); } }
          @keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
          @keyframes livePing { 0% { transform: scale(1); opacity: .8; } 100% { transform: scale(2.6); opacity: 0; } }
        `}</style>

        {/* Custom close button — always on top */}
        <button
          onClick={() => onOpenChange(false)}
          aria-label="Close"
          className="group absolute right-4 top-4 z-[60] flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/60 backdrop-blur-md transition-all hover:scale-110 hover:border-red-500/60 hover:bg-red-500/20 hover:shadow-[0_0_20px_rgba(239,68,68,0.5)]"
        >
          <X className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-red-300" />
        </button>

        {q.isLoading || !d ? (
          <div className="flex h-full items-center justify-center p-10 text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading user…
          </div>
        ) : (
          <div className="relative">
            {/* Hero */}
            <div
              className={cn(
                "relative overflow-hidden border-b border-border/60 p-6",
                isLifetime
                  ? "bg-[radial-gradient(circle_at_top,rgba(250,204,21,.20),transparent_65%)]"
                  : isPaid
                    ? "bg-[radial-gradient(circle_at_top,rgba(var(--theme-ui-rgb),calc(.18*var(--glow))),transparent_65%)]"
                    : "bg-[radial-gradient(circle_at_top,rgba(255,255,255,.06),transparent_65%)]",
              )}
            >
              {/* Rotating aura */}
              <div
                aria-hidden
                className="pointer-events-none absolute -left-1/4 -top-1/4 h-[160%] w-[160%] opacity-60"
                style={{
                  background: isLifetime
                    ? "conic-gradient(from 0deg, transparent, rgba(250,204,21,.15), transparent 40%)"
                    : isPaid
                      ? "conic-gradient(from 0deg, transparent, rgba(var(--theme-ui-rgb),calc(.15*var(--glow))), transparent 40%)"
                      : "conic-gradient(from 0deg, transparent, rgba(255,255,255,.05), transparent 40%)",
                  animation: "auraSweep 14s linear infinite",
                }}
              />
              {/* Grid */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 opacity-40"
                style={{
                  backgroundImage:
                    "linear-gradient(rgba(255,255,255,.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.04) 1px, transparent 1px)",
                  backgroundSize: "24px 24px",
                  maskImage: "radial-gradient(circle at top, black, transparent 75%)",
                }}
              />
              {/* Scanline */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 h-px opacity-60"
                style={{
                  background:
                    "linear-gradient(90deg, transparent, rgba(var(--theme-ui-rgb),calc(.8*var(--glow))), transparent)",
                  animation: "scanline 4s linear infinite",
                }}
              />
              <SheetHeader className="relative">
                <SheetTitle className="sr-only">User details</SheetTitle>
              </SheetHeader>
              <div className="relative flex items-start gap-4 opacity-0 [animation:fadeInUp_.5s_ease-out_forwards]">
                <div className="relative">
                  <Avatar
                    className={cn(
                      "h-20 w-20 ring-2 ring-offset-2 ring-offset-background transition-transform hover:scale-105",
                      isLifetime ? "ring-amber-400/70" : isPaid ? "ring-primary/70" : "ring-border",
                    )}
                    style={
                      isLifetime
                        ? { animation: "goldPulse 2.4s ease-in-out infinite" }
                        : isPaid
                          ? { animation: "glowPulse 2.4s ease-in-out infinite" }
                          : undefined
                    }
                  >
                    {/^(https?:|data:)/.test(d.profile?.avatar_url ?? "") && <AvatarImage src={d.profile!.avatar_url!} alt="" />}
                    <AvatarFallback className="bg-gradient-to-br from-primary/30 to-primary/5 text-xl font-bold text-primary">
                      {initials(d.profile?.full_name, d.email)}
                    </AvatarFallback>
                  </Avatar>
                  {/* Status dot */}
                  <div className="absolute -bottom-0.5 -right-0.5">
                    <div className="relative flex h-4 w-4 items-center justify-center">
                      <span
                        className={cn(
                          "absolute inset-0 rounded-full",
                          isPaid ? "bg-primary" : "bg-muted-foreground",
                        )}
                        style={{ animation: "livePing 2s cubic-bezier(0,0,.2,1) infinite" }}
                      />
                      <span
                        className={cn(
                          "relative h-3 w-3 rounded-full ring-2 ring-background",
                          isPaid ? "bg-primary shadow-[0_0_10px_rgba(var(--theme-ui-rgb),calc(.9*var(--glow)))]" : "bg-muted-foreground",
                        )}
                      />
                    </div>
                  </div>
                </div>
                <div className="min-w-0 flex-1 pr-12">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      className={cn(
                        "truncate text-2xl font-bold tracking-tight",
                        isLifetime
                          ? "bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-transparent [background-size:200%_100%] [animation:shimmer_3s_linear_infinite]"
                          : isPaid
                            ? "bg-gradient-to-r from-primary via-primary to-primary bg-clip-text text-transparent [background-size:200%_100%] [animation:shimmer_3s_linear_infinite]"
                            : "text-foreground",
                      )}
                    >
                      {d.profile?.full_name || d.profile?.username || d.email.split("@")[0]}
                    </h2>
                    {isAdmin && (
                      <Badge className="border-primary/40 bg-primary/15 text-primary">
                        <ShieldCheck className="mr-1 h-3 w-3" /> Admin
                      </Badge>
                    )}
                    {isLifetime ? (
                      <Badge className="border-amber-400/40 bg-amber-400/15 text-amber-300 shadow-[0_0_12px_rgba(250,204,21,.35)]">
                        <Crown className="mr-1 h-3 w-3" /> Lifetime Pro
                      </Badge>
                    ) : isPaid ? (
                      <Badge className="border-primary/40 bg-primary/15 text-primary shadow-[0_0_12px_rgba(var(--theme-ui-rgb),calc(.35*var(--glow)))]">
                        <Sparkles className="mr-1 h-3 w-3" /> Pro
                      </Badge>
                    ) : trialActive ? (
                      <Badge className="border-emerald-400/40 bg-emerald-400/15 text-emerald-300">
                        <Sparkles className="mr-1 h-3 w-3" /> Free trial
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-border/60 text-muted-foreground">
                        Free
                      </Badge>
                    )}
                    {d.profile?.is_banned && (
                      <Badge className="border-red-500/40 bg-red-500/15 text-red-400">
                        <Ban className="mr-1 h-3 w-3" /> Suspended
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 truncate text-sm text-muted-foreground">{d.email}</p>
                  {d.profile?.username && (
                    <p className="text-xs text-muted-foreground">@{d.profile.username}</p>
                  )}
                  <div className="mt-3 flex items-center gap-2 text-xs">
                    <span className="flex h-2 w-2 rounded-full bg-primary shadow-[0_0_8px_rgba(var(--theme-ui-rgb),calc(.8*var(--glow)))]" />
                    <span className="text-muted-foreground">
                      Last active <span className="font-semibold text-foreground">{relative(d.lastSignInAt)}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>


            {d.profile?.is_banned && (
              <div className="mx-6 mt-6 flex items-start gap-3 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs">
                <Ban className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <div>
                  <div className="font-semibold text-red-300">This account is suspended</div>
                  <div className="mt-0.5 text-red-200/80">
                    {d.profile.banned_reason ?? "No reason recorded"}
                    {d.profile.banned_at ? ` · ${fmt(d.profile.banned_at)}` : ""}
                  </div>
                </div>
              </div>
            )}

            {/* Body */}
            <div className="space-y-6 p-6">
              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Account</h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Row icon={Mail} label="Email" value={d.email} delay={40} />
                  <Row icon={KeyRound} label="Provider" value={d.provider} delay={80} />
                  <Row icon={Calendar} label="Joined" value={fmt(d.createdAt)} delay={120} />
                  <Row icon={LogIn} label="Last sign-in" value={`${fmt(d.lastSignInAt)} · ${relative(d.lastSignInAt)}`} delay={160} />
                  <Row icon={ShieldCheck} label="Email verified" value={d.emailConfirmed ? "Yes" : "No"} delay={200} />
                  <Row icon={Activity} label="Roles" value={d.roles.length ? d.roles.join(", ") : "user"} delay={240} />
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Subscription</h3>
                <Card
                  className={cn(
                    "border-border/60 bg-black/40 p-4 opacity-0 [animation:fadeInUp_.4s_ease-out_forwards]",
                    isLifetime && "border-amber-400/40 bg-amber-400/5",
                    isPaid && !isLifetime && "border-primary/40 bg-primary/5",
                  )}
                  style={{ animationDelay: "280ms" }}
                >
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-semibold uppercase tracking-wider">
                      {isLifetime ? "Lifetime Pro" : hasTempPro ? "Pro (granted)" : activeSub ? "Pro (paid)" : trialActive ? "Free trial (no card)" : trialEnded ? "Free plan (trial ended)" : "Free plan"}
                    </div>
                    {isLifetime ? (
                      <Crown className="h-5 w-5 text-amber-400" />
                    ) : isPaid ? (
                      <Sparkles className="h-5 w-5 text-primary" />
                    ) : null}
                  </div>
                  {wEnd !== null && (
                    <div className="mt-3 rounded-md border border-emerald-400/30 bg-emerald-400/5 p-2 text-xs">
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{trialActive ? "Trial ends" : "Trial ended"}</div>
                      <div className="text-emerald-300">
                        {fmt(new Date(wEnd).toISOString())}
                        {trialActive && ` · ${Math.max(1, Math.ceil((wEnd - Date.now()) / 86_400_000))} day(s) left`}
                      </div>
                    </div>
                  )}
                  {hasTempPro && (
                    <div className="mt-3 rounded-md border border-primary/30 bg-primary/5 p-2 text-xs">
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Access expires</div>
                      <div className="text-primary">{fmt(proUntil)}</div>
                    </div>
                  )}
                  {activeSub && (
                    <div className="mt-3 grid grid-cols-2 gap-3 text-xs text-muted-foreground">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider">Status</div>
                        <div className="text-foreground">{activeSub.status}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider">Env</div>
                        <div className="text-foreground">{activeSub.environment ?? "—"}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider">Renews</div>
                        <div className="text-foreground">{fmt(activeSub.next_billed_at ?? activeSub.current_period_end)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider">Cancel at period end</div>
                        <div className="text-foreground">{activeSub.cancel_at_period_end ? "Yes" : "No"}</div>
                      </div>
                    </div>
                  )}
                  {!activeSub && !isLifetime && !hasTempPro && (
                    <div className="mt-2 text-xs text-muted-foreground">No active subscription.</div>
                  )}

                  {/* Admin controls */}
                  <div className="mt-4 space-y-2 border-t border-white/5 pt-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Grant Pro access
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Select value={grantDuration} onValueChange={(v) => setGrantDuration(v as typeof grantDuration)}>
                        <SelectTrigger className="h-9 w-[140px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1m">1 Month</SelectItem>
                          <SelectItem value="6m">6 Months</SelectItem>
                          <SelectItem value="1y">1 Year</SelectItem>
                          <SelectItem value="lifetime">Lifetime</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        size="sm"
                        onClick={() => (grantDuration === "lifetime" ? setConfirm("lifetime") : grantMut.mutate())}
                        disabled={grantMut.isPending}
                      >
                        {grantMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Gift className="mr-1 h-4 w-4" /> Grant</>}
                      </Button>
                      {(isPaid || hasTempPro || isLifetime) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setConfirm("revoke")}
                          disabled={revokeMut.isPending}
                          className="border-red-500/40 text-red-400 hover:bg-red-500/10 hover:text-red-300"
                        >
                          {revokeMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <><XCircle className="mr-1 h-4 w-4" /> Revoke</>}
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              </section>


              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Activity</h3>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { icon: Wallet, label: "Accounts", value: d.accounts.length },
                    { icon: TrendingUp, label: "Trades", value: d.tradeCount },
                    { icon: Activity, label: "Last trade", value: relative(d.lastActivityAt) },
                  ].map((s, i) => (
                    <Card
                      key={s.label}
                      className="border-border/60 bg-black/40 p-3 opacity-0 [animation:fadeInUp_.4s_ease-out_forwards]"
                      style={{ animationDelay: `${320 + i * 60}ms` }}
                    >
                      <s.icon className="h-4 w-4 text-primary" />
                      <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {s.label}
                      </div>
                      <div className="metric-num text-lg font-bold tabular-nums">{s.value}</div>
                    </Card>
                  ))}
                </div>
              </section>

              {d.accounts.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Trading accounts</h3>
                  <div className="space-y-2">
                    {d.accounts.map((a, i) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between rounded-lg border border-border/60 bg-black/30 p-3 opacity-0 [animation:fadeInUp_.4s_ease-out_forwards]"
                        style={{ animationDelay: `${520 + i * 40}ms` }}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">{a.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {a.type ?? "—"} · {a.status ?? "active"}
                          </div>
                        </div>
                        <div className="metric-num text-sm font-bold tabular-nums text-primary">
                          {fmtMoney(Number(a.balance ?? 0))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {d.recentTrades.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Recent trades
                  </h3>
                  <div className="space-y-2">
                    {d.recentTrades.map((t, i) => {
                      const pnl = Number(t.returned ?? 0) - Number(t.risked ?? 0);
                      const isWin = t.status === "win";
                      const isLoss = t.status === "loss";
                      const signed = isLoss ? -Math.abs(pnl) : isWin ? Math.abs(pnl) : 0;
                      return (
                        <div
                          key={t.id}
                          className="flex items-center justify-between rounded-lg border border-border/60 bg-black/30 p-3 opacity-0 [animation:fadeInUp_.4s_ease-out_forwards]"
                          style={{ animationDelay: `${640 + i * 40}ms` }}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-sm font-semibold">
                              {t.ticker}
                              <Badge
                                variant="outline"
                                className={cn(
                                  "h-4 px-1.5 text-[9px]",
                                  t.direction === "long"
                                    ? "border-primary/40 text-primary"
                                    : "border-red-500/40 text-red-400",
                                )}
                              >
                                {t.direction}
                              </Badge>
                            </div>
                            <div className="text-[10px] text-muted-foreground">{fmt(t.datetime)}</div>
                          </div>
                          <div
                            className={cn(
                              "metric-num text-sm font-bold tabular-nums",
                              signed > 0 ? "text-primary" : signed < 0 ? "text-red-400" : "text-muted-foreground",
                            )}
                          >
                            {signed >= 0 ? "+" : ""}
                            {fmtMoney(signed)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              <button
                onClick={() => { void navigator.clipboard?.writeText(d.id).then(() => toast.success("User ID copied")).catch(() => {}); }}
                className="mx-auto flex items-center gap-1.5 pt-2 text-[10px] text-muted-foreground transition-colors hover:text-foreground"
              >
                User ID: <span className="font-mono">{d.id}</span> <Copy className="h-3 w-3" />
              </button>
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
    </Sheet>
  );
}
