import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const emailSchema = z.string().trim().toLowerCase().email().max(255);
const durationSchema = z.enum(["1m", "6m", "1y", "lifetime"]);

function computeExpiry(duration: z.infer<typeof durationSchema>): string | null {
  if (duration === "lifetime") return null;
  const d = new Date();
  if (duration === "1m") d.setMonth(d.getMonth() + 1);
  else if (duration === "6m") d.setMonth(d.getMonth() + 6);
  else if (duration === "1y") d.setFullYear(d.getFullYear() + 1);
  return d.toISOString();
}

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden: admin role required");
}

export const grantProAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ email: emailSchema, duration: durationSchema.default("lifetime") }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const expiresAt = computeExpiry(data.duration);
    const tier = data.duration === "lifetime" ? "lifetime_pro" : "pro";

    // ilike treats % and _ as wildcards: escape them so "a_b@x.com" can never match "axb@x.com" (the wrong person)
    const exact = data.email.replace(/[\\%_]/g, (c) => `\\${c}`);
    const { data: matches, error: findErr } = await supabaseAdmin.from("profiles").select("id, subscription_tier").ilike("email", exact).limit(2);
    if (findErr) throw new Error(findErr.message);
    if ((matches?.length ?? 0) > 1) throw new Error("More than one account matches this email — grant from the user's own panel instead.");
    const profile = matches?.[0];

    if (profile?.id) {
      // a shorter grant must never replace a lifetime one
      if (profile.subscription_tier === "lifetime_pro" && data.duration !== "lifetime") {
        throw new Error("This user already has Lifetime Pro. Revoke it first if you really want a temporary grant.");
      }
      const { error } = await supabaseAdmin
        .from("profiles")
        .update({
          subscription_tier: tier,
          pro_access_until: expiresAt,
          updated_at: new Date().toISOString(),
        })
        .eq("id", profile.id);
      if (error) throw new Error(error.message);
      return { status: "granted" as const, email: data.email, duration: data.duration, expiresAt };
    }

    // Whitelist for signup (lifetime only — temporary grants require an existing account)
    if (data.duration !== "lifetime") {
      throw new Error("Temporary access can only be granted to existing users.");
    }
    const { error } = await supabaseAdmin
      .from("whitelist_allowed_pro")
      .upsert(
        { email: data.email, granted_by: context.userId, updated_at: new Date().toISOString() },
        { onConflict: "email" },
      );
    if (error) throw new Error(error.message);
    return { status: "whitelisted" as const, email: data.email, duration: data.duration, expiresAt };
  });

// Backwards-compat alias
export const grantLifetimePro = grantProAccess;

export const revokeUserAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1) Reset profile tier + clear temporary expiry
    const { error: profErr } = await supabaseAdmin
      .from("profiles")
      .update({
        subscription_tier: "free",
        pro_access_until: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.userId);
    if (profErr) throw new Error(profErr.message);

    // 2) Cancel any active subscription rows (locally + upstream best-effort)
    const { data: subs } = await supabaseAdmin
      .from("subscriptions")
      .select("id, paddle_subscription_id, paddle_customer_id, environment, status")
      .eq("user_id", data.userId);

    let paddleCanceled = 0;
    let canceledNow = 0;
    for (const sub of subs ?? []) {
      if (sub.status === "canceled") continue;
      canceledNow++;
      // Local: mark canceled with immediate expiry so hook drops access now
      await supabaseAdmin
        .from("subscriptions")
        .update({
          status: "canceled",
          cancel_at_period_end: false,
          current_period_end: new Date().toISOString(),
          next_billed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", sub.id);

      // Upstream: cancel with the payment provider right away (best-effort; skip on error, e.g. for an old Paddle row)
      try {
        const { whopFetch } = await import("@/lib/whop.server");
        const { creemFetch, isCreemCustomer } = await import("@/lib/creem.server");
        const id = encodeURIComponent(sub.paddle_subscription_id);
        const res = isCreemCustomer(sub.paddle_customer_id)
          ? await creemFetch(`/v1/subscriptions/${id}/cancel`, { method: "POST", body: JSON.stringify({ mode: "immediate" }) })
          : await whopFetch(`/memberships/${id}/cancel`, { method: "POST", body: JSON.stringify({}) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        paddleCanceled++;
      } catch (e) {
        console.warn("[revokeUserAccess] upstream cancel failed:", (e as Error).message);
      }
    }

    return { ok: true, subscriptionsCanceled: canceledNow, paddleCanceled };
  });
