import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getPaddleEnvironment } from "@/lib/paddle";

export type SubscriptionState = {
  tier: "free" | "pro" | "lifetime_pro";
  status?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
  paddleSubscriptionId?: string | null;
  priceId?: string | null;
  isPro: boolean;
  isLifetime: boolean;
  isAdmin: boolean;
  /** True if user should bypass all paywalls (admin OR lifetime OR active pro). */
  hasAccess: boolean;
  isTrialing: boolean;
  isPastDue: boolean;
  /** User previously had a paid subscription but access has now lapsed. */
  isExpired: boolean;
  /** Whole days until currentPeriodEnd (null if unknown / no upcoming renewal). */
  daysRemaining: number | null;
  loading: boolean;
  refresh: () => void;
};

export function useSubscription(): SubscriptionState {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<Omit<SubscriptionState, "refresh">>({
    tier: "free",
    isPro: false,
    isLifetime: false,
    isAdmin: false,
    hasAccess: false,
    isTrialing: false,
    isPastDue: false,
    isExpired: false,
    daysRemaining: null,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const { data: userRes } = await supabase.auth.getUser();
      const user = userRes.user;
      if (!user) {
        if (!cancelled)
          setState({
            tier: "free",
            isPro: false,
            isLifetime: false,
            isAdmin: false,
            hasAccess: false,
            isTrialing: false,
            isPastDue: false,
            isExpired: false,
            daysRemaining: null,
            loading: false,
          });
        return;
      }

      const [{ data: profile }, { data: adminFlag }] = await Promise.all([
        supabase
          .from("profiles")
          .select("subscription_tier, pro_access_until")
          .eq("id", user.id)
          .maybeSingle(),
        supabase.rpc("has_role", { _user_id: user.id, _role: "admin" }),
      ]);

      const isAdmin = Boolean(adminFlag);
      const tier = ((profile?.subscription_tier as string) || "free") as SubscriptionState["tier"];
      const proUntilStr = (profile as { pro_access_until?: string | null } | null)?.pro_access_until ?? null;
      const proUntil = proUntilStr ? new Date(proUntilStr).getTime() : null;
      const hasTempPro = tier === "pro" && proUntil !== null && proUntil > Date.now();
      const tempExpired = tier === "pro" && proUntil !== null && proUntil <= Date.now();

      if (tier === "lifetime_pro" || isAdmin || hasTempPro) {
        const daysLeft = hasTempPro && proUntil
          ? Math.max(0, Math.ceil((proUntil - Date.now()) / (1000 * 60 * 60 * 24)))
          : null;
        if (!cancelled)
          setState({
            tier,
            currentPeriodEnd: hasTempPro ? proUntilStr : null,
            isPro: true,
            isLifetime: tier === "lifetime_pro",
            isAdmin,
            hasAccess: true,
            isTrialing: false,
            isPastDue: false,
            isExpired: false,
            daysRemaining: daysLeft,
            loading: false,
          });
        return;
      }

      // Temp pro expired — treat as free unless a paid Paddle sub is active
      const effectiveTier: SubscriptionState["tier"] = tempExpired ? "free" : tier;


      const { data: sub } = await supabase
        .from("subscriptions")
        .select("status,current_period_end,cancel_at_period_end,paddle_subscription_id,price_id")
        .eq("user_id", user.id)
        .eq("environment", getPaddleEnvironment())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const now = Date.now();
      const end = sub?.current_period_end ? new Date(sub.current_period_end).getTime() : null;
      const status = (sub?.status as string) ?? null;

      const activeStatus = status === "active" || status === "trialing" || status === "past_due";
      const withinPeriod = !end || end > now;
      const activeAccess = sub && activeStatus && withinPeriod;
      const gracefulCancel = sub && status === "canceled" && end && end > now;
      const isPro = effectiveTier === "pro" || Boolean(activeAccess || gracefulCancel);

      const wasSubscriber = Boolean(sub) || tempExpired;
      const isExpired = wasSubscriber && !isPro;

      const daysRemaining =
        end && end > now ? Math.max(0, Math.ceil((end - now) / (1000 * 60 * 60 * 24))) : null;

      if (!cancelled) {
        setState({
          tier: effectiveTier,

          status,
          currentPeriodEnd: sub?.current_period_end ?? null,
          cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end),
          paddleSubscriptionId: sub?.paddle_subscription_id ?? null,
          priceId: (sub?.price_id as string) ?? null,
          isPro,
          isLifetime: false,
          isAdmin: false,
          hasAccess: isPro,
          isTrialing: status === "trialing" && Boolean(activeAccess),
          isPastDue: status === "past_due",
          isExpired,
          daysRemaining,
          loading: false,
        });
      }
    }

    load();

    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        load();
      }
    });

    return () => {
      cancelled = true;
      authSub.subscription.unsubscribe();
    };
  }, [tick]);

  return { ...state, refresh: () => setTick((t) => t + 1) };
}
