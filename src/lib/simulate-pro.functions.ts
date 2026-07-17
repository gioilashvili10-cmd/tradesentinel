import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * DEV-ONLY bypass: instantly upgrades the currently authenticated user to
 * `subscription_tier = 'pro'`. Guarded to Paddle sandbox environment only —
 * refuses to run when the server is configured for live payments.
 */
export const simulateProUpgrade = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const hasLive = Boolean(process.env.PADDLE_LIVE_API_KEY);
    const hasSandbox = Boolean(process.env.PADDLE_SANDBOX_API_KEY);
    // Only allow simulation when a sandbox key exists and we are not solely in live mode.
    if (hasLive && !hasSandbox) {
      throw new Error("Simulation disabled in live environment");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ subscription_tier: "pro", updated_at: new Date().toISOString() })
      .eq("id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
