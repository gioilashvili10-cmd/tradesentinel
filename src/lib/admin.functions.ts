import { welcomeTrialEndMs } from "@/lib/welcome-trial";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Buckets where each user has their own folder. `market-data` is shared and never touched. */
const USER_BUCKETS = ["trade-images", "avatars", "bio-media", "social-images"];

async function assertAdmin(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden: admin role required");
  return supabaseAdmin;
}

/** Page through a PostgREST query so big tables don't hit the 1000-row cap (and never build giant `in(...)` URLs). */
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  cap = 50_000,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < cap; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export const adminListUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await assertAdmin(context.userId);

    // Every auth user (paged), plus whole-table reads for the side data.
    const authUsers: import("@supabase/supabase-js").User[] = [];
    for (let page = 1; page <= 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error(error.message);
      authUsers.push(...data.users);
      if (data.users.length < 1000) break;
    }

    const [profiles, roles, subs] = await Promise.all([
      fetchAll((a, b) =>
        admin
          .from("profiles")
          .select("id, full_name, username, subscription_tier, is_banned, banned_at, banned_reason, has_used_trial, pro_access_until")
          .range(a, b),
      ),
      fetchAll((a, b) => admin.from("user_roles").select("user_id, role").range(a, b)),
      fetchAll((a, b) =>
        admin
          .from("subscriptions")
          .select("user_id, status, cancel_at_period_end, current_period_end, next_billed_at, environment")
          .range(a, b),
      ),
    ]);

    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    const rolesByUser = new Map<string, string[]>();
    for (const r of roles) {
      const arr = rolesByUser.get(r.user_id) ?? [];
      arr.push(r.role);
      rolesByUser.set(r.user_id, arr);
    }
    type SubRow = (typeof subs)[number];
    const subByUser = new Map<string, SubRow>();
    for (const s of subs) {
      const prev = subByUser.get(s.user_id);
      if (!prev || (s.status === "active" && prev.status !== "active")) {
        subByUser.set(s.user_id, s);
      }
    }

    return {
      // NOTE: avatars are intentionally omitted — they are storage paths, and rendering
      // hundreds of <img> tags for them used to freeze the page.
      users: authUsers.map((u) => {
        const p = profileMap.get(u.id);
        const s = subByUser.get(u.id);
        const tier = p?.subscription_tier ?? "free";
        const isLifetime = tier === "lifetime_pro";
        const proUntil = p?.pro_access_until ?? null;
        const hasGrantedPro = tier === "pro" && !!proUntil && new Date(proUntil).getTime() > Date.now();
        const isPaid =
          isLifetime || hasGrantedPro || s?.status === "active" || s?.status === "trialing" || s?.status === "past_due";
        return {
          id: u.id,
          email: u.email ?? "",
          fullName: p?.full_name ?? (u.user_metadata?.full_name as string | undefined) ?? null,
          username: p?.username ?? null,
          createdAt: u.created_at,
          lastSignInAt: u.last_sign_in_at ?? null,
          emailConfirmed: Boolean(u.email_confirmed_at),
          provider: (u.app_metadata?.provider as string | undefined) ?? "email",
          isBanned: Boolean(p?.is_banned),
          bannedAt: p?.banned_at ?? null,
          bannedReason: p?.banned_reason ?? null,
          roles: rolesByUser.get(u.id) ?? [],
          tier,
          isLifetime,
          isPaid,
          hasGrantedPro,
          proAccessUntil: proUntil,
          hasUsedTrial: Boolean(p?.has_used_trial),
          ...(() => {
            // card-less 7-day welcome trial (same rule as the app): accounts that never paid, were never granted Realm+ and are not admins
            const isAdminUser = (rolesByUser.get(u.id) ?? []).includes("admin");
            const eligible = !isPaid && !isLifetime && !isAdminUser && !s && !proUntil;
            const end = eligible ? welcomeTrialEndMs(u.created_at) : null;
            return {
              welcomeTrialEnd: end !== null ? new Date(end).toISOString() : null,
              welcomeState: end === null ? null : end > Date.now() ? ("active" as const) : ("ended" as const),
            };
          })(),
          subStatus: s?.status ?? null,
          subCancelAtPeriodEnd: s?.cancel_at_period_end ?? null,
          subCurrentPeriodEnd: s?.next_billed_at ?? s?.current_period_end ?? null,
          subEnvironment: s?.environment ?? null,
        };
      }),
    };
  });

