import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertEnvAllowed, gatewayFetch, type PaddleEnv } from "@/lib/paddle.server";

type CheckoutCycle = "monthly" | "yearly";

export const preparePaddleCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { cycle: CheckoutCycle; environment: PaddleEnv }) => data)
  .handler(async ({ data, context }) => {
    const addDays = (iso: string | null | undefined, days: number) => {
      if (!iso) return null;
      const time = new Date(iso).getTime();
      if (!Number.isFinite(time)) return null;
      return new Date(time + days * 24 * 60 * 60 * 1000).toISOString();
    };

    const effectiveEnd = (sub: {
      status: string | null;
      next_billed_at: string | null;
      current_period_end: string | null;
      current_period_start: string | null;
    }) =>
      sub.next_billed_at ??
      sub.current_period_end ??
      (sub.status === "trialing" ? addDays(sub.current_period_start, 7) : null);

    const hasActiveAccess = (sub: {
      status: string | null;
      next_billed_at: string | null;
      current_period_end: string | null;
      current_period_start: string | null;
    }) => {
      const end = effectiveEnd(sub);
      const endTime = end ? new Date(end).getTime() : null;
      const withinPeriod = endTime === null || (Number.isFinite(endTime) && endTime > Date.now());
      if ((sub.status === "active" || sub.status === "trialing" || sub.status === "past_due") && withinPeriod) {
        return true;
      }
      return sub.status === "canceled" && Boolean(endTime && endTime > Date.now());
    };

    const resolveInternalPriceId = async (environment: PaddleEnv, priceKey: string) => {
      const response = await gatewayFetch(
        environment,
        `/prices?external_id=${encodeURIComponent(priceKey)}`,
      );
      if (!response.ok) throw new Error("Could not prepare checkout. Please try again.");
      const result = await response.json();
      const priceId = result.data?.[0]?.id;
      if (!priceId) throw new Error("Checkout price is not available yet. Please try again later.");
      return priceId as string;
    };

    if (data.cycle !== "monthly" && data.cycle !== "yearly") {
      throw new Error("Invalid checkout plan.");
    }
    if (data.environment !== "sandbox" && data.environment !== "live") {
      throw new Error("Invalid checkout environment.");
    }
    assertEnvAllowed(data.environment);

    const [{ data: profile, error: profileError }, { data: subscription, error: subError }] =
      await Promise.all([
        context.supabase
          .from("profiles")
          .select("has_used_trial, subscription_tier, pro_access_until")
          .eq("id", context.userId)
          .maybeSingle(),
        context.supabase
          .from("subscriptions")
          .select("status,next_billed_at,current_period_end,current_period_start")
          .eq("user_id", context.userId)
          .eq("environment", data.environment)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

    if (profileError) throw new Error(profileError.message);
    if (subError) throw new Error(subError.message);

    const proUntil = profile?.pro_access_until ? new Date(profile.pro_access_until).getTime() : null;
    const hasManualAccess =
      profile?.subscription_tier === "lifetime_pro" ||
      Boolean(proUntil && Number.isFinite(proUntil) && proUntil > Date.now());
    const alreadyActive = Boolean(hasManualAccess || (subscription && hasActiveAccess(subscription)));
    // Every account gets a card-less 7-day welcome trial at sign-up, so paid plans never start with a second trial.
    const hasUsedTrial = true;

    if (alreadyActive) {
      return {
        alreadyActive: true as const,
        hasUsedTrial,
        startsWithTrial: false,
        billingCycle: data.cycle,
        priceKey: null,
        paddlePriceId: null,
      };
    }

    // Billing starts immediately (the free week already happened, without a card).
    // Yearly uses the `pro_yearly_no_trial` price; if that price does not exist in Paddle yet, fall back to monthly.
    let billingCycle: CheckoutCycle = data.cycle;
    let priceKey = `${billingCycle === "yearly" ? "pro_yearly" : "pro_monthly"}_no_trial`;
    let paddlePriceId: string;
    try {
      paddlePriceId = await resolveInternalPriceId(data.environment, priceKey);
    } catch (e) {
      if (billingCycle !== "yearly") throw e;
      billingCycle = "monthly";
      priceKey = "pro_monthly_no_trial";
      paddlePriceId = await resolveInternalPriceId(data.environment, priceKey);
    }

    return {
      alreadyActive: false as const,
      hasUsedTrial,
      startsWithTrial: false,
      billingCycle,
      priceKey,
      paddlePriceId,
    };
  });