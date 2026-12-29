import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getBillingEnvironment } from "@/lib/billing";
import { whopFetch } from "@/lib/whop.server";
import { creemFetch, isCreemCustomer } from "@/lib/creem.server";

/**
 * Cancels the current user's subscription at period end: access stays until `current_period_end`.
 * (`paddle_subscription_id` / `paddle_customer_id` are the legacy column names; they hold the payment provider's
 * subscription and buyer ids: Creem `sub_…` / `cust_…`, or a Whop membership / user.)
 */
export const cancelSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment?: string }) => data)
  .handler(async ({ context }) => {
    const { data: sub, error } = await context.supabase
      .from("subscriptions")
      .select("paddle_subscription_id,paddle_customer_id,status,current_period_end,cancel_at_period_end")
      .eq("user_id", context.userId)
      .eq("environment", getBillingEnvironment())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!sub?.paddle_subscription_id) throw new Error("No active subscription found.");
    if (sub.status === "canceled") return { ok: true as const, alreadyCanceled: true, effectiveAt: sub.current_period_end ?? null };

    const creem = isCreemCustomer(sub.paddle_customer_id);
    if (creem && sub.cancel_at_period_end) return { ok: true as const, alreadyCanceled: true, effectiveAt: sub.current_period_end ?? null };
    const id = encodeURIComponent(sub.paddle_subscription_id);
    const res = creem
      ? await creemFetch(`/v1/subscriptions/${id}/cancel`, { method: "POST", body: JSON.stringify({ mode: "scheduled", onExecute: "cancel" }) })
      : await whopFetch(`/memberships/${id}/cancel`, { method: "POST", body: JSON.stringify({ cancel_at_period_end: true, reason: "Cancelled by the customer in Realm" }) });
    if (!res.ok) {
      console.error("Cancel failed:", creem ? "Creem" : "Whop", res.status, (await res.text()).slice(0, 300));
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
