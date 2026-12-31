import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { localUser } from "@/lib/current-user";
import { CARD_TRIAL_FROM, getBillingEnvironment, CARD_TRIAL_DAYS } from "@/lib/billing";
import { getSession } from "@/lib/auth";
import { WELCOME_TRIAL_DAYS, welcomeTrialEndMs } from "@/lib/welcome-trial";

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

export { WELCOME_TRIAL_DAYS };

export type SubscriptionState = {
  tier: "free" | "pro" | "lifetime_pro";
  status?: string | null;
  currentPeriodEnd?: string | null;
  nextBilledAt?: string | null;
  cancelAtPeriodEnd?: boolean;
  /** Creem subscription id (the column keeps its legacy name). */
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
  /** Can use Realm+ features right now: paid / granted Realm+ / lifetime / admin, or inside the card-less welcome trial. */
  hasProFeatures: boolean;
  /** Inside the card-less welcome trial (not paying). */
  isWelcomeTrial: boolean;
  /** The welcome trial is over and the account is not Realm+: show the "continue or stay free" choice. */
  welcomeTrialEnded: boolean;
  welcomeTrialEnd: string | null;
  welcomeDaysLeft: number | null;
  /** A new account that has never subscribed: its monthly plan starts with a free trial (card required). */
  cardTrialEligible: boolean;
  loading: boolean;
  refresh: () => void;
};

type Base = Omit<SubscriptionState, "refresh" | "hasProFeatures" | "isWelcomeTrial" | "welcomeTrialEnded" | "welcomeTrialEnd" | "welcomeDaysLeft" | "cardTrialEligible"> & {
  /** profiles.created_at, and whether the account ever had a paid subscription. */
  createdAt: string | null;
  hadSub: boolean;
  /** Whose plan this is: a cached state is only ever reused for the same account. */
  uid: string | null;
  /** Read from the device and not yet confirmed by the server this visit. */
  stale?: boolean;
};

/** Last known state, so a page that mounts a new hook instance does not flash a loading screen over a Realm+ feature. */
let lastBase: Base | null = null;

/** Also kept on the device, so a fresh visit starts from the last known plan instead of a spinner (the server still decides
 *  what the account can read and write; this only picks what to draw while its answer is on the way). */
const planKey = (uid: string) => `ts:plan:${uid}`;
function rememberedBase(): Base | null {
  const uid = getSession()?.userId ?? null;
  if (!uid) return null;
  if (lastBase?.uid === uid) return lastBase;
  try {
    const b = JSON.parse(localStorage.getItem(planKey(uid)) || "null") as Base | null;
    if (b && b.uid === uid) return (lastBase = { ...b, loading: false, stale: true });
  } catch { /* storage blocked */ }
  return null;
}

export function useSubscription(): SubscriptionState {
  const [tick, setTick] = useState(0);
  const [state, setStateRaw] = useState<Base>(() => rememberedBase() ?? {
    uid: null,
    createdAt: null,
    hadSub: false,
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

  const setState = (b: Base) => {
    lastBase = b;
    setStateRaw(b);
    try { if (b.uid) localStorage.setItem(planKey(b.uid), JSON.stringify(b)); } catch { /* storage blocked */ }
  };

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const user = await localUser();
      if (!user) {
        // offline or a hiccup while still signed in: keep what we know rather than showing a paying user the lock
        if (lastBase?.uid && lastBase.uid === getSession()?.userId) return;
        // signed out: forget the previous account so the next sign-in never starts from its plan
        lastBase = null;
        if (!cancelled)
          setStateRaw({
            uid: null,
            createdAt: null,
            hadSub: false,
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
      const [{ data: profile, error: profileErr }, { data: adminRow, error: adminErr }] = await Promise.all([
        supabase
          .from("profiles")
          .select("subscription_tier, pro_access_until, has_used_trial, created_at")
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
      const hasUsedTrial = Boolean((profile as { has_used_trial?: boolean | null } | null)?.has_used_trial);
      const createdAt = (profile as { created_at?: string | null } | null)?.created_at ?? user.created_at ?? null;
      const proUntil = proUntilStr ? new Date(proUntilStr).getTime() : null;
      const hasTempPro = tier === "pro" && proUntil !== null && proUntil > Date.now();
      const tempExpired = tier === "pro" && proUntil !== null && proUntil <= Date.now();

      if (tier === "lifetime_pro" || isAdmin || hasTempPro) {
        const daysLeft = hasTempPro && proUntil
          ? Math.max(0, Math.ceil((proUntil - Date.now()) / (1000 * 60 * 60 * 24)))
          : null;
        if (!cancelled)
          setState({
            uid: user.id,
            createdAt,
            hadSub: true,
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

      // Treat profile-level Realm+ as active only when it has a future expiry or is lifetime.
      // Paid access comes from the subscriptions table below.
      const effectiveTier: SubscriptionState["tier"] = tempExpired || tier === "pro" ? "free" : tier;


      const { data: sub, error: subErr } = await supabase
        .from("subscriptions")
        .select("status,current_period_start,current_period_end,next_billed_at,cancel_at_period_end,paddle_subscription_id,price_id")
        .eq("user_id", user.id)
        .eq("environment", getBillingEnvironment())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      // A failed read (offline, expired token) must never turn a paying user or an admin into a free one: keep the last known state.
      if ((profileErr || subErr || adminErr) && lastBase?.createdAt && lastBase.uid === user.id) {
        if (!cancelled) setStateRaw(lastBase);
        return;
      }

      const now = Date.now();
      const status = (sub?.status as string) ?? null;
      const fallbackTrialEnd =
        status === "trialing" && sub?.current_period_start
          ? addDays(sub.current_period_start, CARD_TRIAL_DAYS)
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
          uid: user.id,
          createdAt,
          hadSub: wasSubscriber,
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

  // Card-less welcome trial: derived from the account's creation date, so it works on every device with nothing to store.
  const { createdAt, hadSub, uid: _uid, stale, ...base } = state;
  const endMs = welcomeTrialEndMs(createdAt);
  const eligible = !base.loading && !base.isPro && !base.isAdmin && !base.isLifetime && !hadSub && endMs !== null;
  const isWelcomeTrial = Boolean(eligible && endMs! > Date.now());
  const welcomeTrialEnded = Boolean(eligible && endMs! <= Date.now() && !stale); // never prompt from an old copy
  return {
    ...base,
    hasProFeatures: base.isPro || base.isAdmin || base.isLifetime || isWelcomeTrial,
    isWelcomeTrial,
    welcomeTrialEnded,
    welcomeTrialEnd: endMs !== null ? new Date(endMs).toISOString() : null,
    cardTrialEligible: Boolean(
      !base.loading && !base.isPro && !base.isAdmin && !base.isLifetime && !hadSub && !base.hasUsedTrial &&
      createdAt && new Date(createdAt).getTime() >= CARD_TRIAL_FROM,
    ),
    welcomeDaysLeft: isWelcomeTrial && endMs !== null ? Math.max(1, Math.ceil((endMs - Date.now()) / 86_400_000)) : null,
    refresh: () => setTick((t) => t + 1),
  };
}

/** Ask every mounted useSubscription() to re-read billing state from the DB. */
export function refreshSubscriptionState() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("ts:subscription-refresh"));
}
