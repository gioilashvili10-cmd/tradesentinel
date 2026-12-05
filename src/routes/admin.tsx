import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Ban,
  CalendarPlus,
  Clock,
  CreditCard,
  MailWarning,
  Moon,
  Sun,
  UserMinus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  Download,
  Eye,
  Gift,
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
  Wrench,
} from "lucide-react";
import { adminListUsers, adminSetRole, adminDeleteUser, adminSetBan, adminUsersActivity } from "@/lib/admin.functions";
import { UserDetailSheet } from "@/components/admin/UserDetailSheet";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { getSession } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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
import { toast } from "@/lib/island-toast";
import { ManageUserAccess } from "@/components/admin/ManageUserAccess";
import { PhotoMigration } from "@/components/admin/PhotoMigration";
import { AdminIntro } from "@/components/admin/AdminIntro";
import { RevenueCard } from "@/components/admin/RevenueCard";
import { AdmAreaChart, AdmDonut, AdmHeat, AdmKpi } from "@/components/admin/AdmUi";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin · Essence" },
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
  const m = Math.floor((Date.now() - new Date(s).getTime()) / 60000);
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

/** A spreadsheet reads a cell that starts with = + - @ as a formula: names are typed by users, so defuse them. */
function csvCell(v: unknown) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const CARD = "adm-card adm-card-flush";

