import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getPaddleEnvironment } from "@/lib/paddle";

function addDays(iso: string | null | undefined, days: number) {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return null;
  return new Date(time + days * 24 * 60 * 60 * 1000).toISOString();
}

function addBillingCycle(iso: string | null | undefined, priceId: string | null | undefined) {
  if (!iso) return null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  if (priceId?.includes("yearly")) date.setFullYear(date.getFullYear() + 1);
  else date.setMonth(date.getMonth() + 1);
  return date.toISOString();
}

export type SubscriptionState = {
  tier: "free" | "pro" | "lifetime_pro";
  status?: string | null;
  currentPeriodEnd?: string | null;
  nextBilledAt?: string | null;
  cancelAtPeriodEnd?: boolean;
  paddleSubscriptionId?: string | null;
  priceId?: string | null;
  hasUsedTrial: boolean;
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
    hasUsedTrial: false,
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
            hasUsedTrial: false,
            loading: false,
          });
        return;
      }

      // Read the role row directly instead of rpc("has_role"): the RPC has no
      // EXECUTE grant for `anon`, so a stale/expired token turns a benign
      // "not an admin" into a hard "permission denied for function has_role".
      const [{ data: profile }, { data: adminRow }] = await Promise.all([
        supabase
          .from("profiles")
          .select("subscription_tier, pro_access_until, has_used_trial")
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .eq("role", "admin")
          .maybeSingle(),
      ]);

      const isAdmin = Boolean(adminRow);
      const tier = ((profile?.subscription_tier as string) || "free") as SubscriptionState["tier"];
      const proUntilStr = (profile as { pro_access_until?: string | null } | null)?.pro_access_until ?? null;
      const hasUsedTrial = Boolean(profile?.has_used_trial);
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
            nextBilledAt: hasTempPro ? proUntilStr : null,
            isPro: true,
            isLifetime: tier === "lifetime_pro",
            isAdmin,
            hasAccess: true,
            isTrialing: false,
            isPastDue: false,
            isExpired: false,
            daysRemaining: daysLeft,
            hasUsedTrial,
            loading: false,
          });
        return;
      }

      // Treat profile-level Pro as active only when it has a future expiry or is lifetime.
      // Paid access comes from the subscriptions table below.
      const effectiveTier: SubscriptionState["tier"] = tempExpired || tier === "pro" ? "free" : tier;


      const { data: sub } = await supabase
        .from("subscriptions")
        .select("status,current_period_start,current_period_end,next_billed_at,cancel_at_period_end,paddle_subscription_id,price_id")
        .eq("user_id", user.id)
        .eq("environment", getPaddleEnvironment())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const now = Date.now();
      const status = (sub?.status as string) ?? null;
      const fallbackTrialEnd =
        status === "trialing" && sub?.current_period_start
          ? addDays(sub.current_period_start, 7)
          : null;
      const fallbackPaidEnd =
        (status === "active" || status === "past_due") && sub?.current_period_start
          ? addBillingCycle(sub.current_period_start, sub.price_id as string | null)
          : null;
      const billingEnd = sub?.next_billed_at ?? sub?.current_period_end ?? fallbackTrialEnd ?? fallbackPaidEnd;
      const end = billingEnd ? new Date(billingEnd).getTime() : null;

      const activeStatus = status === "active" || status === "trialing" || status === "past_due";
      const withinPeriod = !end || end > now;
      const activeAccess = sub && activeStatus && withinPeriod;
      const gracefulCancel = sub && status === "canceled" && end && end > now;
      const isPro = Boolean(activeAccess || gracefulCancel);

      const wasSubscriber = Boolean(sub) || tempExpired;
      const isExpired = wasSubscriber && !isPro;

      const daysRemaining =
        end && end > now ? Math.max(0, Math.ceil((end - now) / (1000 * 60 * 60 * 24))) : null;

      if (!cancelled) {
        setState({
          tier: effectiveTier,

          status,
          currentPeriodEnd: billingEnd ?? null,
          nextBilledAt: sub?.next_billed_at ?? null,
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
          hasUsedTrial,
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

    // Any part of the app (e.g. a completed checkout) can ask every
    // subscription consumer to re-read the latest billing state.
    const onExternalRefresh = () => load();
    window.addEventListener("ts:subscription-refresh", onExternalRefresh);
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      authSub.subscription.unsubscribe();
      window.removeEventListener("ts:subscription-refresh", onExternalRefresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [tick]);

  return { ...state, refresh: () => setTick((t) => t + 1) };
}

/** Ask every mounted useSubscription() to re-read billing state from the DB. */
export function refreshSubscriptionState() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("ts:subscription-refresh"));
}
