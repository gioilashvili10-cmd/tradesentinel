import { createFileRoute } from "@tanstack/react-router";
import { CARD_TRIAL_DAYS } from "@/lib/billing";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { getBillingEnvironment } from "@/lib/billing";
import { creemFetch, verifyCreemWebhook } from "@/lib/creem.server";

/**
 * Creem payment webhooks. A Creem subscription is one row of the `subscriptions` table (the legacy
 * `paddle_subscription_id` / `paddle_customer_id` columns hold the Creem `sub_…` / `cust_…` ids).
 * An event only says WHICH subscription changed: its current state is always read back from Creem, so late or
 * out-of-order deliveries cannot put old data on top of new.
 * Who the buyer is comes from `metadata.user_id`, which OUR server put on the checkout (a browser can't forge it).
 *
 * Every database query ends in `.throwOnError()`: a failed read or write must answer 500 so that Creem retries.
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

/** `scheduled_cancel` keeps running until the period ends: it stays a trial if it was one. */
function ourStatus(s: unknown, previous: string | undefined): Status | null {
  switch (String(s)) {
    case "trialing": return "trialing";
    case "active": return "active";
    case "scheduled_cancel": return previous === "trialing" ? "trialing" : "active";
    case "past_due": return "past_due";
    case "canceled":
    case "unpaid":
    case "paused":
    case "expired": return "canceled";
    default: return null;
  }
}

const idOf = (v: any): string | null => (typeof v === "string" ? v : typeof v?.id === "string" ? v.id : null);

async function syncSubscription(sub: any, eventMeta: Record<string, unknown>) {
  const id = idOf(sub);
  if (!id) return;

  const { data: existing } = await db()
    .from("subscriptions")
    .select("user_id,status,current_period_end")
    .eq("paddle_subscription_id", id)
    .eq("environment", ENV)
    .maybeSingle()
    .throwOnError();
  const status = ourStatus(sub.status, existing?.status);
  if (!status) return;

  const meta = { ...eventMeta, ...(sub.metadata ?? {}) } as Record<string, unknown>;
  const metaUser = meta.user_id;
  const userId: string | null = existing?.user_id ?? (typeof metaUser === "string" && UUID_RE.test(metaUser) ? metaUser : null);
  if (!userId) {
    console.error("Creem subscription without a known user — nothing recorded", { subscription: id });
    return;
  }

  const periodStart: string | null = sub.current_period_start_date ?? null;
  let periodEnd: string | null = sub.current_period_end_date ?? null;
  if (status === "trialing" && !periodEnd && periodStart) periodEnd = new Date(new Date(periodStart).getTime() + CARD_TRIAL_DAYS * 86_400_000).toISOString();
  // Over now (cancelled at once, unpaid, paused): access must not run on to the end of a period that will not be paid.
  if (status === "canceled" && (!periodEnd || new Date(periodEnd).getTime() > Date.now())) periodEnd = new Date().toISOString();
  const yearly = meta.plan === "yearly" || sub.product?.billing_period === "every-year";
  const base = {
    user_id: userId,
    paddle_subscription_id: id,
    paddle_customer_id: idOf(sub.customer) ?? "cust_unknown",
    product_id: idOf(sub.product) ?? "creem",
    price_id: yearly ? "pro_yearly" : "pro_monthly",
    current_period_start: periodStart,
    current_period_end: periodEnd,
    next_billed_at: periodEnd,
    environment: ENV,
    updated_at: new Date().toISOString(),
  };

  const { data: profile } = await db().from("profiles").select("subscription_tier, has_used_trial").eq("id", userId).maybeSingle().throwOnError();

  // First time we see this subscription as a trial: it must really be the user's first. (A deleted profile row would
  // reset `has_used_trial`, so an earlier subscription row counts as proof too.)
  if (!existing && status === "trialing") {
    const { data: prior } = await db().from("subscriptions").select("id").eq("user_id", userId).eq("environment", ENV).neq("paddle_subscription_id", id).limit(1).throwOnError();
    let used = !!prior && prior.length > 0;
    if (!used && profile?.has_used_trial) {
      // Creem sends several events at once: another delivery of THIS subscription may just have set the flag.
      const { data: self } = await db().from("subscriptions").select("id").eq("paddle_subscription_id", id).eq("environment", ENV).limit(1).throwOnError();
      used = !self || self.length === 0;
    }
    if (used) {
      console.warn("Blocking duplicate trial", { subscription: id, userId });
      try {
        const res = await creemFetch(`/v1/subscriptions/${encodeURIComponent(id)}/cancel`, { method: "POST", body: JSON.stringify({ mode: "immediate" }) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } catch (e) {
        console.warn("Duplicate trial upstream cancel failed:", (e as Error).message);
      }
      await db().from("subscriptions").upsert({ ...base, status: "canceled", cancel_at_period_end: true }, { onConflict: "paddle_subscription_id" }).throwOnError();
      return;
    }
  }

  // A trial that was blocked stays blocked, whatever later events say.
  const finalStatus: Status = existing?.status === "canceled" && status === "trialing" ? "canceled" : status;
  await db()
    .from("subscriptions")
    .upsert({ ...base, status: finalStatus, cancel_at_period_end: sub.status === "scheduled_cancel" }, { onConflict: "paddle_subscription_id" })
    .throwOnError();

  if (profile?.subscription_tier === "lifetime_pro") return;
  if (LIVE.includes(finalStatus)) {
    await db()
      .from("profiles")
      .update({ subscription_tier: "pro", ...(finalStatus === "trialing" ? { has_used_trial: true } : {}), updated_at: new Date().toISOString() })
      .eq("id", userId)
      .throwOnError();
    return;
  }
  // Ended: drop to free if nothing else is live.
  const { data: stillLive } = await db().from("subscriptions").select("id").eq("user_id", userId).neq("paddle_subscription_id", id).in("status", LIVE).limit(1).throwOnError();
  if (stillLive && stillLive.length > 0) return;
  if (profile?.subscription_tier === "pro") await db().from("profiles").update({ subscription_tier: "free" }).eq("id", userId).throwOnError();
}

/** Reads the subscription the event is about from Creem and records that. */
async function syncFromEvent(type: string, object: any) {
  const id = idOf(type === "checkout.completed" ? object?.subscription : object);
  if (!id) return;
  const res = await creemFetch(`/v1/subscriptions?subscription_id=${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`Could not read subscription ${id} (HTTP ${res.status})`);
  const sub = await res.json();
  // the checkout carries the metadata too; it is used if the subscription somehow lacks it
  await syncSubscription(sub, { ...(object?.subscription?.metadata ?? {}), ...(object?.metadata ?? {}) });
}

export const Route = createFileRoute("/api/public/creem/webhook")({
  server: {
    handlers: {
      // Opening the address in a browser: just confirms the endpoint is live (Creem itself only POSTs).
      GET: async () => new Response("Realm webhook endpoint is live. It only accepts signed POST requests from Creem.", { status: 200 }),
      POST: async ({ request }) => {
        let evt: { type: string; object: any };
        try {
          evt = await verifyCreemWebhook(request);
        } catch (e) {
          console.error("Creem webhook rejected:", (e as Error).message);
          return new Response("Invalid webhook", { status: 400 });
        }
        try {
          if (evt.type === "checkout.completed" || evt.type.startsWith("subscription.")) await syncFromEvent(evt.type, evt.object);
          else console.log("Unhandled Creem event:", evt.type);
          return Response.json({ received: true });
        } catch (e) {
          console.error("Creem webhook error:", evt.type, e);
          return new Response("Webhook error", { status: 500 }); // Creem retries
        }
      },
    },
  },
});
