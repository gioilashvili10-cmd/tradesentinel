import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertEnvAllowed, getPaddleClient, type PaddleEnv } from "@/lib/paddle.server";

/**
 * Cancels the current user's active Paddle subscription at period end.
 * Access is retained until `current_period_end`.
 */
export const cancelSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment: PaddleEnv }) => data)
  .handler(async ({ data, context }) => {
    assertEnvAllowed(data.environment);
    const { data: sub, error } = await context.supabase
      .from("subscriptions")
      .select("paddle_subscription_id,status")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!sub?.paddle_subscription_id) {
      throw new Error("No active subscription found.");
    }
    if (sub.status === "canceled") {
      return { ok: true as const, alreadyCanceled: true };
    }

    const paddle = getPaddleClient(data.environment);
    const updated = await paddle.subscriptions.cancel(sub.paddle_subscription_id, {
      effectiveFrom: "next_billing_period",
    });

    // Optimistically reflect cancel_at_period_end so UI updates before webhook lands.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("subscriptions")
      .update({
        cancel_at_period_end: true,
        updated_at: new Date().toISOString(),
      })
      .eq("paddle_subscription_id", sub.paddle_subscription_id);

    return {
      ok: true as const,
      alreadyCanceled: false,
      effectiveAt: updated?.scheduledChange?.effectiveAt ?? null,
    };

  });
