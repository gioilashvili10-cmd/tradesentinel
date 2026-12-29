import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getBillingEnvironment } from "@/lib/billing";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { creemFetch, isCreemCustomer } from "@/lib/creem.server";

/**
 * Cancels the current user's subscription at period end: access stays until `current_period_end`.
 * (`paddle_subscription_id` / `paddle_customer_id` are the legacy column names; they hold the payment provider's
 * subscription and buyer ids: Creem `sub_…` / `cust_…`.)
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

    if (!isCreemCustomer(sub.paddle_customer_id)) throw new Error(`This subscription cannot be cancelled here. Please write to ${SUPPORT_EMAIL}.`);
    if (sub.cancel_at_period_end) return { ok: true as const, alreadyCanceled: true, effectiveAt: sub.current_period_end ?? null };
    const res = await creemFetch(`/v1/subscriptions/${encodeURIComponent(sub.paddle_subscription_id)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ mode: "scheduled", onExecute: "cancel" }),
    });
    if (!res.ok) {
      console.error("Creem cancel failed:", res.status, (await res.text()).slice(0, 300));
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
