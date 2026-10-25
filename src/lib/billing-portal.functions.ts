import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertEnvAllowed, getPaddleClient, type PaddleEnv } from "@/lib/paddle.server";

/**
 * Creates a Paddle customer portal session for the current user and returns
 * the portal URL. Frontend opens the URL in a new tab.
 */
export const openBillingPortal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment: PaddleEnv }) => data)
  .handler(async ({ data, context }) => {
    assertEnvAllowed(data.environment);
    const { data: sub, error } = await context.supabase
      .from("subscriptions")
      .select("paddle_customer_id,paddle_subscription_id,environment")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!sub?.paddle_customer_id) {
      throw new Error("No subscription found. Start a Pro plan first.");
    }

    const paddle = getPaddleClient(data.environment);
    const session = await paddle.customerPortalSessions.create(
      sub.paddle_customer_id,
      sub.paddle_subscription_id ? [sub.paddle_subscription_id] : [],
    );

    return { url: session.urls.general.overview };
  });
