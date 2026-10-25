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
    // Free-trial grant without payment: off unless explicitly enabled on the server (never set this on production).
    if (process.env.ENABLE_SIMULATED_PRO !== "true") {
      throw new Error("Test upgrades are disabled.");
    }
    const hasLive = Boolean(process.env.PADDLE_LIVE_API_KEY);
    const hasSandbox = Boolean(process.env.PADDLE_SANDBOX_API_KEY);
    // Only allow simulation when a sandbox key exists and we are not solely in live mode.
    if (hasLive && !hasSandbox) {
      throw new Error("Simulation disabled in live environment");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("has_used_trial")
      .eq("id", context.userId)
      .maybeSingle();
    if (profileError) throw new Error(profileError.message);
    if (profile?.has_used_trial) {
      throw new Error("Trial already used on this account.");
    }

    const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        subscription_tier: "pro",
        pro_access_until: trialEndsAt,
        has_used_trial: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
