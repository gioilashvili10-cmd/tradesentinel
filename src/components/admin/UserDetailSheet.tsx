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
import { Loader2, Crown, Sparkles, Mail, Calendar, LogIn, ShieldCheck, Wallet, TrendingUp, Ban, KeyRound, Activity, XCircle, Gift } from "lucide-react";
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
  const m = Math.round(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  const mo = Math.round(d / 30);
  return `${mo}mo ago`;
}
function initials(name?: string | null, email?: string) {
  const src = (name || email || "?").trim();
  return src.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

function Row({ icon: Icon, label, value, delay = 0 }: { icon: typeof Mail; label: string; value: React.ReactNode; delay?: number }) {
  return (
    <div
      className="flex items-start gap-3 rounded-lg border border-zinc-800/60 bg-black/30 p-3 opacity-0 [animation:fadeInUp_.4s_ease-out_forwards]"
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

  const q = useQuery({
    queryKey: ["admin-user-detail", userId],
    queryFn: () => detailFn({ data: { userId: userId! } }),
    enabled: !!userId && open,
  });

  const d = q.data;
  const activeSub = d?.subscriptions.find((s) => s.status === "active" || s.status === "trialing");
  const tier = d?.profile?.subscription_tier ?? "free";
  const isLifetime = tier === "lifetime_pro";
  const proUntil = (d?.profile as { pro_access_until?: string | null } | undefined)?.pro_access_until ?? null;
  const hasTempPro = tier === "pro" && proUntil && new Date(proUntil).getTime() > Date.now();
  const isAdmin = d?.roles.includes("admin");
  const isPaid = isLifetime || !!activeSub || Boolean(hasTempPro);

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


  const netPnl = (d?.recentTrades ?? []).reduce((sum, t) => sum + (Number(t.returned ?? 0) - Number(t.risked ?? 0) * (t.status === "loss" ? 1 : t.status === "win" ? 0 : 0)), 0);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto border-zinc-800/60 bg-[#0b0b0d] p-0 sm:max-w-xl">
        <style>{`
          @keyframes fadeInUp { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
          @keyframes glowPulse { 0%,100% { box-shadow: 0 0 32px rgba(0,255,102,.25); } 50% { box-shadow: 0 0 48px rgba(0,255,102,.45); } }
        `}</style>

        {q.isLoading || !d ? (
          <div className="flex h-full items-center justify-center p-10 text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading user…
          </div>
        ) : (
          <div className="relative">
            {/* Hero */}
            <div
              className={cn(
                "relative overflow-hidden border-b border-zinc-800/60 p-6",
                isLifetime
                  ? "bg-[radial-gradient(circle_at_top,rgba(250,204,21,.18),transparent_60%)]"
                  : isPaid
                    ? "bg-[radial-gradient(circle_at_top,rgba(0,255,102,.14),transparent_60%)]"
                    : "bg-[radial-gradient(circle_at_top,rgba(255,255,255,.05),transparent_60%)]",
              )}
            >
              <div
                className="absolute inset-0 opacity-40"
                style={{
                  backgroundImage:
                    "linear-gradient(rgba(255,255,255,.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.03) 1px, transparent 1px)",
                  backgroundSize: "24px 24px",
                }}
              />
              <SheetHeader className="relative">
                <SheetTitle className="sr-only">User details</SheetTitle>
              </SheetHeader>
              <div className="relative flex items-start gap-4 opacity-0 [animation:fadeInUp_.4s_ease-out_forwards]">
                <Avatar
                  className={cn(
                    "h-16 w-16 ring-2",
                    isLifetime ? "ring-amber-400/60" : isPaid ? "ring-primary/60" : "ring-zinc-700",
                  )}
                  style={isLifetime || isPaid ? { animation: "glowPulse 2.4s ease-in-out infinite" } : undefined}
                >
                  {d.profile?.avatar_url && <AvatarImage src={d.profile.avatar_url} alt="" />}
                  <AvatarFallback className="bg-primary/10 text-lg font-bold text-primary">
                    {initials(d.profile?.full_name, d.email)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-xl font-bold tracking-tight">
                      {d.profile?.full_name || d.profile?.username || d.email.split("@")[0]}
                    </h2>
                    {isAdmin && (
                      <Badge className="border-primary/40 bg-primary/15 text-primary">
                        <ShieldCheck className="mr-1 h-3 w-3" /> Admin
                      </Badge>
                    )}
                    {isLifetime ? (
                      <Badge className="border-amber-400/40 bg-amber-400/15 text-amber-300">
                        <Crown className="mr-1 h-3 w-3" /> Lifetime Pro
                      </Badge>
                    ) : isPaid ? (
                      <Badge className="border-primary/40 bg-primary/15 text-primary">
                        <Sparkles className="mr-1 h-3 w-3" /> Pro
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-zinc-700/60 text-zinc-300">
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
                    <span className="flex h-2 w-2 rounded-full bg-primary shadow-[0_0_8px_rgba(0,255,102,.8)]" />
                    <span className="text-muted-foreground">
                      Last active <span className="font-semibold text-foreground">{relative(d.lastSignInAt)}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>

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
                    "border-zinc-800/60 bg-black/40 p-4 opacity-0 [animation:fadeInUp_.4s_ease-out_forwards]",
                    isLifetime && "border-amber-400/40 bg-amber-400/5",
                    isPaid && !isLifetime && "border-primary/40 bg-primary/5",
                  )}
                  style={{ animationDelay: "280ms" }}
                >
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-semibold uppercase tracking-wider">
                      {isLifetime ? "Lifetime Pro" : hasTempPro ? "Pro (granted)" : activeSub ? "Pro (paid)" : "Free plan"}
                    </div>
                    {isLifetime ? (
                      <Crown className="h-5 w-5 text-amber-400" />
                    ) : isPaid ? (
                      <Sparkles className="h-5 w-5 text-primary" />
                    ) : null}
                  </div>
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
                        <div className="text-foreground">{fmt(activeSub.current_period_end)}</div>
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
                        onClick={() => grantMut.mutate()}
                        disabled={grantMut.isPending}
                        className="bg-emerald-500 text-black hover:bg-emerald-400"
                      >
                        {grantMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Gift className="mr-1 h-4 w-4" /> Grant</>}
                      </Button>
                      {(isPaid || hasTempPro || isLifetime) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (confirm("Revoke this user's Pro access? Any active paid subscription will be canceled immediately.")) {
                              revokeMut.mutate();
                            }
                          }}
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
                      className="border-zinc-800/60 bg-black/40 p-3 opacity-0 [animation:fadeInUp_.4s_ease-out_forwards]"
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
                        className="flex items-center justify-between rounded-lg border border-zinc-800/60 bg-black/30 p-3 opacity-0 [animation:fadeInUp_.4s_ease-out_forwards]"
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
                          className="flex items-center justify-between rounded-lg border border-zinc-800/60 bg-black/30 p-3 opacity-0 [animation:fadeInUp_.4s_ease-out_forwards]"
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
                  {netPnl !== 0 && <div className="sr-only">{netPnl}</div>}
                </section>
              )}

              <div className="pt-2 text-center text-[10px] text-muted-foreground">
                User ID: <span className="font-mono">{d.id}</span>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
