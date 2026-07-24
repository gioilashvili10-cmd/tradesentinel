import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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

export const adminListUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await assertAdmin(context.userId);

    // Fetch up to 1000 auth users
    const { data: authData, error: authErr } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (authErr) throw new Error(authErr.message);

    const userIds = authData.users.map((u) => u.id);

    const [{ data: profiles }, { data: roles }, { data: subs }] = await Promise.all([
      admin
        .from("profiles")
        .select("id, full_name, avatar_url, username, subscription_tier, is_banned, banned_at, banned_reason")
        .in("id", userIds),
      admin.from("user_roles").select("user_id, role").in("user_id", userIds),
      admin
        .from("subscriptions")
        .select("user_id, status, cancel_at_period_end, current_period_end, next_billed_at, environment")
        .in("user_id", userIds),
    ]);

    const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
    const rolesByUser = new Map<string, string[]>();
    for (const r of roles ?? []) {
      const arr = rolesByUser.get(r.user_id) ?? [];
      arr.push(r.role);
      rolesByUser.set(r.user_id, arr);
    }
    type SubRow = NonNullable<typeof subs>[number];
    const subByUser = new Map<string, SubRow>();
    for (const s of subs ?? []) {
      const prev = subByUser.get(s.user_id);
      if (!prev || (s.status === "active" && prev.status !== "active")) {
        subByUser.set(s.user_id, s);
      }
    }

    return {
      users: authData.users.map((u) => {
        const p = profileMap.get(u.id);
        const s = subByUser.get(u.id);
        const tier = p?.subscription_tier ?? "free";
        const isLifetime = tier === "lifetime_pro";
        const isPaid = isLifetime || s?.status === "active" || s?.status === "trialing" || s?.status === "past_due";
        return {
          id: u.id,
          email: u.email ?? "",
          fullName: p?.full_name ?? (u.user_metadata?.full_name as string | undefined) ?? null,
          username: p?.username ?? null,
          avatarUrl: p?.avatar_url ?? null,
          createdAt: u.created_at,
          lastSignInAt: u.last_sign_in_at ?? null,
          emailConfirmed: Boolean(u.email_confirmed_at),
          isBanned: Boolean(p?.is_banned),
          bannedAt: p?.banned_at ?? null,
          bannedReason: p?.banned_reason ?? null,
          roles: rolesByUser.get(u.id) ?? [],
          tier,
          isLifetime,
          isPaid,
          subStatus: s?.status ?? null,
          subCancelAtPeriodEnd: s?.cancel_at_period_end ?? null,
          subCurrentPeriodEnd: s?.next_billed_at ?? s?.current_period_end ?? null,
          subEnvironment: s?.environment ?? null,
        };
      }),
    };
  });

export const adminGetUserDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const admin = await assertAdmin(context.userId);
    const { data: authUser, error: authErr } = await admin.auth.admin.getUserById(data.userId);
    if (authErr) throw new Error(authErr.message);

    const [
      { data: profile },
      { data: roles },
      { data: subs },
      { data: accounts },
      { count: tradeCount },
      { data: recentTrades },
      { data: firstTrade },
      { data: lastTrade },
    ] = await Promise.all([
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
    const { error } = await admin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(error.message);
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
