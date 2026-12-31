import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getBillingEnvironment } from "@/lib/billing";
import { SUPPORT_EMAIL } from "@/lib/legal";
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
    if (!sub?.paddle_subscription_id) throw new Error("No subscription found. Start a Realm+ plan first.");

    if (!isCreemCustomer(sub.paddle_customer_id)) throw new Error(`This subscription cannot be managed here. Please write to ${SUPPORT_EMAIL}.`);

    const res = await creemFetch("/v1/customers/billing", { method: "POST", body: JSON.stringify({ customer_id: sub.paddle_customer_id }) });
    if (!res.ok) throw new Error("Could not open billing right now. Please try again.");
    const { customer_portal_link } = (await res.json()) as { customer_portal_link?: string };
    if (!customer_portal_link) throw new Error("The billing page is not available for this subscription.");
    return { url: customer_portal_link };
  });