/** Usage numbers (counts only — no trade contents) for the users currently on screen. */
export const adminUsersActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userIds: z.array(z.string().uuid()).max(100) }))
  .handler(async ({ data, context }) => {
    const admin = await assertAdmin(context.userId);
    const ids = data.userIds;
    const out: Record<string, { trades: number; accounts: number; lastTradeAt: string | null }> = {};
    for (const id of ids) out[id] = { trades: 0, accounts: 0, lastTradeAt: null };
    if (ids.length === 0) return out;

    const { data: accs } = await admin.from("accounts").select("user_id").in("user_id", ids);
    for (const a of accs ?? []) if (out[a.user_id]) out[a.user_id].accounts += 1;

    const queue = [...ids];
    const worker = async () => {
      for (let id = queue.pop(); id; id = queue.pop()) {
        const [{ count }, { data: last }] = await Promise.all([
          admin.from("trades").select("id", { count: "exact", head: true }).eq("user_id", id),
          admin.from("trades").select("updated_at").eq("user_id", id).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
        ]);
        out[id].trades = count ?? 0;
        out[id].lastTradeAt = last?.updated_at ?? null;
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    return out;
  });

export const adminGetUserDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const admin = await assertAdmin(context.userId);
    const { data: authUser, error: authErr } = await admin.auth.admin.getUserById(data.userId);
    if (authErr) throw new Error(authErr.message);

    const [rProfile, rRoles, rSubs, rAccounts, rCount, rRecent, rFirst, rLast] = await Promise.all([
      admin.from("profiles").select("*").eq("id", data.userId).maybeSingle(),
      admin.from("user_roles").select("role").eq("user_id", data.userId),
      admin.from("subscriptions").select("*").eq("user_id", data.userId).order("updated_at", { ascending: false }),
      admin.from("accounts").select("id, name, balance, type, status, created_at").eq("user_id", data.userId),
      admin.from("trades").select("id", { count: "exact", head: true }).eq("user_id", data.userId),
      admin
        .from("trades")
        .select("id, ticker, direction, status, datetime, risked, returned, rr")
        .eq("user_id", data.userId)
        .order("datetime", { ascending: false })
        .limit(10),
      admin.from("trades").select("datetime").eq("user_id", data.userId).order("datetime", { ascending: true }).limit(1).maybeSingle(),
      admin.from("trades").select("datetime, updated_at").eq("user_id", data.userId).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    // a failed read must not look like "0 trades" — show the real error instead
    const failed = [rProfile, rRoles, rSubs, rAccounts, rCount, rRecent, rFirst, rLast].find((r) => r.error);
    if (failed?.error) throw new Error(`Couldn't read this user's data: ${failed.error.message}`);
    const profile = rProfile.data;
    const roles = rRoles.data;
    const subs = rSubs.data;
    const accounts = rAccounts.data;
    const tradeCount = rCount.count;
    const recentTrades = rRecent.data;
    const firstTrade = rFirst.data;
    const lastTrade = rLast.data;

    const u = authUser.user;
    return {
      id: u.id,
      email: u.email ?? "",
      createdAt: u.created_at,
      lastSignInAt: u.last_sign_in_at ?? null,
      emailConfirmed: Boolean(u.email_confirmed_at),
      provider: (u.app_metadata?.provider as string | undefined) ?? "email",
      profile,
      roles: (roles ?? []).map((r) => r.role),
      subscriptions: subs ?? [],
      accounts: accounts ?? [],
      tradeCount: tradeCount ?? 0,
      recentTrades: recentTrades ?? [],
      firstTradeAt: firstTrade?.datetime ?? null,
      lastActivityAt: lastTrade?.updated_at ?? lastTrade?.datetime ?? null,
      /** Sign-in time only moves on a fresh login (a long-lived session never updates it), so also count the newest edit the user made. */
      lastActiveAt: [u.last_sign_in_at, lastTrade?.updated_at, profile?.updated_at].filter(Boolean).sort().pop() ?? null,
    };
  });

export const adminSetRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      userId: z.string().uuid(),
      role: z.enum(["admin", "user"]),
      grant: z.boolean(),
    }),
  )
  .handler(async ({ data, context }) => {
    const admin = await assertAdmin(context.userId);
    if (data.userId === context.userId && data.role === "admin" && !data.grant) {
      throw new Error("You cannot remove your own admin role.");
    }
    if (data.grant) {
      const { error } = await admin
        .from("user_roles")
        .upsert({ user_id: data.userId, role: data.role }, { onConflict: "user_id,role" });
      if (error) throw new Error(error.message);
    } else {
      const { error } = await admin
        .from("user_roles")
        .delete()
        .eq("user_id", data.userId)
        .eq("role", data.role);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const adminSetBan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      userId: z.string().uuid(),
      banned: z.boolean(),
      reason: z.string().max(500).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const admin = await assertAdmin(context.userId);
    if (data.userId === context.userId) {
      throw new Error("You cannot ban your own account.");
    }
    // Flip the profile flag — the client polls / listens for changes and
    // immediately renders the suspension overlay.
    const { error: profErr } = await admin
      .from("profiles")
      .update({
        is_banned: data.banned,
        banned_at: data.banned ? new Date().toISOString() : null,
        banned_reason: data.banned ? (data.reason ?? "Policy violation") : null,
      })
      .eq("id", data.userId);
    if (profErr) throw new Error(profErr.message);

    // Also ban/unban at the auth layer so any new token issuance is blocked
    // and existing sessions are invalidated on refresh.
    try {
      await admin.auth.admin.updateUserById(data.userId, {
        ban_duration: data.banned ? "876000h" : "none",
      });
      if (data.banned) {
        // Best-effort: revoke all refresh tokens so their tab loses access
        // on the next refresh cycle (in addition to the client-side kick).
        await admin.auth.admin.signOut(data.userId, "global").catch(() => {});
      }
    } catch (e) {
      // Don't fail the request if the auth-side update misbehaves; the
      // profile flag already blocks the UI.
      console.warn("[adminSetBan] auth update warning:", e);
    }
    return { ok: true };
  });

export const adminDeleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const admin = await assertAdmin(context.userId);
    if (data.userId === context.userId) {
      throw new Error("You cannot delete your own account from here.");
    }
    // an admin's account may own shared market data files, which must not be swept away with it
    const { data: adminRole, error: roleErr } = await admin.from("user_roles").select("role").eq("user_id", data.userId).eq("role", "admin").maybeSingle();
    if (roleErr) throw new Error(roleErr.message);
    if (adminRole) throw new Error("This account is an admin. Remove the admin role first, then delete it.");

    // Files go first: Supabase does not delete a user who still owns Storage files. If anything cannot be removed the
    // account stays, and running the deletion again finishes the job.
    const [{ purgeAccountFiles }, stores] = await Promise.all([import("./photo-server-core"), import("./photo-stores.server")]);
    try {
      await purgeAccountFiles(
        data.userId,
        USER_BUCKETS.map((name) => ({ name, store: stores.folderStore(admin, name) })),
        stores.r2Photos(),
      );
    } catch (e) {
      throw new Error(`The account was not deleted, its files could not all be removed: ${(e as Error).message}`);
    }
    const { error } = await admin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(`The files were removed but the account was not (run the deletion again): ${error.message}`);
    return { ok: true };
  });

