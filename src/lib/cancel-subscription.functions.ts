import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getBillingEnvironment } from "@/lib/billing";
import { whopFetch } from "@/lib/whop.server";

/**
 * Cancels the current user's subscription at period end: access stays until `current_period_end`.
 * (`paddle_subscription_id` / `paddle_customer_id` are the legacy column names; they now hold the Whop membership / user ids.)
 */
export const cancelSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment?: string }) => data)
  .handler(async ({ context }) => {
    const { data: sub, error } = await context.supabase
      .from("subscriptions")
      .select("paddle_subscription_id,status,current_period_end")
      .eq("user_id", context.userId)
      .eq("environment", getBillingEnvironment())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!sub?.paddle_subscription_id) throw new Error("No active subscription found.");
    if (sub.status === "canceled") return { ok: true as const, alreadyCanceled: true, effectiveAt: sub.current_period_end ?? null };

    const res = await whopFetch(`/memberships/${encodeURIComponent(sub.paddle_subscription_id)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ cancel_at_period_end: true, reason: "Cancelled by the customer in Velocity" }),
    });
    if (!res.ok) {
      console.error("Whop cancel failed:", res.status, (await res.text()).slice(0, 300));
      throw new Error("Could not cancel right now. Please try again, or contact support.");
    }

    // Show it straight away; the webhook confirms it a moment later.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("subscriptions")
      .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
      .eq("paddle_subscription_id", sub.paddle_subscription_id);

    return { ok: true as const, alreadyCanceled: false, effectiveAt: sub.current_period_end ?? null };
  });
