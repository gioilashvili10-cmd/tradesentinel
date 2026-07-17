import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getPaddleEnvironment } from "@/lib/paddle";

export type SubscriptionState = {
  tier: "free" | "pro" | "lifetime_pro";
  status?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
  isPro: boolean;
  isLifetime: boolean;
  loading: boolean;
};

export function useSubscription(): SubscriptionState {
  const [state, setState] = useState<SubscriptionState>({
    tier: "free",
    isPro: false,
    isLifetime: false,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const { data: userRes } = await supabase.auth.getUser();
      const user = userRes.user;
      if (!user) {
        if (!cancelled) setState({ tier: "free", isPro: false, isLifetime: false, loading: false });
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("subscription_tier")
        .eq("id", user.id)
        .maybeSingle();

      const tier = ((profile?.subscription_tier as string) || "free") as SubscriptionState["tier"];

      if (tier === "lifetime_pro") {
        if (!cancelled) setState({ tier, isPro: true, isLifetime: true, loading: false });
        return;
      }

      const { data: sub } = await supabase
        .from("subscriptions")
        .select("status,current_period_end,cancel_at_period_end")
        .eq("user_id", user.id)
        .eq("environment", getPaddleEnvironment())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const now = Date.now();
      const end = sub?.current_period_end ? new Date(sub.current_period_end).getTime() : null;
      const activeStatus = sub && ["active", "trialing", "past_due"].includes(sub.status as string) && (!end || end > now);
      const gracefulCancel = sub && sub.status === "canceled" && end && end > now;
      const isPro = tier === "pro" || Boolean(activeStatus || gracefulCancel);

      if (!cancelled) {
        setState({
          tier,
          status: sub?.status ?? null,
          currentPeriodEnd: sub?.current_period_end ?? null,
          cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end),
          isPro,
          isLifetime: false,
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
  }, []);

  return state;
}
