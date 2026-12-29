import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getBillingEnvironment } from "@/lib/billing";
import { whopFetch } from "@/lib/whop.server";
import { creemFetch, isCreemCustomer } from "@/lib/creem.server";

/** Returns the page where the customer manages their subscription (payment method, receipts, cancel). */
export const openBillingPortal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment?: string }) => data)
  .handler(async ({ context }) => {
    const { data: sub, error } = await context.supabase
      .from("subscriptions")
      .select("paddle_subscription_id,paddle_customer_id")
      .eq("user_id", context.userId)
      .eq("environment", getBillingEnvironment())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!sub?.paddle_subscription_id) throw new Error("No subscription found. Start a Pro plan first.");

    if (isCreemCustomer(sub.paddle_customer_id)) {
      const res = await creemFetch("/v1/customers/billing", { method: "POST", body: JSON.stringify({ customer_id: sub.paddle_customer_id }) });
      if (!res.ok) throw new Error("Could not open billing right now. Please try again.");
      const { customer_portal_link } = (await res.json()) as { customer_portal_link?: string };
      if (!customer_portal_link) throw new Error("The billing page is not available for this subscription.");
      return { url: customer_portal_link };
    }

    const res = await whopFetch(`/memberships/${encodeURIComponent(sub.paddle_subscription_id)}`);
    if (!res.ok) throw new Error("Could not open billing right now. Please try again.");
    const m = (await res.json()) as { manage_url?: string | null };
    if (!m.manage_url) throw new Error("The billing page is not available for this subscription.");
    return { url: m.manage_url };
  });
