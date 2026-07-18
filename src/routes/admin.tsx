import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Loader2, Search, Trash2, ShieldAlert, ShieldOff, Users, UserCheck, CalendarPlus, Activity, Ban, RotateCcw, Crown, Sparkles } from "lucide-react";
import { adminListUsers, adminSetRole, adminDeleteUser, adminStats, adminSetBan } from "@/lib/admin.functions";
import { UserDetailSheet } from "@/components/admin/UserDetailSheet";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { getSession } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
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

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin · Trade Sentinel" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminPage,
});

function fmtDate(s?: string | null) {
  if (!s) return "—";
  return new Date(s).toLocaleString(undefined, { year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function initials(name?: string | null, email?: string) {
  const src = (name || email || "?").trim();
  return src.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

function StatTile({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: number | string }) {
  return (
    <Card className="flex items-center gap-3 border-zinc-800/60 bg-[#121214] p-4">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="metric-num text-xl font-semibold tabular-nums">{value}</div>
      </div>
    </Card>
  );
}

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
  const statsFn = useServerFn(adminStats);
  const setRoleFn = useServerFn(adminSetRole);
  const deleteFn = useServerFn(adminDeleteUser);
  const setBanFn = useServerFn(adminSetBan);
  const qc = useQueryClient();

  const usersQ = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => listFn(),
    enabled: ready && isAdmin,
  });
  const statsQ = useQuery({
    queryKey: ["admin-stats"],
    queryFn: () => statsFn(),
    enabled: ready && isAdmin,
  });

  const [search, setSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; label: string } | null>(null);
  const [confirmBan, setConfirmBan] = useState<{ id: string; label: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailUserId, setDetailUserId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const list = usersQ.data?.users ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (u) => u.email.toLowerCase().includes(q) || (u.fullName ?? "").toLowerCase().includes(q),
    );
  }, [usersQ.data, search]);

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
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
      await qc.invalidateQueries({ queryKey: ["admin-stats"] });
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
      toast.success(
        currentlyBanned ? `Reinstated ${label}.` : `Suspended ${label}.`,
      );
      setConfirmBan(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed.");
    } finally {
      setBusyId(null);
    }
  }

  if (!ready || !isAdmin) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Verifying access…
      </div>
    );
  }

  const stats = statsQ.data;
  const users = usersQ.data?.users ?? [];
  const lifetimeCount = users.filter((u) => u.isLifetime).length;
  const paidCount = users.filter((u) => u.isPaid && !u.isLifetime).length;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary"
            style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb), 0.25)" }}
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Admin Panel</h1>
            <p className="text-xs text-muted-foreground">User management · platform metrics</p>
          </div>
        </div>
        <Badge variant="outline" className="border-primary/40 bg-primary/10 text-primary">
          Signed in as {me?.email}
        </Badge>
      </header>

      <ManageUserAccess />


      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile icon={Users} label="Total users" value={stats?.total ?? "—"} />
        <StatTile icon={UserCheck} label="Verified" value={stats?.verified ?? "—"} />
        <StatTile icon={Crown} label="Lifetime Pro" value={lifetimeCount} />
        <StatTile icon={Sparkles} label="Paid subs" value={paidCount} />
        <StatTile icon={CalendarPlus} label="New (7d)" value={stats?.signupsLast7d ?? "—"} />
        <StatTile icon={Activity} label="Active (7d)" value={stats?.activeLast7d ?? "—"} />
      </div>

      <Card className="border-zinc-800/60 bg-[#121214]">
        <div className="flex flex-wrap items-center gap-3 border-b border-zinc-800/60 p-4">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by email or name…"
              className="border-zinc-800/60 bg-background/40 pl-9"
            />
          </div>
          <div className="ml-auto text-xs text-muted-foreground">
            {filtered.length} of {usersQ.data?.users.length ?? 0}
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
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800/60 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3">Last sign-in</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => {
                  const userIsAdmin = u.roles.includes("admin");
                  const isMe = u.id === me?.userId;
                  return (
                    <tr key={u.id} className="border-b border-zinc-800/40 hover:bg-zinc-900/40">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setDetailUserId(u.id)}
                          className="flex w-full items-center gap-3 text-left transition-transform hover:translate-x-0.5"
                        >
                          <Avatar
                            className={`h-8 w-8 ring-1 ${u.isLifetime ? "ring-amber-400/60" : u.isPaid ? "ring-primary/50" : "ring-zinc-800"}`}
                          >
                            {u.avatarUrl && <AvatarImage src={u.avatarUrl} alt="" />}
                            <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
                              {initials(u.fullName, u.email)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 truncate font-semibold tracking-tight text-foreground">
                              <span className="truncate">{u.fullName || u.username || "—"}</span>
                              {u.isLifetime && <Crown className="h-3 w-3 shrink-0 text-amber-400" />}
                              {isMe && (
                                <span className="ml-1 rounded-full border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-primary">
                                  you
                                </span>
                              )}
                            </div>
                            <div className="truncate text-xs text-muted-foreground">{u.email}</div>
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        {u.isLifetime ? (
                          <Badge className="border-amber-400/40 bg-amber-400/15 text-amber-300">
                            <Crown className="mr-1 h-3 w-3" /> Lifetime
                          </Badge>
                        ) : u.isPaid ? (
                          <Badge className="border-primary/40 bg-primary/15 text-primary">
                            <Sparkles className="mr-1 h-3 w-3" /> Pro
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="border-zinc-700/60 text-zinc-400">
                            Free
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {userIsAdmin ? (
                          <Badge className="border-primary/40 bg-primary/15 text-primary">Admin</Badge>
                        ) : (
                          <Badge variant="outline" className="border-zinc-700/60 text-zinc-300">
                            User
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {u.isBanned ? (
                          <Badge className="border-red-500/40 bg-red-500/15 text-red-400">Suspended</Badge>
                        ) : u.emailConfirmed ? (
                          <span className="text-xs text-primary">Verified</span>
                        ) : (
                          <span className="text-xs text-amber-400">Unverified</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">{fmtDate(u.createdAt)}</td>
                      <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">{fmtDate(u.lastSignInAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === u.id || (isMe && userIsAdmin)}
                            onClick={() => toggleAdmin(u.id, userIsAdmin)}
                            className="h-8 border-zinc-700/60"
                            title={isMe && userIsAdmin ? "You cannot revoke your own admin role" : undefined}
                          >
                            {busyId === u.id ? (
                              <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                            ) : userIsAdmin ? (
                              <ShieldOff className="mr-1.5 h-3 w-3" />
                            ) : (
                              <ShieldAlert className="mr-1.5 h-3 w-3" />
                            )}
                            {userIsAdmin ? "Revoke admin" : "Make admin"}
                          </Button>
                          {u.isBanned ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === u.id}
                              onClick={() => void toggleBan(u.id, true, u.email)}
                              className="h-8 border-amber-500/40 bg-amber-500/5 text-amber-400 hover:bg-amber-500/10 hover:text-amber-300"
                              title="Reinstate user"
                            >
                              <RotateCcw className="mr-1.5 h-3 w-3" />
                              Reinstate
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === u.id || isMe}
                              onClick={() => setConfirmBan({ id: u.id, label: u.email })}
                              className="h-8 border-red-500/30 text-red-400 hover:bg-red-500/10 hover:text-red-300"
                              title={isMe ? "You cannot ban yourself" : "Suspend user"}
                            >
                              <Ban className="mr-1.5 h-3 w-3" />
                              Ban
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            disabled={busyId === u.id || isMe}
                            onClick={() => setConfirmDelete({ id: u.id, label: u.email })}
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            title={isMe ? "You cannot delete your own account" : "Delete user"}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>

                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted-foreground">
                      No users match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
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
