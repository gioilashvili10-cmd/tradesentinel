import { createFileRoute } from "@tanstack/react-router";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { getBillingEnvironment } from "@/lib/billing";
import { verifyWhopWebhook, whopFetch } from "@/lib/whop.server";

/**
 * Whop payment webhooks. A membership is the subscription: the `subscriptions` table keeps one row per membership
 * (the legacy `paddle_subscription_id` / `paddle_customer_id` columns hold the Whop membership id / buyer id).
 * Who the buyer is comes from `metadata.user_id`, which OUR server put on the checkout (a browser can't forge it).
 *
 * Every database query ends in `.throwOnError()`: a failed read or write must answer 500 so that Whop retries.
 */
let _supabase: SupabaseClient<Database> | null = null;
function db(): SupabaseClient<Database> {
  if (!_supabase) _supabase = createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  return _supabase;
}

const ENV = getBillingEnvironment();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIVE = ["active", "trialing", "past_due"];

type Status = "trialing" | "active" | "past_due" | "canceled";
function ourStatus(s: unknown): Status | null {
  switch (String(s)) {
    case "trialing": return "trialing";
    case "active": return "active";
    case "past_due": return "past_due";
    case "canceled":
    case "expired":
    case "completed":
    case "unresolved": return "canceled";
    default: return null; // scheduled / unknown: nothing to record yet
  }
}

async function syncMembership(m: any) {
  const id = typeof m?.id === "string" ? m.id : null;
  const status = ourStatus(m?.status);
  if (!id || !status) return;

  const { data: existing } = await db().from("subscriptions").select("user_id,status").eq("paddle_subscription_id", id).eq("environment", ENV).maybeSingle().throwOnError();
  const metaUser = m?.metadata?.user_id;
  const userId: string | null = existing?.user_id ?? (typeof metaUser === "string" && UUID_RE.test(metaUser) ? metaUser : null);
  if (!userId) {
    console.error("Whop membership without a known user — nothing recorded", { membership: id });
    return;
  }

  const periodStart: string | null = m.current_period_start ?? null;
  const periodEnd: string | null = m.current_period_end ?? null;
  const yearly = m?.metadata?.plan === "yearly";
  const base = {
    user_id: userId,
    paddle_subscription_id: id,
    paddle_customer_id: String(m.user_id ?? m.member_id ?? "whop"),
    product_id: String(m.product_id ?? m.product?.id ?? "whop"),
    price_id: yearly ? "pro_yearly" : "pro_monthly",
    current_period_start: periodStart,
    current_period_end: periodEnd,
    next_billed_at: periodEnd,
    environment: ENV,
    updated_at: new Date().toISOString(),
  };

  const { data: profile } = await db().from("profiles").select("subscription_tier, has_used_trial").eq("id", userId).maybeSingle().throwOnError();

  // First time we see this membership as a trial: it must really be the user's first. (A deleted profile row would reset
  // `has_used_trial`, so an earlier subscription row counts as proof too.)
  if (!existing && status === "trialing") {
    let used = !!profile?.has_used_trial;
    if (!used) {
      const { data: prior } = await db().from("subscriptions").select("id").eq("user_id", userId).eq("environment", ENV).neq("paddle_subscription_id", id).limit(1).throwOnError();
      used = !!prior && prior.length > 0;
    }
    if (used) {
      console.warn("Blocking duplicate trial", { membership: id, userId });
      try {
        await whopFetch(`/memberships/${encodeURIComponent(id)}/cancel`, { method: "POST", body: JSON.stringify({ reason: "Trial already used" }) });
      } catch (e) {
        console.warn("Duplicate trial upstream cancel failed:", (e as Error).message);
      }
      await db().from("subscriptions").upsert({ ...base, status: "canceled", cancel_at_period_end: true }, { onConflict: "paddle_subscription_id" }).throwOnError();
      return;
    }
  }

  // A trial that was blocked stays blocked, whatever later events say.
  const finalStatus: Status = existing?.status === "canceled" && status === "trialing" ? "canceled" : status;
  await db().from("subscriptions").upsert(
    { ...base, status: finalStatus, cancel_at_period_end: Boolean(m.cancel_at_period_end) },
    { onConflict: "paddle_subscription_id" },
  ).throwOnError();

  if (profile?.subscription_tier === "lifetime_pro") return;
  if (LIVE.includes(finalStatus)) {
    await db()
      .from("profiles")
      .update({ subscription_tier: "pro", ...(finalStatus === "trialing" ? { has_used_trial: true } : {}), updated_at: new Date().toISOString() })
      .eq("id", userId)
      .throwOnError();
    return;
  }
  // Ended: drop to free once the paid period is over and nothing else is live.
  const ended = !periodEnd || new Date(periodEnd).getTime() <= Date.now();
  if (!ended) return;
  const { data: stillLive } = await db().from("subscriptions").select("id").eq("user_id", userId).neq("paddle_subscription_id", id).in("status", LIVE).limit(1).throwOnError();
  if (stillLive && stillLive.length > 0) return;
  if (profile?.subscription_tier === "pro") await db().from("profiles").update({ subscription_tier: "free" }).eq("id", userId).throwOnError();
}

/** A payment event only points at the membership: read the membership itself and record that. */
async function syncFromPayment(p: any) {
  const id = p?.membership?.id ?? p?.membership_id ?? (typeof p?.membership === "string" ? p.membership : null);
  if (!id) return;
  const res = await whopFetch(`/memberships/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`Could not read membership ${id} (HTTP ${res.status})`);
  const m = await res.json();
  // the payment carries the checkout's metadata too; use it if the membership somehow lacks it
  if (!m.metadata?.user_id && p?.metadata?.user_id) m.metadata = { ...(m.metadata ?? {}), user_id: p.metadata.user_id };
  await syncMembership(m);
}

export const Route = createFileRoute("/api/public/whop/webhook")({
  server: {
    handlers: {
      // Opening the address in a browser: just confirms the endpoint is live (Whop itself only POSTs).
      GET: async () => new Response("Realm webhook endpoint is live. It only accepts signed POST requests from Whop.", { status: 200 }),
      POST: async ({ request }) => {
        let evt: { type: string; data: any; id: string };
        try {
          evt = await verifyWhopWebhook(request);
        } catch (e) {
          console.error("Whop webhook rejected:", (e as Error).message);
          return new Response("Invalid webhook", { status: 400 });
        }
        try {
          switch (evt.type) {
            case "membership.activated":
            case "membership.updated":
            case "membership.deactivated":
            case "membership.cancel_at_period_end_changed":
            case "membership.trial_ending_soon":
              await syncMembership(evt.data);
              break;
            case "payment.succeeded":
            case "payment.failed":
              await syncFromPayment(evt.data);
              break;
            default:
              console.log("Unhandled Whop event:", evt.type);
          }
          return Response.json({ received: true });
        } catch (e) {
          console.error("Whop webhook error:", evt.type, e);
          return new Response("Webhook error", { status: 500 }); // Whop retries
        }
      },
    },
  },
});