export const adminStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await assertAdmin(context.userId);
    const { data: authData, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) throw new Error(error.message);
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const total = authData.users.length;
    const verified = authData.users.filter((u) => u.email_confirmed_at).length;
    const last7 = authData.users.filter(
      (u) => u.created_at && now - new Date(u.created_at).getTime() < 7 * day,
    ).length;
    const active7 = authData.users.filter(
      (u) => u.last_sign_in_at && now - new Date(u.last_sign_in_at).getTime() < 7 * day,
    ).length;
    return { total, verified, signupsLast7d: last7, activeLast7d: active7 };
  });

export type AdminFeedback = { userId: string; key: string; kind: "bug" | "idea"; at: string; text: string; page: string; screen: string; who: string; email: string };

/** Bug reports and suggestions from the account menu, newest first (see lib/feedback.ts). */
export const adminListFeedback = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminFeedback[]> => {
    const admin = await assertAdmin(context.userId);
    const { data, error } = await admin.from("user_kv").select("user_id,key,value,updated_at").like("key", "feedback:%").order("updated_at", { ascending: false }).limit(100);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const ids = [...new Set(rows.map((r) => r.user_id))];
    const people = new Map(
      await Promise.all(
        ids.map(async (id) => {
          const { data: found } = await admin.auth.admin.getUserById(id);
          const meta = (found?.user?.user_metadata ?? {}) as { full_name?: string };
          return [id, { who: meta.full_name ?? "", email: found?.user?.email ?? "" }] as const;
        }),
      ),
    );
    return rows.map((r) => {
      let body: { text?: unknown; page?: unknown; screen?: unknown } = {};
      try { body = JSON.parse(r.value) as typeof body; } catch { body = { text: r.value }; }
      return {
        userId: r.user_id,
        key: r.key,
        kind: r.key.startsWith("feedback:bug:") ? "bug" : "idea",
        at: r.updated_at,
        text: String(body.text ?? "").slice(0, 2000),
        page: String(body.page ?? "").slice(0, 200),
        screen: String(body.screen ?? "").slice(0, 20),
        who: people.get(r.user_id)?.who ?? "",
        email: people.get(r.user_id)?.email ?? "",
      };
    });
  });

export const adminDeleteFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.string().uuid(), key: z.string().startsWith("feedback:").max(80) }))
  .handler(async ({ data, context }) => {
    const admin = await assertAdmin(context.userId);
    const { error } = await admin.from("user_kv").delete().eq("user_id", data.userId).eq("key", data.key);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