type PlanFilter = "all" | "free" | "trial" | "pro" | "lifetime" | "granted";
type StatusFilter = "all" | "verified" | "unverified" | "suspended" | "admin" | "cancelling" | "pastdue" | "dormant" | "trialending" | "trialended";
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

  // Portals (menus, dialogs, the user sheet) render outside the page, so the light palette is switched on at <html>.
  useLayoutEffect(() => {
    document.documentElement.classList.add("adm-on");
    return () => document.documentElement.classList.remove("adm-on");
  }, []);

  // Light is the default; the choice is remembered on this device.
  const [dark, setDark] = useState(false);
  useEffect(() => {
    try { if (localStorage.getItem("essence:adm-mode") === "dark") setDark(true); } catch { /* storage blocked */ }
  }, []);
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("adm-dark", dark);
    return () => document.documentElement.classList.remove("adm-dark");
  }, [dark]);
  function toggleMode() {
    const next = !dark;
    setDark(next);
    try { localStorage.setItem("essence:adm-mode", next ? "dark" : "light"); } catch { /* storage blocked */ }
  }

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
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; label: string; paid: boolean } | null>(null);
  const [deleteTyped, setDeleteTyped] = useState("");
  const [confirmBan, setConfirmBan] = useState<{ id: string; label: string } | null>(null);
  const [banReason, setBanReason] = useState("");
  const [confirmRole, setConfirmRole] = useState<{ id: string; label: string; grant: boolean } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailUserId, setDetailUserId] = useState<string | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [, tick] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);

  // "updated 2m ago" stays honest while the page is open
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);
  // "/" jumps to the search box
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const users = usersQ.data?.users ?? [];

  // ── platform metrics, all derived from the single user list ──
  const m = useMemo(() => {
    const now = Date.now();
    const seen = (u: (typeof users)[number], ms: number) => !!u.lastSignInAt && now - new Date(u.lastSignInAt).getTime() < ms;
    const joined = (u: (typeof users)[number], ms: number) => now - new Date(u.createdAt).getTime() < ms;
    const lifetime = users.filter((u) => u.isLifetime).length;
    const granted = users.filter((u) => u.hasGrantedPro && !u.isLifetime).length;
    const paid = users.filter((u) => u.isPaid && !u.isLifetime && !u.hasGrantedPro).length;
    const trial = users.filter((u) => u.welcomeState === "active").length;
    const trialEnded = users.filter((u) => u.welcomeState === "ended").length;
    const trialEndingSoon = users.filter((u) => u.welcomeState === "active" && u.welcomeTrialEnd && new Date(u.welcomeTrialEnd).getTime() - now < 2 * DAY).length;
    const providers = new Map<string, number>();
    for (const u of users) providers.set(u.provider, (providers.get(u.provider) ?? 0) + 1);
    const days = Array.from({ length: 30 }, (_, i) => {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - (29 - i));
      const end = new Date(start);
      end.setDate(end.getDate() + 1); // next local midnight (a day is not always 24 h)
      const a = start.getTime(), b = end.getTime();
      return { a, n: users.filter((u) => { const t = new Date(u.createdAt).getTime(); return t >= a && t < b; }).length };
    });
    return {
      total: users.length,
      verified: users.filter((u) => u.emailConfirmed).length,
      dau: users.filter((u) => seen(u, DAY)).length,
      wau: users.filter((u) => seen(u, 7 * DAY)).length,
      mau: users.filter((u) => seen(u, 30 * DAY)).length,
      new7: users.filter((u) => joined(u, 7 * DAY)).length,
      new30: users.filter((u) => joined(u, 30 * DAY)).length,
      prev7: users.filter((u) => joined(u, 14 * DAY) && !joined(u, 7 * DAY)).length,
      lifetime,
      granted,
      paid,
      trial,
      trialEnded,
      trialEndingSoon,
      free: users.length - lifetime - paid - granted - trial,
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
      if (plan === "pro" && !(u.isPaid && !u.isLifetime && !u.hasGrantedPro)) return false;
      if (plan === "lifetime" && !u.isLifetime) return false;
      if (plan === "granted" && !(u.hasGrantedPro && !u.isLifetime)) return false;
      if (status === "verified" && !u.emailConfirmed) return false;
      if (status === "unverified" && u.emailConfirmed) return false;
      if (status === "suspended" && !u.isBanned) return false;
      if (status === "admin" && !u.roles.includes("admin")) return false;
      if (status === "cancelling" && !(u.isPaid && u.subCancelAtPeriodEnd)) return false;
      if (status === "pastdue" && u.subStatus !== "past_due") return false;
      if (status === "dormant" && u.lastSignInAt && now - new Date(u.lastSignInAt).getTime() < 30 * DAY) return false;
      if (status === "trialending" && !(u.welcomeState === "active" && u.welcomeTrialEnd && new Date(u.welcomeTrialEnd).getTime() - now < 2 * DAY)) return false;
      if (status === "trialended" && u.welcomeState !== "ended") return false;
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

  async function doSetRole() {
    if (!confirmRole) return;
    const { id, grant, label } = confirmRole;
    setBusyId(id);
    try {
      await setRoleFn({ data: { userId: id, role: "admin", grant } });
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success(grant ? `${label} is now an admin.` : `Admin role removed from ${label}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed.");
    } finally {
      setBusyId(null);
      setConfirmRole(null);
    }
  }

  async function doDelete() {
    if (!confirmDelete) return;
    const { id, label } = confirmDelete;
    setBusyId(id);
    try {
      await deleteFn({ data: { userId: id } });
      await refresh();
      toast.success(`Deleted ${label}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed.");
    } finally {
      setBusyId(null);
      setConfirmDelete(null);
    }
  }

  async function doBan(userId: string, banned: boolean, label: string, reason?: string) {
    setBusyId(userId);
    try {
      await setBanFn({ data: { userId, banned, ...(banned && reason?.trim() ? { reason: reason.trim() } : {}) } });
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success(banned ? `Suspended ${label}.` : `Reinstated ${label}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed.");
    } finally {
      setBusyId(null);
      setConfirmBan(null);
    }
  }

  function exportCsv() {
    const rows = [
      ["email", "name", "username", "plan", "trial_ends", "status", "provider", "joined", "last_sign_in", "role"],
      ...filtered.map((u) => [
        u.email,
        u.fullName ?? "",
        u.username ?? "",
        u.isLifetime ? "lifetime" : u.hasGrantedPro ? "granted" : u.isPaid ? "pro" : u.welcomeState === "active" ? "trial" : u.welcomeState === "ended" ? "free (trial ended)" : "free",
        u.welcomeTrialEnd ?? "",
        u.isBanned ? "suspended" : u.emailConfirmed ? "verified" : "unverified",
        u.provider,
        u.createdAt,
        u.lastSignInAt ?? "",
        u.roles.includes("admin") ? "admin" : "user",
      ]),
    ];
    // the BOM makes Excel read Georgian / accented names correctly
    const blob = new Blob(["﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `essence-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /** Jump from a number on the overview to the matching rows. */
  function showRows(p: PlanFilter, s: StatusFilter) {
    setPlan(p);
    setStatus(s);
    setSearch("");
    window.setTimeout(() => tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  }

  // One intro element in the same place for both the waiting screen and the page, so it keeps playing across the switch.
  const intro = <AdminIntro ready={ready && isAdmin} denied={ready && !isAdmin} />;

  if (!ready || !isAdmin) {
    return (
      <>
        {intro}
        <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Verifying access…
        </div>
      </>
    );
  }

  // the user count day by day over the last 30 days (what it was a month ago, plus everyone who joined since)
  const usersSpark = m.days.reduce<number[]>((acc, d) => { acc.push((acc[acc.length - 1] ?? m.total - m.new30) + d.n); return acc; }, []);
  const segs = [
    { key: "free" as const, label: "Free", n: m.free },
    { key: "trial" as const, label: "Trial", n: m.trial },
    { key: "pro" as const, label: "Pro", n: m.paid },
    { key: "granted" as const, label: "Granted", n: m.granted },
    { key: "lifetime" as const, label: "Lifetime", n: m.lifetime },
  ];
  const attention: { label: string; hint: string; n: number; s: StatusFilter; icon: React.ReactNode }[] = [
    { label: "Payment failed", hint: "Card was declined", n: m.pastDue, s: "pastdue", icon: <CreditCard className="h-4 w-4" /> },
    { label: "Cancelling", hint: "Ends at period close", n: m.cancelling, s: "cancelling", icon: <UserMinus className="h-4 w-4" /> },
    { label: "Trial ends in 48h", hint: "Last chance to convert", n: m.trialEndingSoon, s: "trialending", icon: <Clock className="h-4 w-4" /> },
    { label: "Unverified email", hint: "Not confirmed yet", n: m.unverified, s: "unverified", icon: <MailWarning className="h-4 w-4" /> },
    { label: "Suspended", hint: "Locked out of the app", n: m.suspended, s: "suspended", icon: <Ban className="h-4 w-4" /> },
    { label: "Dormant 30d+", hint: "No sign-in for a month", n: m.dormant, s: "dormant", icon: <Moon className="h-4 w-4" /> },
  ];
  const pct = (now: number, before: number) => (before > 0 ? ((now - before) / before) * 100 : null);
  const tabs: { id: PlanFilter; label: string; n: number }[] = [
    { id: "all", label: "All", n: m.total },
    { id: "free", label: "Free", n: m.free },
    { id: "trial", label: "Trial", n: m.trial },
    { id: "pro", label: "Pro", n: m.paid },
    { id: "granted", label: "Granted", n: m.granted },
    { id: "lifetime", label: "Lifetime", n: m.lifetime },
  ];
  const filtersOn = plan !== "all" || status !== "all" || search.trim() !== "";
  const updatedAt = usersQ.dataUpdatedAt ? new Date(usersQ.dataUpdatedAt).toISOString() : null;

  return (
    <>
    {intro}
    <div className="adm mx-auto w-full max-w-[1400px] space-y-5 rounded-[28px] p-4 sm:p-7">
      {/* ───────────── header ───────────── */}
      <header className="adm-head">
        <div>
          <h1>Admin</h1>
          <p>Track users, plans and revenue across Essence.</p>
        </div>
        <div className="adm-head-actions">
          <span className="adm-live">
            <i className={cn(usersQ.isFetching && "is-busy")} />
            {usersQ.isFetching ? "Updating…" : updatedAt ? `Updated ${ago(updatedAt)}` : "—"}
          </span>
          <Button size="sm" variant="outline" className="adm-btn adm-btn-icon" onClick={toggleMode} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}>
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          <Button size="sm" variant="outline" className="adm-btn" onClick={() => void refresh()} disabled={usersQ.isFetching}>
            <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", usersQ.isFetching && "animate-spin")} /> Refresh
          </Button>
          <Button size="sm" variant="outline" className="adm-btn" onClick={exportCsv} disabled={filtered.length === 0}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
          <Button
            size="sm"
            className="adm-btn adm-btn-dark"
            onClick={() => {
              setToolsOpen(true);
              window.setTimeout(() => document.getElementById("admin-tools")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
            }}
          >
            <Gift className="mr-1.5 h-3.5 w-3.5" /> Grant access
          </Button>
        </div>
      </header>

      {/* ───────────── KPI cards ───────────── */}
      <section aria-label="Overview" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <AdmKpi
          label="Total users"
          value={m.total.toLocaleString("en-US")}
          icon={<Users className="h-4 w-4" />}
          spark={usersSpark}
          delta={pct(m.total, m.total - m.new30)}
          sub={<>vs. last month · <button className="underline-offset-2 hover:underline" onClick={() => showRows("all", "unverified")}>{m.unverified} unverified</button></>}
        />
        <AdmKpi label="Active · 24h" value={m.dau} icon={<Activity className="h-4 w-4" />} sub={`${m.wau} in 7 days · ${m.mau} in 30`} />
        <AdmKpi
          label="New this week"
          value={m.new7}
          icon={<CalendarPlus className="h-4 w-4" />}
          spark={m.days.map((d) => d.n)}
          delta={pct(m.new7, m.prev7)}
          sub={`vs. previous week · ${m.new30} in 30 days`}
        />
        <AdmKpi
          label="On free trial"
          value={m.trial}
          icon={<Sparkles className="h-4 w-4" />}
          sub={m.trialEndingSoon ? `${m.trialEndingSoon} ending within 48h` : `trial → Pro ${m.trialConv.toFixed(0)}%`}
        />
        <AdmKpi
          dark
          label="Paying"
          value={m.paid + m.lifetime}
          icon={<Crown className="h-4 w-4" />}
          sub={`${m.conv.toFixed(1)}% of users${m.lifetime ? ` · ${m.lifetime} lifetime` : ""}`}
        />
      </section>

      {/* ───────────── revenue + plans ───────────── */}
      <section className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <RevenueCard />

        <div className="adm-card">
          <div className="adm-card-head">
            <h2>Plans</h2>
          </div>
          <AdmDonut segs={segs} total={m.total} centerLabel="Total users" onPick={(k) => showRows(k as PlanFilter, "all")} />
          <div className="adm-foot">
            <span>Sign-in</span>
            {m.providers.map(([p, n]) => (
              <span key={p} className="adm-tag capitalize">{p} <b>{n}</b></span>
            ))}
            <span className="ml-auto">Card trial used <b>{m.trialUsed}</b></span>
          </div>
        </div>
      </section>

      {/* ───────────── sign-ups + activity ───────────── */}
      <section className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <div className="adm-card">
          <div className="adm-card-head">
            <h2>Sign-ups</h2>
            <span className="adm-chip">Last 30 days</span>
          </div>
          <div className="adm-big">
            <b>{m.new30}</b>
            <span className="adm-pill"><ArrowUpRight className="h-3 w-3" />{m.new7} this week</span>
          </div>
          <AdmAreaChart
            label="Sign-ups per day, last 30 days"
            points={m.days.map((d) => ({ label: new Date(d.a).toLocaleDateString(undefined, { month: "short", day: "numeric" }), v: d.n }))}
            fmtTick={(v) => String(v)}
            fmtTip={(v) => `${v} ${v === 1 ? "sign-up" : "sign-ups"}`}
          />
        </div>

        <div className="adm-card">
          <div className="adm-card-head">
            <h2>User activity</h2>
            <span className="adm-chip">Last sign-ins</span>
          </div>
          <AdmHeat stamps={users.map((u) => u.lastSignInAt)} />
        </div>
      </section>

      {/* ───────────── needs attention ───────────── */}
      <section>
        <div className="adm-card">
          <div className="adm-card-head">
            <h2>Needs attention</h2>
            <span className="adm-link">{attention.filter((a) => a.n > 0).length} open</span>
          </div>
          <div className="adm-table adm-table-2">
            <div className="adm-table-h"><span>Issue</span><span>Users</span><span /></div>
            <div className="adm-table-h adm-table-h2"><span>Issue</span><span>Users</span><span /></div>
            {attention.map((a) => (
              <button key={a.s} type="button" disabled={a.n === 0} onClick={() => showRows("all", a.s)} className="adm-table-r">
                <span className="adm-row-name"><i>{a.icon}</i><span><b>{a.label}</b><em>{a.hint}</em></span></span>
                <span className="adm-num">{a.n}</span>
                <span className={cn("adm-go", a.n === 0 && "is-off")}>{a.n === 0 ? "Clear" : <>View <ArrowUpRight className="h-3 w-3" /></>}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────── users ───────────── */}
      <div ref={tableRef} className={cn(CARD, "scroll-mt-4")}>
        <div className="space-y-3 border-b border-border/60 p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border/60 bg-background/40 p-1">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setPlan(t.id)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                    plan === t.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.label}
                  <span className="tabular-nums opacity-70">{t.n}</span>
                </button>
              ))}
            </div>
            <div className="ml-auto text-xs text-muted-foreground">
              {filtered.length} of {users.length}
              {filtersOn && (
                <button className="ml-2 text-primary hover:underline" onClick={() => { setPlan("all"); setStatus("all"); setSearch(""); }}>
                  Clear
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search email, name, username, id…"
                className="h-9 border-border/60 bg-background/40 pl-8 pr-8 text-xs"
              />
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-border/70 px-1.5 text-[10px] text-muted-foreground sm:block">/</kbd>
            </div>
            <Select value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
              <SelectTrigger className="h-9 w-[150px] border-border/60 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any status</SelectItem>
                <SelectItem value="verified">Verified</SelectItem>
                <SelectItem value="unverified">Unverified</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
                <SelectItem value="admin">Admins</SelectItem>
                <SelectItem value="cancelling">Cancelling</SelectItem>
                <SelectItem value="pastdue">Payment failed</SelectItem>
                <SelectItem value="trialending">Trial ends in 48h</SelectItem>
                <SelectItem value="trialended">Trial ended</SelectItem>
                <SelectItem value="dormant">Dormant 30d+</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              <SelectTrigger className="h-9 w-[150px] border-border/60 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="joined-desc">Newest first</SelectItem>
                <SelectItem value="joined-asc">Oldest first</SelectItem>
                <SelectItem value="seen-desc">Recently active</SelectItem>
                <SelectItem value="seen-asc">Least active</SelectItem>
                <SelectItem value="name">Name A–Z</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {usersQ.isLoading ? (
          <div className="space-y-px p-3">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 px-1 py-2.5">
                <Skeleton className="h-8 w-8 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3 w-40" />
                  <Skeleton className="h-2.5 w-56" />
                </div>
                <Skeleton className="hidden h-5 w-16 sm:block" />
                <Skeleton className="hidden h-3 w-20 sm:block" />
              </div>
            ))}
          </div>
        ) : usersQ.error ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            <div className="text-sm text-destructive">{usersQ.error instanceof Error ? usersQ.error.message : "Failed to load users."}</div>
            <Button size="sm" variant="outline" onClick={() => void usersQ.refetch()}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Try again
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-[13px]">
              <thead>
                <tr className="border-b border-border/60 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  <th className="px-4 py-2.5">User</th>
                  <th className="px-3 py-2.5">Plan</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="hidden px-3 py-2.5 text-right md:table-cell">Trades</th>
                  <th className="hidden px-3 py-2.5 text-right md:table-cell">Accts</th>
                  <th className="hidden px-3 py-2.5 lg:table-cell">Joined</th>
                  <th className="px-3 py-2.5">Last seen</th>
                  <th className="hidden px-3 py-2.5 xl:table-cell">Last trade</th>
                  <th className="w-10 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {pageUsers.map((u) => {
                  const userIsAdmin = u.roles.includes("admin");
                  const isMe = u.id === me?.userId;
                  const a = act?.[u.id];
                  const online = !!u.lastSignInAt && Date.now() - new Date(u.lastSignInAt).getTime() < DAY;
                  return (
                    <tr
                      key={u.id}
                      className="group cursor-pointer border-b border-border/30 transition-colors last:border-0 hover:bg-primary/[0.04]"
                      onClick={() => setDetailUserId(u.id)}
                    >
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-3">
                          <div
                            className={cn(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ring-1",
                              u.isLifetime ? "bg-amber-400/10 text-amber-300 ring-amber-400/50" : u.isPaid ? "bg-primary/10 text-primary ring-primary/50" : "bg-muted text-muted-foreground ring-border",
                            )}
                          >
                            {initials(u.fullName, u.email)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-medium">
                              <span className="max-w-[200px] truncate">{u.fullName || u.username || u.email.split("@")[0]}</span>
                              {userIsAdmin && <ShieldCheck className="h-3 w-3 shrink-0 text-primary" aria-label="Admin" />}
                              {isMe && <span className="rounded-full border border-primary/40 bg-primary/10 px-1.5 text-[9px] font-semibold uppercase text-primary">you</span>}
                            </div>
                            <div className="max-w-[260px] truncate text-[11px] text-muted-foreground">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        {u.isLifetime ? (
                          <Badge className="border-amber-400/40 bg-amber-400/15 px-1.5 py-0 text-[10px] text-amber-300"><Crown className="mr-1 h-2.5 w-2.5" />Lifetime</Badge>
                        ) : u.isPaid ? (
                          <Badge className="border-primary/40 bg-primary/15 px-1.5 py-0 text-[10px] text-primary">
                            <Sparkles className="mr-1 h-2.5 w-2.5" />
                            {u.hasGrantedPro ? "Granted" : u.subStatus === "trialing" ? "Card trial" : "Pro"}
                          </Badge>
                        ) : u.welcomeState === "active" ? (
                          <>
                            <Badge className="border-emerald-400/40 bg-emerald-400/15 px-1.5 py-0 text-[10px] text-emerald-300"><Sparkles className="mr-1 h-2.5 w-2.5" />Trial</Badge>
                            <div className="mt-0.5 text-[10px] text-muted-foreground">ends {fmtDate(u.welcomeTrialEnd)}</div>
                          </>
                        ) : (
                          <>
                            <Badge variant="outline" className="border-border/60 px-1.5 py-0 text-[10px] text-muted-foreground">Free</Badge>
                            {u.welcomeState === "ended" && <div className="mt-0.5 text-[10px] text-muted-foreground">trial ended {fmtDate(u.welcomeTrialEnd)}</div>}
                          </>
                        )}
                        {u.hasGrantedPro && u.proAccessUntil && <div className="mt-0.5 text-[10px] text-muted-foreground">until {fmtDate(u.proAccessUntil)}</div>}
                        {u.isPaid && u.subCancelAtPeriodEnd && <div className="mt-0.5 text-[10px] text-amber-400">cancels {fmtDate(u.subCurrentPeriodEnd)}</div>}
                        {u.subStatus === "past_due" && <div className="mt-0.5 text-[10px] text-red-400">payment failed</div>}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <span className={cn("h-1.5 w-1.5 rounded-full", u.isBanned ? "bg-red-400" : u.emailConfirmed ? "bg-primary" : "bg-amber-400")} />
                          <span className={u.isBanned ? "font-medium text-red-400" : u.emailConfirmed ? "text-foreground/80" : "text-amber-400"}>
                            {u.isBanned ? "Suspended" : u.emailConfirmed ? "Verified" : "Unverified"}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10px] capitalize text-muted-foreground">{u.provider}</div>
                      </td>
                      <td className="hidden px-3 py-2 text-right text-xs tabular-nums md:table-cell">{a ? a.trades : <Skeleton className="ml-auto h-3 w-6" />}</td>
                      <td className="hidden px-3 py-2 text-right text-xs tabular-nums md:table-cell">{a ? a.accounts : <Skeleton className="ml-auto h-3 w-4" />}</td>
                      <td className="hidden whitespace-nowrap px-3 py-2 text-[11px] text-muted-foreground lg:table-cell" title={new Date(u.createdAt).toLocaleString()}>{fmtDate(u.createdAt)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-[11px] text-muted-foreground" title={u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleString() : ""}>
                        <span className="inline-flex items-center gap-1.5">
                          {online && <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_6px_rgba(var(--theme-ui-rgb),calc(.8*var(--glow)))]" />}
                          {ago(u.lastSignInAt)}
                        </span>
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-2 text-[11px] text-muted-foreground xl:table-cell">{a ? ago(a.lastTradeAt) : <Skeleton className="h-3 w-12" />}</td>
                      <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busyId === u.id} aria-label="Actions">
                              {busyId === u.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem onClick={() => setDetailUserId(u.id)}>
                              <Eye className="mr-2 h-3.5 w-3.5" /> View details
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={isMe && userIsAdmin} onClick={() => setConfirmRole({ id: u.id, label: u.email, grant: !userIsAdmin })}>
                              {userIsAdmin ? <ShieldOff className="mr-2 h-3.5 w-3.5" /> : <ShieldAlert className="mr-2 h-3.5 w-3.5" />}
                              {userIsAdmin ? "Revoke admin" : "Make admin"}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {u.isBanned ? (
                              <DropdownMenuItem onClick={() => void doBan(u.id, false, u.email)}>
                                <RotateCcw className="mr-2 h-3.5 w-3.5" /> Reinstate
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem disabled={isMe} className="text-red-400 focus:text-red-300" onClick={() => { setBanReason(""); setConfirmBan({ id: u.id, label: u.email }); }}>
                                <Ban className="mr-2 h-3.5 w-3.5" /> Suspend
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              disabled={isMe}
                              className="text-destructive focus:text-destructive"
                              onClick={() => { setDeleteTyped(""); setConfirmDelete({ id: u.id, label: u.email, paid: u.isPaid && !u.isLifetime && !u.hasGrantedPro }); }}
                            >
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
                    <td colSpan={9} className="px-4 py-14 text-center text-sm text-muted-foreground">
                      <UserX className="mx-auto mb-2 h-5 w-5 opacity-50" />
                      No users match these filters.
                      {filtersOn && (
                        <div className="mt-2">
                          <button className="text-primary hover:underline" onClick={() => { setPlan("all"); setStatus("all"); setSearch(""); }}>Clear filters</button>
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-2.5 text-xs text-muted-foreground">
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
            <span className="tabular-nums">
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
      </div>

      {/* ───────────── tools ───────────── */}
      <section id="admin-tools" className="scroll-mt-4 space-y-3">
        <button
          onClick={() => setToolsOpen((v) => !v)}
          aria-expanded={toolsOpen}
          className="flex w-full items-center gap-2.5 rounded-xl border border-border/60 bg-card/50 px-4 py-3 text-left transition-colors hover:border-primary/30"
        >
          <Wrench className="h-4 w-4 text-muted-foreground" />
          <div className="flex-1">
            <div className="text-sm font-medium">Access &amp; maintenance</div>
            <div className="text-[11px] text-muted-foreground">Grant Pro by email · whitelist · move old photos to Storage</div>
          </div>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", toolsOpen && "rotate-180")} />
        </button>
        {toolsOpen && (
          <div className="space-y-3">
            <ManageUserAccess />
            <PhotoMigration />
          </div>
        )}
      </section>

      {/* ───────────── dialogs ───────────── */}
      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this user?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  <span className="font-semibold text-foreground">{confirmDelete?.label}</span> will be permanently removed from
                  authentication together with their profile. This cannot be undone.
                </p>
                {confirmDelete?.paid && (
                  <p className="rounded-md border border-amber-400/40 bg-amber-400/10 p-2.5 text-xs text-amber-200">
                    This user has an active paid subscription. Deleting the account does not stop the billing — open their details and use
                    “Revoke” first so the subscription is cancelled.
                  </p>
                )}
                <div>
                  <div className="mb-1.5 text-xs">Type the email to confirm</div>
                  <Input
                    value={deleteTyped}
                    onChange={(e) => setDeleteTyped(e.target.value)}
                    placeholder={confirmDelete?.label}
                    autoComplete="off"
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteTyped.trim().toLowerCase() !== (confirmDelete?.label ?? "\u0000").toLowerCase()}
              onClick={() => void doDelete()}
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
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  <span className="font-semibold text-foreground">{confirmBan?.label}</span> will be kicked out of the app and locked behind an
                  “Account Suspended” screen the next time they load any page. You can reinstate them here at any time.
                </p>
                <div>
                  <div className="mb-1.5 text-xs">Reason (optional, kept on the account)</div>
                  <Input value={banReason} onChange={(e) => setBanReason(e.target.value)} maxLength={200} placeholder="Policy violation" className="h-9 text-xs" />
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmBan && void doBan(confirmBan.id, true, confirmBan.label, banReason)}
              className="bg-red-500 text-white hover:bg-red-500/90"
            >
              Suspend user
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmRole} onOpenChange={(o) => !o && setConfirmRole(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmRole?.grant ? "Make this user an admin?" : "Remove admin rights?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmRole?.grant
                ? <>An admin can see every user, grant or revoke Pro, suspend and delete accounts. Give it only to people you fully trust: <span className="font-semibold text-foreground">{confirmRole?.label}</span>.</>
                : <><span className="font-semibold text-foreground">{confirmRole?.label}</span> will lose access to this panel.</>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void doSetRole()}>{confirmRole?.grant ? "Make admin" : "Remove admin"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <UserDetailSheet
        userId={detailUserId}
        open={!!detailUserId}
        onOpenChange={(o) => !o && setDetailUserId(null)}
      />
    </div>
    </>
  );
}
