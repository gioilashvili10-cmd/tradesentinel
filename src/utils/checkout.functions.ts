import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CARD_TRIAL_FROM } from "@/lib/billing";
import { SITE_URL, resolvePlanId, whopFetch, type PlanKey } from "@/lib/whop.server";
import { creemFetch, creemOn, resolveProductId } from "@/lib/creem.server";

type CheckoutCycle = "monthly" | "yearly";

const addDays = (iso: string | null | undefined, days: number) => {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  return Number.isFinite(time) ? new Date(time + days * 86_400_000).toISOString() : null;
};

/** Pro access that is still running: active, trialing, past due, or cancelled but paid until the period end. */
function hasActiveAccess(sub: { status: string | null; next_billed_at: string | null; current_period_end: string | null; current_period_start: string | null }) {
  const end = sub.next_billed_at ?? sub.current_period_end ?? (sub.status === "trialing" ? addDays(sub.current_period_start, 7) : null);
  const endTime = end ? new Date(end).getTime() : null;
  const withinPeriod = endTime === null || (Number.isFinite(endTime) && endTime > Date.now());
  if ((sub.status === "active" || sub.status === "trialing" || sub.status === "past_due") && withinPeriod) return true;
  return sub.status === "canceled" && Boolean(endTime && endTime > Date.now());
}

/** The Creem payment page for one plan. */
async function creemCheckout(key: PlanKey, userId: string, email: string | undefined, affiliate: string | undefined): Promise<string> {
  let productId: string;
  try {
    productId = await resolveProductId(key);
  } catch (e) {
    console.error("resolveProductId failed:", e);
    throw new Error(`Plans: ${(e as Error).message}`);
  }
  const create = (code: string | undefined) =>
    creemFetch("/v1/checkouts", {
      method: "POST",
      body: JSON.stringify({
        product_id: productId,
        success_url: `${SITE_URL}/thank-you`,
        metadata: { user_id: userId, plan: key },
        ...(email ? { customer: { email } } : {}),
        ...(code ? { affiliate_code: code } : {}),
      }),
    });
  let res = await create(affiliate);
  // Creem refuses a checkout with an unknown affiliate code: an old or mistyped link must not stop the sale.
  if (affiliate && res.status === 400) res = await create(undefined);
  if (!res.ok) {
    const body = (await res.text()).slice(0, 240);
    console.error("Creem checkout failed:", res.status, body);
    throw new Error(`Checkout (HTTP ${res.status}). Please try again, or contact support.`);
  }
  const { checkout_url } = (await res.json()) as { checkout_url?: string };
  if (!checkout_url) throw new Error("Could not start checkout. Please try again.");
  return checkout_url;
}

/**
 * Creates the payment page for the signed-in user and returns where to send them.
 * The user id is attached here on the server (never taken from the browser), and comes back on the payment webhook.
 */
export const createCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { cycle: CheckoutCycle; affiliate?: string | null }) => data)
  .handler(async ({ data, context }) => {
    if (data.cycle !== "monthly" && data.cycle !== "yearly") throw new Error("Invalid checkout plan.");

    const [{ data: profile, error: profileError }, { data: subs, error: subError }] = await Promise.all([
      context.supabase.from("profiles").select("has_used_trial, subscription_tier, pro_access_until, created_at").eq("id", context.userId).maybeSingle(),
      context.supabase
        .from("subscriptions")
        .select("status,next_billed_at,current_period_end,current_period_start")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);
    if (profileError) throw new Error(profileError.message);
    if (subError) throw new Error(subError.message);

    const proUntil = profile?.pro_access_until ? new Date(profile.pro_access_until).getTime() : null;
    const manual = profile?.subscription_tier === "lifetime_pro" || Boolean(proUntil && Number.isFinite(proUntil) && proUntil > Date.now());
    const alreadyActive = Boolean(manual || (subs ?? []).some(hasActiveAccess));
    if (alreadyActive) return { alreadyActive: true as const, url: null, startsWithTrial: false, billingCycle: data.cycle };

    // The 7-day trial (card required) is for new accounts that never had a subscription; the yearly plan has none.
    const createdMs = profile?.created_at ? new Date(profile.created_at).getTime() : 0;
    const trialEligible = data.cycle === "monthly" && !profile?.has_used_trial && (subs ?? []).length === 0 && createdMs >= CARD_TRIAL_FROM;
    const key: PlanKey = data.cycle === "yearly" ? "yearly" : trialEligible ? "monthly_trial" : "monthly";
    const affiliate = typeof data.affiliate === "string" && /^[A-Za-z0-9_.-]{2,40}$/.test(data.affiliate) ? data.affiliate : undefined;
    const startsWithTrial = key === "monthly_trial";
    if (creemOn()) {
      const email = typeof context.claims.email === "string" ? context.claims.email : undefined;
      const url = await creemCheckout(key, context.userId, email, affiliate);
      return { alreadyActive: false as const, url, startsWithTrial, billingCycle: data.cycle };
    }

    let planId: string;
    try {
      planId = await resolvePlanId(key);
    } catch (e) {
      console.error("resolvePlanId failed:", e);
      throw new Error(`Plans: ${(e as Error).message}`);
    }

    let res: Response;
    try {
      res = await whopFetch("/checkout_configurations", {
      method: "POST",
      body: JSON.stringify({
        mode: "payment",
        variant_id: planId,
        redirect_url: `${SITE_URL}/thank-you`,
        metadata: { user_id: context.userId, plan: key },
        ...(affiliate ? { affiliate_code: affiliate } : {}),
      }),
      });
    } catch (e) {
      console.error("Whop checkout configuration request failed:", e);
      throw new Error(`Checkout request: ${(e as Error).message}`);
    }
    if (!res.ok) {
      const body = (await res.text()).slice(0, 240);
      console.error("Whop checkout configuration failed:", res.status, body);
      throw new Error(`Checkout (HTTP ${res.status}): ${body}`);
    }
    const cfg = (await res.json()) as { purchase_url?: string; id?: string };
    const raw = cfg.purchase_url || (cfg.id ? `/checkout/${cfg.id}/` : "");
    if (!raw) throw new Error("Could not start checkout. Please try again.");
    const url = /^https?:\/\//.test(raw) ? raw : `https://whop.com${raw.startsWith("/") ? "" : "/"}${raw}`;
    return { alreadyActive: false as const, url, startsWithTrial, billingCycle: data.cycle };
  });
