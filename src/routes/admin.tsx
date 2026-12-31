import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { flushSync } from "react-dom";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity, AlertTriangle, ArrowUpRight, Ban, CalendarPlus, Clock, CreditCard, MailWarning, Moon, Sun, UserMinus, ChevronDown, ChevronLeft, ChevronRight, Crown, Download, Eye, Gift, Loader2, MoreHorizontal, RefreshCw, RotateCcw, Search, ShieldAlert, ShieldCheck, ShieldOff, Sparkles, Trash2, UserX, Users, Wrench, ArrowDown, ArrowUp, Copy, X,
} from "lucide-react";
import { adminListUsers, adminSetRole, adminDeleteUser, adminSetBan, adminUsersActivity } from "@/lib/admin.functions";
import { UserDetailSheet } from "@/components/admin/UserDetailSheet";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { getSession } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { FeedbackInbox } from "@/components/admin/FeedbackInbox";
import { AdmAreaChart, AdmDonut, AdmHeat, AdmKpi } from "@/components/admin/AdmUi";
import { ADMIN_SECTIONS, AdminShell, sectionFromHash, type AdminSection } from "@/components/admin/AdminShell";
import { CommandPalette, type Command } from "@/components/admin/CommandPalette";
import { Cohorts, Funnel, LatestActivity, SignInMethods } from "@/components/admin/Insights";
import "@/components/admin/admin-shell.css";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin · Realm" },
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
  function toggleMode(e: React.MouseEvent<HTMLButtonElement>) {
    const next = !dark;
    try { localStorage.setItem("essence:adm-mode", next ? "dark" : "light"); } catch { /* storage blocked */ }
    const root = document.documentElement;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    type VT = { ready: Promise<void>; finished: Promise<void> };
    const start = (document as unknown as { startViewTransition?: (cb: () => void) => VT }).startViewTransition;
    if (calm) { setDark(next); return; }
    if (!start) {
      // no View Transitions: let every colour ease across instead
      root.classList.add("adm-xfade");
      setDark(next);
      window.setTimeout(() => root.classList.remove("adm-xfade"), 600);
      return;
    }
    // The new palette spreads out as a circle from the switch itself.
    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.classList.add("adm-vt");
    const t = start.call(document, () => { flushSync(() => setDark(next)); });
    void t.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 720, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => { /* transition skipped */ });
    void t.finished.catch(() => undefined).finally(() => root.classList.remove("adm-vt"));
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
  // One section at a time; the choice lives in the address (#users) so a reload or a shared link lands on it.
  const [section, setSectionState] = useState<AdminSection>(() => (typeof window === "undefined" ? "overview" : sectionFromHash(window.location.hash)));
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const setSection = useCallback((id: AdminSection) => {
    setSectionState(id);
    window.history.replaceState(window.history.state, "", id === "overview" ? window.location.pathname + window.location.search : `#${id}`);
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const onHash = () => setSectionState(sectionFromHash(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const [, tick] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);

  // "updated 2m ago" stays honest while the page is open
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);
  // Ctrl/⌘ K opens search from anywhere; "/" jumps to the users search box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPaletteOpen((o) => !o); return; }
      const el = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      e.preventDefault();
      setSection("users");
      window.setTimeout(() => searchRef.current?.focus(), 30);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSection]);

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
      // of everyone whose free week is over (or who paid), how many chose Realm+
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
    enabled: ready && isAdmin && section === "users" && pageIds.length > 0,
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

  function exportCsv(list: typeof filtered = filtered) {
    const rows = [
      ["email", "name", "username", "plan", "trial_ends", "status", "provider", "joined", "last_sign_in", "role"],
      ...list.map((u) => [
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
    a.download = `realm-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /** Jump from a number on the overview to the matching rows. */
  function showRows(p: PlanFilter, s: StatusFilter) {
    setPlan(p);
    setStatus(s);
    setSearch("");
    setSection("users");
  }

  // ── selection ──
  const chosen = users.filter((u) => selected.has(u.id));
  const pageAllOn = pageUsers.length > 0 && pageUsers.every((u) => selected.has(u.id));
  function toggleOne(id: string) {
    setSelected((cur) => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }
  function togglePage() {
    setSelected((cur) => { const next = new Set(cur); for (const u of pageUsers) { if (pageAllOn) next.delete(u.id); else next.add(u.id); } return next; });
  }
  async function copyEmails(list: typeof filtered) {
    const text = list.map((u) => u.email).filter(Boolean).join(", ");
    try { await navigator.clipboard.writeText(text); toast.success(`Copied ${list.length} email${list.length === 1 ? "" : "s"}.`); }
    catch { toast.error("The browser blocked copying."); }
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
    { key: "pro" as const, label: "Realm+", n: m.paid },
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
    { id: "pro", label: "Realm+", n: m.paid },
    { id: "granted", label: "Granted", n: m.granted },
    { id: "lifetime", label: "Lifetime", n: m.lifetime },
  ];
  const filtersOn = plan !== "all" || status !== "all" || search.trim() !== "";
  const commands: Command[] = [
    ...ADMIN_SECTIONS.map((x) => ({ id: `go-${x.id}`, label: `Go to ${x.label}`, hint: x.sub, run: () => setSection(x.id) })),
    { id: "pastdue", label: "Show failed payments", hint: `${m.pastDue} users`, run: () => showRows("all", "pastdue") },
    { id: "trialending", label: "Show trials ending in 48h", hint: `${m.trialEndingSoon} users`, run: () => showRows("all", "trialending") },
    { id: "unverified", label: "Show unverified emails", hint: `${m.unverified} users`, run: () => showRows("all", "unverified") },
    { id: "refresh", label: "Refresh data", run: () => void refresh() },
    { id: "export", label: "Export the filtered users to CSV", hint: `${filtered.length} rows`, run: () => exportCsv() },
    { id: "theme", label: dark ? "Switch to light theme" : "Switch to dark theme", run: () => { const next = !dark; try { localStorage.setItem("essence:adm-mode", next ? "dark" : "light"); } catch { /* storage blocked */ } setDark(next); } },
  ];
  const updatedAt = usersQ.dataUpdatedAt ? new Date(usersQ.dataUpdatedAt).toISOString() : null;

  return (
    <>
    {intro}
    <div className="adm mx-auto w-full max-w-[96rem] rounded-[1.75rem] p-3 sm:p-5">
      <AdminShell
        section={section}
        onSection={setSection}
        counts={{ users: m.total, overview: attention.reduce((t, a) => t + (a.s === "pastdue" || a.s === "trialending" ? a.n : 0), 0) }}
        onSearch={() => setPaletteOpen(true)}
        footer={
          <>
            <span className="adm-live">
              <i className={cn(usersQ.isFetching && "is-busy")} />
              {usersQ.isFetching ? "Updating…" : updatedAt ? `Updated ${ago(updatedAt)}` : "—"}
            </span>
            <button type="button" role="switch" aria-checked={dark} className="adm-switch" onClick={toggleMode} aria-label="Dark mode" title={dark ? "Switch to light" : "Switch to dark"}>
              <span className="adm-switch-bg" aria-hidden><Sun /><Moon /></span>
              <span className="adm-switch-knob" aria-hidden><Sun className="k-sun" /><Moon className="k-moon" /></span>
            </button>
          </>
        }
        actions={
          <>
            <Button size="sm" variant="outline" className="adm-btn" onClick={() => void refresh()} disabled={usersQ.isFetching}>
              <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", usersQ.isFetching && "animate-spin")} /> Refresh
            </Button>
            <Button size="sm" variant="outline" className="adm-btn" onClick={() => exportCsv()} disabled={filtered.length === 0}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" className="adm-btn adm-btn-dark" onClick={() => setSection("tools")}>
              <Gift className="mr-1.5 h-3.5 w-3.5" /> Grant access
            </Button>
          </>
        }
      >
        {usersQ.error && section !== "users" && (
          <div className="adm-card adm-empty">
            <AlertTriangle className="mx-auto mb-3 h-5 w-5 text-destructive" />
            <div className="text-destructive">{usersQ.error instanceof Error ? usersQ.error.message : "Failed to load users."}</div>
            <button type="button" className="adm-btn adm-reveal mt-4" onClick={() => void usersQ.refetch()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Try again</button>
          </div>
        )}

        {section === "overview" && (
          <>
            <section aria-label="Key numbers" className="admx-kpis">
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
          sub={m.trialEndingSoon ? `${m.trialEndingSoon} ending within 48h` : `trial → Realm+ ${m.trialConv.toFixed(0)}%`}
        />
        <AdmKpi
          dark
          label="Paying"
          value={m.paid + m.lifetime}
          icon={<Crown className="h-4 w-4" />}
          sub={`${m.conv.toFixed(1)}% of users${m.lifetime ? ` · ${m.lifetime} lifetime` : ""}`}
        />
            </section>
            <div className="admx-two">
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
              <LatestActivity users={users} onUser={setDetailUserId} />
            </div>
            <div className="admx-two">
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
            </div>
          </>
        )}

        {section === "users" && (
          <div ref={tableRef} className="adm-card adm-card-flush">
            <div className="adm-users-bar">
              <div className="adm-bar-row">
                <div className="adm-seg" role="tablist" aria-label="Plan">
                  {tabs.map((t) => (
                    <button key={t.id} type="button" role="tab" aria-selected={plan === t.id} onClick={() => setPlan(t.id)} className={cn(plan === t.id && "is-on")}>
                      {t.label}
                      <em>{t.n}</em>
                    </button>
                  ))}
                </div>
                <div className="adm-count">
                  {filtered.length} of {users.length}
                  {filtersOn && (
                    <button type="button" className="adm-clear" onClick={() => { setPlan("all"); setStatus("all"); setSearch(""); }}>Clear</button>
                  )}
                </div>
              </div>
              <div className="adm-bar-row">
                <div className="adm-search">
                  <Search className="h-3.5 w-3.5" />
                  <input
                    ref={searchRef}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search email, name, username, id…"
                    aria-label="Search users"
                  />
                  <kbd>/</kbd>
                </div>
                <Select value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
                  <SelectTrigger className="adm-select is-lg min-w-[8.75rem]" aria-label="Status"><SelectValue /></SelectTrigger>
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
                  <SelectTrigger className="adm-select is-lg min-w-[8.75rem]" aria-label="Sort"><SelectValue /></SelectTrigger>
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
              <div className="adm-scroll space-y-px p-4">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="flex items-center gap-3 px-2 py-3">
                    <Skeleton className="h-9 w-9 rounded-full" />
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
              <div className="adm-empty">
                <AlertTriangle className="mx-auto mb-3 h-5 w-5 text-destructive" />
                <div className="text-destructive">{usersQ.error instanceof Error ? usersQ.error.message : "Failed to load users."}</div>
                <button type="button" className="adm-btn adm-reveal mt-4" onClick={() => void usersQ.refetch()}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Try again
                </button>
              </div>
            ) : (
              <div className="adm-scroll">
                <table className="adm-users">
                  <thead>
                    <tr>
                      <th className="w-8"><input type="checkbox" className="admx-check" aria-label="Select everyone on this page" checked={pageAllOn} onChange={togglePage} /></th>
                      <th aria-sort={sort === "name" ? "ascending" : "none"}><button type="button" className="admx-sort" onClick={() => setSort(sort === "name" ? "joined-desc" : "name")}>User {sort === "name" && <ArrowUp />}</button></th>
                      <th>Plan</th>
                      <th>Status</th>
                      <th className="is-r hidden md:table-cell">Trades</th>
                      <th className="is-r hidden md:table-cell">Accts</th>
                      <th className="hidden lg:table-cell" aria-sort={sort === "joined-desc" ? "descending" : sort === "joined-asc" ? "ascending" : "none"}><button type="button" className="admx-sort" onClick={() => setSort(sort === "joined-desc" ? "joined-asc" : "joined-desc")}>Joined {sort === "joined-desc" ? <ArrowDown /> : sort === "joined-asc" ? <ArrowUp /> : null}</button></th>
                      <th aria-sort={sort === "seen-desc" ? "descending" : sort === "seen-asc" ? "ascending" : "none"}><button type="button" className="admx-sort" onClick={() => setSort(sort === "seen-desc" ? "seen-asc" : "seen-desc")}>Last seen {sort === "seen-desc" ? <ArrowDown /> : sort === "seen-asc" ? <ArrowUp /> : null}</button></th>
                      <th className="hidden xl:table-cell">Last trade</th>
                      <th className="w-12" />
                    </tr>
                  </thead>
                  <tbody>
                    {pageUsers.map((u) => {
                      const userIsAdmin = u.roles.includes("admin");
                      const isMe = u.id === me?.userId;
                      const a = act?.[u.id];
                      const online = !!u.lastSignInAt && Date.now() - new Date(u.lastSignInAt).getTime() < DAY;
                      const tone = u.isBanned ? "is-bad" : u.emailConfirmed ? "" : "is-warn";
                      return (
                        <tr key={u.id} onClick={() => setDetailUserId(u.id)} className={cn(selected.has(u.id) && "admx-row-on")}>
                          <td onClick={(e) => e.stopPropagation()}>
                            <input type="checkbox" className="admx-check" aria-label={`Select ${u.email}`} checked={selected.has(u.id)} onChange={() => toggleOne(u.id)} />
                          </td>
                          <td>
                            <div className="adm-user">
                              <div className={cn("adm-avatar", u.isLifetime ? "is-life" : u.isPaid && "is-pro")}>{initials(u.fullName, u.email)}</div>
                              <div className="min-w-0">
                                <div className="adm-user-name">
                                  <span className="truncate">{u.fullName || u.username || u.email.split("@")[0]}</span>
                                  {userIsAdmin && <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-label="Admin" />}
                                  {isMe && <span className="adm-you">you</span>}
                                </div>
                                <div className="adm-user-mail">{u.email}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            {u.isLifetime ? (
                              <span className="adm-badge is-life"><Crown />Lifetime</span>
                            ) : u.isPaid ? (
                              <span className="adm-badge is-pro"><Sparkles />{u.hasGrantedPro ? "Granted" : u.subStatus === "trialing" ? "Card trial" : "Realm+"}</span>
                            ) : u.welcomeState === "active" ? (
                              <>
                                <span className="adm-badge is-trial"><Sparkles />Trial</span>
                                <div className="adm-sub">ends {fmtDate(u.welcomeTrialEnd)}</div>
                              </>
                            ) : (
                              <>
                                <span className="adm-badge">Free</span>
                                {u.welcomeState === "ended" && <div className="adm-sub">trial ended {fmtDate(u.welcomeTrialEnd)}</div>}
                              </>
                            )}
                            {u.hasGrantedPro && u.proAccessUntil && <div className="adm-sub">until {fmtDate(u.proAccessUntil)}</div>}
                            {u.isPaid && u.subCancelAtPeriodEnd && <div className="adm-sub is-warn">cancels {fmtDate(u.subCurrentPeriodEnd)}</div>}
                            {u.subStatus === "past_due" && <div className="adm-sub is-bad">payment failed</div>}
                          </td>
                          <td>
                            <div className={cn("adm-state", tone)}>
                              <i />
                              {u.isBanned ? "Suspended" : u.emailConfirmed ? "Verified" : "Unverified"}
                            </div>
                            <div className="adm-prov">{u.provider}</div>
                          </td>
                          <td className="is-r hidden md:table-cell">{a ? <span className={cn("adm-n", a.trades === 0 && "is-zero")}>{a.trades}</span> : <Skeleton className="ml-auto h-3 w-6" />}</td>
                          <td className="is-r hidden md:table-cell">{a ? <span className={cn("adm-n", a.accounts === 0 && "is-zero")}>{a.accounts}</span> : <Skeleton className="ml-auto h-3 w-4" />}</td>
                          <td className="adm-date hidden lg:table-cell" title={new Date(u.createdAt).toLocaleString()}>{fmtDate(u.createdAt)}</td>
                          <td title={u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleString() : ""}>
                            <span className="adm-seen">
                              {online && <i />}
                              {ago(u.lastSignInAt)}
                            </span>
                          </td>
                          <td className="adm-date hidden xl:table-cell">{a ? ago(a.lastTradeAt) : <Skeleton className="h-3 w-12" />}</td>
                          <td onClick={(e) => e.stopPropagation()}>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button type="button" className="adm-icon-btn" disabled={busyId === u.id} aria-label="Actions">
                                  {busyId === u.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-48">
                                <DropdownMenuItem onClick={() => setDetailUserId(u.id)}>
                                  <Eye className="mr-2 h-3.5 w-3.5" /> View details
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => void copyEmails([u])}>
                                  <Copy className="mr-2 h-3.5 w-3.5" /> Copy email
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
                  </tbody>
                </table>
                {filtered.length === 0 && (
                  <div className="adm-empty">
                    <UserX className="mx-auto mb-2 h-5 w-5 opacity-60" />
                    No users match these filters.
                    {filtersOn && (
                      <div className="mt-2">
                        <button type="button" className="adm-clear" onClick={() => { setPlan("all"); setStatus("all"); setSearch(""); }}>Clear filters</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="adm-users-foot">
              <div className="flex items-center gap-2">
                Rows
                <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
                  <SelectTrigger className="adm-select" aria-label="Rows per page"><SelectValue /></SelectTrigger>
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
                <button type="button" className="adm-icon-btn" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} aria-label="Previous page">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button type="button" className="adm-icon-btn" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)} aria-label="Next page">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
            {chosen.length > 0 && (
              <div className="admx-bulk" role="region" aria-label="Selected users">
                <span><b>{chosen.length}</b> selected</span>
                <button type="button" onClick={() => void copyEmails(chosen)}><Copy /> Copy emails</button>
                <button type="button" onClick={() => exportCsv(chosen)}><Download /> Export</button>
                <button type="button" onClick={() => setSelected(new Set())}><X /> Clear</button>
              </div>
            )}
          </div>
        )}

        {section === "revenue" && (
          <div className="admx-two">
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
          </div>
        )}

        {section === "insights" && (
          <>
            <div className="admx-two admx-even">
              <Funnel users={users} />
              <SignInMethods users={users} />
            </div>
            <Cohorts users={users} />
            <div className="admx-two">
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
            </div>
          </>
        )}

        {section === "feedback" && <FeedbackInbox />}

        {section === "tools" && (
          <>
            <ManageUserAccess />
            <PhotoMigration />
          </>
        )}
      </AdminShell>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        commands={commands}
        users={users.map((u) => ({ id: u.id, email: u.email, name: u.fullName || u.username, plan: u.isLifetime ? "Lifetime" : u.hasGrantedPro ? "Granted" : u.isPaid ? "Realm+" : u.welcomeState === "active" ? "Trial" : "Free" }))}
        onUser={setDetailUserId}
      />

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
                ? <>An admin can see every user, grant or revoke Realm+, suspend and delete accounts. Give it only to people you fully trust: <span className="font-semibold text-foreground">{confirmRole?.label}</span>.</>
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
