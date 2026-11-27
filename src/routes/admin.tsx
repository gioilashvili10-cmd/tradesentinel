import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Ban,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Crown,
  Download,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
  UserX,
  Users,
  Eye,
} from "lucide-react";
import { adminListUsers, adminSetRole, adminDeleteUser, adminSetBan, adminUsersActivity } from "@/lib/admin.functions";
import { UserDetailSheet } from "@/components/admin/UserDetailSheet";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { getSession } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { ManageUserAccess } from "@/components/admin/ManageUserAccess";
import { PhotoMigration } from "@/components/admin/PhotoMigration";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin · Velocity" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminPage,
});

const DAY = 24 * 60 * 60 * 1000;

function fmtDate(s?: string | null) {
  if (!s) return "—";
  return new Date(s).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" });
}

function ago(s?: string | null) {
  if (!s) return "never";
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  const mo = Math.round(d / 30);
  if (mo < 12) return `${mo}mo ago`;
  return `${(d / 365).toFixed(1)}y ago`;
}

function initials(name?: string | null, email?: string) {
  const src = (name || email || "?").trim();
  return src.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

function Kpi({ icon: Icon, label, value, sub, tone }: { icon: typeof Users; label: string; value: number | string; sub?: string; tone?: string }) {
  return (
    <Card className="flex items-center gap-3 border-border/60 bg-card px-3.5 py-3">
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 ${tone ?? "text-primary"}`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="metric-num text-lg font-semibold leading-tight tabular-nums">{value}</div>
        {sub && <div className="truncate text-[10px] text-muted-foreground">{sub}</div>}
      </div>
    </Card>
  );
}

function Chip({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-card px-2.5 py-1 text-[11px]">
      <span className="text-muted-foreground">{label}</span>
      <b className={`tabular-nums ${tone ?? ""}`}>{value}</b>
    </span>
  );
}

type PlanFilter = "all" | "free" | "trial" | "trialended" | "pro" | "lifetime" | "granted";
type StatusFilter = "all" | "verified" | "unverified" | "suspended" | "admin" | "cancelling" | "pastdue" | "dormant";
type SortKey = "joined-desc" | "joined-asc" | "seen-desc" | "seen-asc" | "name";

function AdminPage() {
  const navigate = useNavigate();
  const { isAdmin, ready } = useIsAdmin();
  const me = getSession();

  useEffect(() => {
    if (ready && !isAdmin) {
      toast.error("Admin access required.");
      navigate({ to: "/dashboard" });
    }
  }, [ready, isAdmin, navigate]);

  const listFn = useServerFn(adminListUsers);
  const activityFn = useServerFn(adminUsersActivity);
  const setRoleFn = useServerFn(adminSetRole);
  const deleteFn = useServerFn(adminDeleteUser);
  const setBanFn = useServerFn(adminSetBan);
  const qc = useQueryClient();

  const usersQ = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => listFn(),
    enabled: ready && isAdmin,
    staleTime: 60_000,
  });

  const [search, setSearch] = useState("");
  const [plan, setPlan] = useState<PlanFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<SortKey>("joined-desc");
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; label: string } | null>(null);
  const [confirmBan, setConfirmBan] = useState<{ id: string; label: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailUserId, setDetailUserId] = useState<string | null>(null);

  const users = usersQ.data?.users ?? [];

  // ── platform metrics, all derived from the single user list ──
  const m = useMemo(() => {
    const now = Date.now();
    const seen = (u: (typeof users)[number], ms: number) => !!u.lastSignInAt && now - new Date(u.lastSignInAt).getTime() < ms;
    const joined = (u: (typeof users)[number], ms: number) => now - new Date(u.createdAt).getTime() < ms;
    const lifetime = users.filter((u) => u.isLifetime).length;
    const paid = users.filter((u) => u.isPaid && !u.isLifetime).length;
    const trial = users.filter((u) => u.welcomeState === "active").length;
    const trialEnded = users.filter((u) => u.welcomeState === "ended").length;
    const trialEndingSoon = users.filter((u) => u.welcomeState === "active" && u.welcomeTrialEnd && new Date(u.welcomeTrialEnd).getTime() - now < 2 * DAY).length;
    const providers = new Map<string, number>();
    for (const u of users) providers.set(u.provider, (providers.get(u.provider) ?? 0) + 1);
    const days = Array.from({ length: 30 }, (_, i) => {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - (29 - i));
      const a = start.getTime();
      return { a, n: users.filter((u) => { const t = new Date(u.createdAt).getTime(); return t >= a && t < a + DAY; }).length };
    });
    return {
      total: users.length,
      verified: users.filter((u) => u.emailConfirmed).length,
      dau: users.filter((u) => seen(u, DAY)).length,
      wau: users.filter((u) => seen(u, 7 * DAY)).length,
      mau: users.filter((u) => seen(u, 30 * DAY)).length,
      new7: users.filter((u) => joined(u, 7 * DAY)).length,
      new30: users.filter((u) => joined(u, 30 * DAY)).length,
      lifetime,
      paid,
      trial,
      trialEnded,
      trialEndingSoon,
      free: users.length - lifetime - paid - trial,
      conv: users.length ? ((lifetime + paid) / users.length) * 100 : 0,
      // of everyone whose free week is over (or who paid), how many chose Pro
      trialConv: trialEnded + paid + lifetime > 0 ? ((paid + lifetime) / (trialEnded + paid + lifetime)) * 100 : 0,
      suspended: users.filter((u) => u.isBanned).length,
      unverified: users.filter((u) => !u.emailConfirmed).length,
      cancelling: users.filter((u) => u.isPaid && u.subCancelAtPeriodEnd).length,
      pastDue: users.filter((u) => u.subStatus === "past_due").length,
      trialUsed: users.filter((u) => u.hasUsedTrial).length,
      dormant: users.filter((u) => !seen(u, 30 * DAY)).length,
      providers: [...providers.entries()].sort((a, b) => b[1] - a[1]),
      days,
    };
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const list = users.filter((u) => {
      if (q && !(u.email.toLowerCase().includes(q) || (u.fullName ?? "").toLowerCase().includes(q) || (u.username ?? "").toLowerCase().includes(q) || u.id.startsWith(q))) return false;
      if (plan === "free" && (u.isPaid || u.welcomeState === "active")) return false;
      if (plan === "trial" && u.welcomeState !== "active") return false;
      if (plan === "trialended" && u.welcomeState !== "ended") return false;
      if (plan === "pro" && !(u.isPaid && !u.isLifetime)) return false;
      if (plan === "lifetime" && !u.isLifetime) return false;
      if (plan === "granted" && !u.hasGrantedPro) return false;
      if (status === "verified" && !u.emailConfirmed) return false;
      if (status === "unverified" && u.emailConfirmed) return false;
      if (status === "suspended" && !u.isBanned) return false;
      if (status === "admin" && !u.roles.includes("admin")) return false;
      if (status === "cancelling" && !(u.isPaid && u.subCancelAtPeriodEnd)) return false;
      if (status === "pastdue" && u.subStatus !== "past_due") return false;
      if (status === "dormant" && u.lastSignInAt && now - new Date(u.lastSignInAt).getTime() < 30 * DAY) return false;
      return true;
    });
    const t = (s?: string | null) => (s ? new Date(s).getTime() : 0);
    list.sort((a, b) => {
      switch (sort) {
        case "joined-asc": return t(a.createdAt) - t(b.createdAt);
        case "seen-desc": return t(b.lastSignInAt) - t(a.lastSignInAt);
        case "seen-asc": return t(a.lastSignInAt) - t(b.lastSignInAt);
        case "name": return (a.fullName || a.email).localeCompare(b.fullName || b.email);
        default: return t(b.createdAt) - t(a.createdAt);
      }
    });
    return list;
  }, [users, search, plan, status, sort]);

  useEffect(() => setPage(0), [search, plan, status, sort, pageSize]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  const pageUsers = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);

  // Usage counts for just the rows on screen.
  const pageIds = pageUsers.map((u) => u.id);
  const activityQ = useQuery({
    queryKey: ["admin-activity", pageIds.join(",")],
    queryFn: () => activityFn({ data: { userIds: pageIds } }),
    enabled: ready && isAdmin && pageIds.length > 0,
    staleTime: 60_000,
  });
  const act = activityQ.data;

  async function refresh() {
    await qc.invalidateQueries({ queryKey: ["admin-users"] });
    await qc.invalidateQueries({ queryKey: ["admin-activity"] });
  }

  async function toggleAdmin(userId: string, isCurrentlyAdmin: boolean) {
    setBusyId(userId);
    try {
      await setRoleFn({ data: { userId, role: "admin", grant: !isCurrentlyAdmin } });
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success(isCurrentlyAdmin ? "Admin role revoked." : "Admin role granted.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function doDelete() {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      await deleteFn({ data: { userId: confirmDelete.id } });
      await refresh();
      toast.success(`Deleted ${confirmDelete.label}.`);
      setConfirmDelete(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleBan(userId: string, currentlyBanned: boolean, label: string) {
    setBusyId(userId);
    try {
      await setBanFn({ data: { userId, banned: !currentlyBanned } });
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success(currentlyBanned ? `Reinstated ${label}.` : `Suspended ${label}.`);
      setConfirmBan(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed.");
    } finally {
      setBusyId(null);
    }
  }

  function exportCsv() {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["email", "name", "username", "plan", "trial_ends", "status", "provider", "joined", "last_sign_in", "role"],
      ...filtered.map((u) => [
        u.email,
        u.fullName ?? "",
        u.username ?? "",
        u.isLifetime ? "lifetime" : u.isPaid ? "pro" : u.welcomeState === "active" ? "trial" : u.welcomeState === "ended" ? "free (trial ended)" : "free",
        u.welcomeTrialEnd ?? "",
        u.isBanned ? "suspended" : u.emailConfirmed ? "verified" : "unverified",
        u.provider,
        u.createdAt,
        u.lastSignInAt ?? "",
        u.roles.includes("admin") ? "admin" : "user",
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `velocity-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  if (!ready || !isAdmin) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Verifying access…
      </div>
    );
  }

  const maxDay = Math.max(1, ...m.days.map((d) => d.n));
  const planTotal = Math.max(1, m.total);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary"
            style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))" }}
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Admin Panel</h1>
            <p className="text-xs text-muted-foreground">Signed in as {me?.email}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="h-8 border-border/60" onClick={() => void refresh()} disabled={usersQ.isFetching}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${usersQ.isFetching ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Button size="sm" variant="outline" className="h-8 border-border/60" onClick={exportCsv} disabled={filtered.length === 0}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
        </div>
      </header>

      <PhotoMigration />

      <ManageUserAccess />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 lg:grid-cols-9">
        <Kpi icon={Users} label="Users" value={m.total} sub={`${m.verified} verified`} />
        <Kpi icon={Activity} label="Active 24h" value={m.dau} sub={m.total ? `${((m.dau / m.total) * 100).toFixed(0)}% of users` : undefined} />
        <Kpi icon={Activity} label="Active 7d" value={m.wau} sub={m.total ? `${((m.wau / m.total) * 100).toFixed(0)}%` : undefined} />
        <Kpi icon={Activity} label="Active 30d" value={m.mau} sub={m.total ? `${((m.mau / m.total) * 100).toFixed(0)}%` : undefined} />
        <Kpi icon={CalendarPlus} label="New 7d" value={m.new7} />
        <Kpi icon={CalendarPlus} label="New 30d" value={m.new30} />
        <Kpi icon={Sparkles} label="On trial" value={m.trial} sub={m.trialEndingSoon ? `${m.trialEndingSoon} ending in 48h` : "free 7-day Pro"} />
        <Kpi icon={Sparkles} label="Paid" value={m.paid} sub={`${m.conv.toFixed(1)}% of all users`} />
        <Kpi icon={Crown} label="Lifetime" value={m.lifetime} tone="text-amber-400" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card className="border-border/60 bg-card p-4">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold">Sign-ups · last 30 days</span>
            <span className="text-muted-foreground">{m.new30} total</span>
          </div>
          <div className="flex h-20 items-end gap-[3px]">
            {m.days.map((d) => (
              <div
                key={d.a}
                title={`${new Date(d.a).toLocaleDateString(undefined, { month: "short", day: "numeric" })}: ${d.n}`}
                className="flex-1 rounded-t-sm bg-primary/70"
                style={{ height: `${d.n ? Math.max(8, (d.n / maxDay) * 100) : 3}%`, opacity: d.n ? 1 : 0.25 }}
              />
            ))}
          </div>
        </Card>
        <Card className="space-y-3 border-border/60 bg-card p-4">
          <div>
            <div className="mb-1.5 flex justify-between text-xs">
              <span className="font-semibold">Plans</span>
              <span className="text-muted-foreground">{m.free} free · {m.trial} trial · {m.paid} pro · {m.lifetime} lifetime</span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
              <div className="bg-muted-foreground/40" style={{ width: `${(m.free / planTotal) * 100}%` }} />
              <div className="bg-emerald-400/70" style={{ width: `${(m.trial / planTotal) * 100}%` }} />
              <div className="bg-primary" style={{ width: `${(m.paid / planTotal) * 100}%` }} />
              <div className="bg-amber-400" style={{ width: `${(m.lifetime / planTotal) * 100}%` }} />
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold">Sign-in method</div>
            <div className="flex flex-wrap gap-1.5">
              {m.providers.map(([p, n]) => (
                <Chip key={p} label={p} value={n} />
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Chip label="Unverified" value={m.unverified} tone="text-amber-400" />
            <Chip label="Suspended" value={m.suspended} tone="text-red-400" />
            <Chip label="Cancelling" value={m.cancelling} tone="text-amber-400" />
            <Chip label="Past due" value={m.pastDue} tone="text-red-400" />
            <Chip label="Dormant 30d+" value={m.dormant} />
            <Chip label="Trial ended" value={m.trialEnded} />
            <Chip label="Trial → Pro" value={Number(m.trialConv.toFixed(0))} tone="text-emerald-400" />
            <Chip label="Card trial used" value={m.trialUsed} />
          </div>
        </Card>
      </div>

      <Card className="border-border/60 bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 p-3">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search email, name, username, id…"
              className="h-8 border-border/60 bg-background/40 pl-8 text-xs"
            />
          </div>
          <Select value={plan} onValueChange={(v) => setPlan(v as PlanFilter)}>
            <SelectTrigger className="h-8 w-[118px] border-border/60 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All plans</SelectItem>
              <SelectItem value="free">Free</SelectItem>
              <SelectItem value="trial">On free trial</SelectItem>
              <SelectItem value="trialended">Trial ended</SelectItem>
              <SelectItem value="pro">Pro (paid)</SelectItem>
              <SelectItem value="lifetime">Lifetime</SelectItem>
              <SelectItem value="granted">Granted access</SelectItem>
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
            <SelectTrigger className="h-8 w-[130px] border-border/60 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any status</SelectItem>
              <SelectItem value="verified">Verified</SelectItem>
              <SelectItem value="unverified">Unverified</SelectItem>
              <SelectItem value="suspended">Suspended</SelectItem>
              <SelectItem value="admin">Admins</SelectItem>
              <SelectItem value="cancelling">Cancelling</SelectItem>
              <SelectItem value="pastdue">Past due</SelectItem>
              <SelectItem value="dormant">Dormant 30d+</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
            <SelectTrigger className="h-8 w-[140px] border-border/60 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="joined-desc">Newest first</SelectItem>
              <SelectItem value="joined-asc">Oldest first</SelectItem>
              <SelectItem value="seen-desc">Recently active</SelectItem>
              <SelectItem value="seen-asc">Least active</SelectItem>
              <SelectItem value="name">Name A–Z</SelectItem>
            </SelectContent>
          </Select>
          <div className="ml-auto text-xs text-muted-foreground">
            {filtered.length} of {users.length}
          </div>
        </div>

        {usersQ.isLoading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading users…
          </div>
        ) : usersQ.error ? (
          <div className="p-10 text-center text-sm text-destructive">
            {usersQ.error instanceof Error ? usersQ.error.message : "Failed to load users."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-[13px]">
              <thead>
                <tr className="border-b border-border/60 text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-2">User</th>
                  <th className="px-3 py-2">Plan</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Via</th>
                  <th className="px-3 py-2 text-right">Trades</th>
                  <th className="px-3 py-2 text-right">Accts</th>
                  <th className="px-3 py-2">Joined</th>
                  <th className="px-3 py-2">Last seen</th>
                  <th className="px-3 py-2">Last trade</th>
                  <th className="w-10 px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {pageUsers.map((u) => {
                  const userIsAdmin = u.roles.includes("admin");
                  const isMe = u.id === me?.userId;
                  const a = act?.[u.id];
                  return (
                    <tr key={u.id} className="cursor-pointer border-b border-border/30 hover:bg-card/60" onClick={() => setDetailUserId(u.id)}>
                      <td className="px-3 py-1.5">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ring-1 ${
                              u.isLifetime ? "bg-amber-400/10 text-amber-300 ring-amber-400/50" : u.isPaid ? "bg-primary/10 text-primary ring-primary/50" : "bg-muted text-muted-foreground ring-border"
                            }`}
                          >
                            {initials(u.fullName, u.email)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 truncate font-medium">
                              <span className="truncate">{u.fullName || u.username || u.email.split("@")[0]}</span>
                              {userIsAdmin && <ShieldCheck className="h-3 w-3 shrink-0 text-primary" />}
                              {isMe && <span className="rounded-full border border-primary/40 bg-primary/10 px-1.5 text-[9px] font-semibold uppercase text-primary">you</span>}
                            </div>
                            <div className="max-w-[240px] truncate text-[11px] text-muted-foreground">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-1.5">
                        {u.isLifetime ? (
                          <Badge className="border-amber-400/40 bg-amber-400/15 px-1.5 py-0 text-[10px] text-amber-300"><Crown className="mr-1 h-2.5 w-2.5" />Lifetime</Badge>
                        ) : u.isPaid ? (
                          <Badge className="border-primary/40 bg-primary/15 px-1.5 py-0 text-[10px] text-primary">
                            <Sparkles className="mr-1 h-2.5 w-2.5" />
                            {u.hasGrantedPro ? "Granted" : u.subStatus === "trialing" ? "Trial" : "Pro"}
                          </Badge>
                        ) : u.welcomeState === "active" ? (
                          <>
                            <Badge className="border-emerald-400/40 bg-emerald-400/15 px-1.5 py-0 text-[10px] text-emerald-300"><Sparkles className="mr-1 h-2.5 w-2.5" />Trial</Badge>
                            <div className="mt-0.5 text-[9px] text-muted-foreground">ends {fmtDate(u.welcomeTrialEnd)}</div>
                          </>
                        ) : (
                          <>
                            <Badge variant="outline" className="border-border/60 px-1.5 py-0 text-[10px] text-muted-foreground">Free</Badge>
                            {u.welcomeState === "ended" && <div className="mt-0.5 text-[9px] text-muted-foreground">trial ended {fmtDate(u.welcomeTrialEnd)}</div>}
                          </>
                        )}
                        {u.isPaid && u.subCancelAtPeriodEnd && <div className="mt-0.5 text-[9px] text-amber-400">cancels {fmtDate(u.subCurrentPeriodEnd)}</div>}
                        {u.subStatus === "past_due" && <div className="mt-0.5 text-[9px] text-red-400">past due</div>}
                      </td>
                      <td className="px-3 py-1.5">
                        {u.isBanned ? (
                          <span className="text-[11px] font-medium text-red-400">Suspended</span>
                        ) : u.emailConfirmed ? (
                          <span className="text-[11px] text-primary">Verified</span>
                        ) : (
                          <span className="text-[11px] text-amber-400">Unverified</span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-[11px] capitalize text-muted-foreground">{u.provider}</td>
                      <td className="px-3 py-1.5 text-right text-xs tabular-nums">{a ? a.trades : <span className="text-muted-foreground">…</span>}</td>
                      <td className="px-3 py-1.5 text-right text-xs tabular-nums">{a ? a.accounts : <span className="text-muted-foreground">…</span>}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-[11px] text-muted-foreground" title={new Date(u.createdAt).toLocaleString()}>{fmtDate(u.createdAt)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-[11px] text-muted-foreground" title={u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleString() : ""}>{ago(u.lastSignInAt)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-[11px] text-muted-foreground">{a ? ago(a.lastTradeAt) : "…"}</td>
                      <td className="px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" className="h-7 w-7" disabled={busyId === u.id} aria-label="Actions">
                              {busyId === u.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem onClick={() => setDetailUserId(u.id)}>
                              <Eye className="mr-2 h-3.5 w-3.5" /> View details
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={isMe && userIsAdmin} onClick={() => void toggleAdmin(u.id, userIsAdmin)}>
                              {userIsAdmin ? <ShieldOff className="mr-2 h-3.5 w-3.5" /> : <ShieldAlert className="mr-2 h-3.5 w-3.5" />}
                              {userIsAdmin ? "Revoke admin" : "Make admin"}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {u.isBanned ? (
                              <DropdownMenuItem onClick={() => void toggleBan(u.id, true, u.email)}>
                                <RotateCcw className="mr-2 h-3.5 w-3.5" /> Reinstate
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem disabled={isMe} className="text-red-400 focus:text-red-300" onClick={() => setConfirmBan({ id: u.id, label: u.email })}>
                                <Ban className="mr-2 h-3.5 w-3.5" /> Suspend
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem disabled={isMe} className="text-destructive focus:text-destructive" onClick={() => setConfirmDelete({ id: u.id, label: u.email })}>
                              <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete user
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-sm text-muted-foreground">
                      <UserX className="mx-auto mb-2 h-5 w-5 opacity-50" /> No users match your filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-3 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            Rows
            <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
              <SelectTrigger className="h-7 w-[70px] border-border/60 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[25, 50, 100].map((n) => (
                  <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <span>
              {filtered.length === 0 ? 0 : safePage * pageSize + 1}–{Math.min(filtered.length, (safePage + 1) * pageSize)} of {filtered.length}
            </span>
            <Button size="icon" variant="outline" className="h-7 w-7 border-border/60" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} aria-label="Previous page">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="outline" className="h-7 w-7 border-border/60" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)} aria-label="Next page">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this user?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <span className="font-semibold text-foreground">{confirmDelete?.label}</span> from
              authentication and remove their profile. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={doDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete user
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmBan} onOpenChange={(o) => !o && setConfirmBan(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Suspend this user?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-semibold text-foreground">{confirmBan?.label}</span> will be
              instantly kicked out of the app and locked behind an "Account Suspended" screen the
              next time they load any page. You can reinstate them from this panel at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmBan && void toggleBan(confirmBan.id, false, confirmBan.label)}
              className="bg-red-500 text-white hover:bg-red-500/90"
            >
              Suspend user
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <UserDetailSheet
        userId={detailUserId}
        open={!!detailUserId}
        onOpenChange={(o) => !o && setDetailUserId(null)}
      />
    </div>
  );
}
