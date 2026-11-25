import { createFileRoute } from "@tanstack/react-router";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { assertEnvAllowed, verifyWebhook, EventName, getPaddleClient, type PaddleEnv } from "@/lib/paddle.server";

let _supabase: SupabaseClient<Database> | null = null;
function getSupabase(): SupabaseClient<Database> {
  if (!_supabase) {
    _supabase = createClient<Database>(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );
  }
  return _supabase;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function addDays(iso: string | null | undefined, days: number) {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return null;
  return new Date(time + days * 24 * 60 * 60 * 1000).toISOString();
}

function getNextBilledAt(data: any) {
  return data.nextBilledAt ?? data.currentBillingPeriod?.endsAt ?? addDays(data.startedAt, 7);
}

function getPeriodStart(data: any) {
  return data.currentBillingPeriod?.startsAt ?? data.startedAt ?? null;
}

function getPeriodEnd(data: any) {
  return data.currentBillingPeriod?.endsAt ?? data.nextBilledAt ?? null;
}

async function handleSubscriptionCreated(data: any, env: PaddleEnv) {
  const { id, customerId, items, status, currentBillingPeriod, customData } = data;
  const userId = customData?.userId;
  if (typeof userId !== "string" || !UUID_RE.test(userId)) {
    console.error("Missing or invalid userId in customData");
    return;
  }
  const item = items[0];
  const priceId = item.price?.importMeta?.externalId;
  const productId = item.product?.importMeta?.externalId ?? item.price?.productId;
  if (!priceId || !productId) {
    console.warn("Skipping subscription: missing importMeta.externalId");
    return;
  }

  const { data: profile } = await getSupabase()
    .from("profiles")
    .select("subscription_tier, has_used_trial")
    .eq("id", userId)
    .maybeSingle();

  const nextBilledAt = getNextBilledAt(data);
  const periodStart = currentBillingPeriod?.startsAt ?? getPeriodStart(data);
  const periodEnd = currentBillingPeriod?.endsAt ?? getPeriodEnd(data) ?? nextBilledAt;

  // `profiles.has_used_trial` alone is not enough: a user can delete and re-create their own profile row, which
  // resets it. Any earlier subscription row for this user also proves the trial was already used.
  let trialUsedBefore = !!profile?.has_used_trial;
  if (status === "trialing" && !trialUsedBefore) {
    const { data: prior } = await getSupabase()
      .from("subscriptions")
      .select("id")
      .eq("user_id", userId)
      .eq("environment", env) // test (sandbox) subscriptions must not burn a real trial
      .neq("paddle_subscription_id", id)
      .limit(1);
    trialUsedBefore = !!prior && prior.length > 0;
  }

  if (status === "trialing" && trialUsedBefore) {
    console.warn("Blocking duplicate trial subscription", { subscriptionId: id, userId, env });
    try {
      const paddle = getPaddleClient(env);
      await paddle.subscriptions.cancel(id, { effectiveFrom: "immediately" });
    } catch (e) {
      console.warn("Duplicate trial upstream cancel failed:", (e as Error).message);
    }
    await getSupabase().from("subscriptions").upsert(
      {
        user_id: userId,
        paddle_subscription_id: id,
        paddle_customer_id: customerId,
        product_id: productId,
        price_id: priceId,
        status: "canceled",
        current_period_start: periodStart,
        current_period_end: periodEnd,
        next_billed_at: nextBilledAt,
        environment: env,
        cancel_at_period_end: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "paddle_subscription_id" },
    );
    return;
  }

  await getSupabase().from("subscriptions").upsert(
    {
      user_id: userId,
      paddle_subscription_id: id,
      paddle_customer_id: customerId,
      product_id: productId,
      price_id: priceId,
      status,
      current_period_start: periodStart,
      current_period_end: periodEnd,
      next_billed_at: nextBilledAt,
      environment: env,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "paddle_subscription_id" },
  );

  if (profile?.subscription_tier !== "lifetime_pro") {
    await getSupabase()
      .from("profiles")
      .update({
        subscription_tier: "pro",
        has_used_trial: status === "trialing" ? true : profile?.has_used_trial ?? false,
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId);
  }
}

async function handleSubscriptionUpdated(data: any, env: PaddleEnv) {
  const { id, status, currentBillingPeriod, scheduledChange } = data;
  const { data: existing } = await getSupabase()
    .from("subscriptions")
    .select("user_id,status")
    .eq("paddle_subscription_id", id)
    .eq("environment", env)
    .maybeSingle();

  const blockedDuplicateTrial = status === "trialing" && existing?.status === "canceled";
  const nextBilledAt = getNextBilledAt(data);
  const periodStart = currentBillingPeriod?.startsAt ?? getPeriodStart(data);
  const periodEnd = currentBillingPeriod?.endsAt ?? getPeriodEnd(data) ?? nextBilledAt;

  await getSupabase()
    .from("subscriptions")
    .update({
      status: blockedDuplicateTrial ? "canceled" : status,
      current_period_start: periodStart,
      current_period_end: periodEnd,
      next_billed_at: nextBilledAt,
      cancel_at_period_end: scheduledChange?.action === "cancel",
      updated_at: new Date().toISOString(),
    })
    .eq("paddle_subscription_id", id)
    .eq("environment", env);

  if (existing?.user_id && !blockedDuplicateTrial && (status === "active" || status === "trialing" || status === "past_due")) {
    await getSupabase()
      .from("profiles")
      .update({
        subscription_tier: "pro",
        ...(status === "trialing" ? { has_used_trial: true } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.user_id)
      .neq("subscription_tier", "lifetime_pro");
  }
}

async function handleSubscriptionCanceled(data: any, env: PaddleEnv) {
  const { id } = data;
  const periodEnd = getPeriodEnd(data) ?? getNextBilledAt(data);
  await getSupabase()
    .from("subscriptions")
    .update({
      status: "canceled",
      current_period_start: getPeriodStart(data),
      current_period_end: periodEnd,
      next_billed_at: periodEnd,
      updated_at: new Date().toISOString(),
    })
    .eq("paddle_subscription_id", id)
    .eq("environment", env);

  // `customData.userId` is supplied by the browser at checkout, so it can never be trusted to pick who
  // gets downgraded. Use the user we stored for this subscription, and only downgrade when they have
  // no other live subscription.
  const { data: row } = await getSupabase()
    .from("subscriptions")
    .select("user_id")
    .eq("paddle_subscription_id", id)
    .eq("environment", env)
    .maybeSingle();
  const userId = row?.user_id;
  if (userId) {
    const { data: stillLive } = await getSupabase()
      .from("subscriptions")
      .select("id")
      .eq("user_id", userId)
      .neq("paddle_subscription_id", id)
      .in("status", ["active", "trialing", "past_due"])
      .limit(1);
    if (stillLive && stillLive.length > 0) return;
    const { data: profile } = await getSupabase()
      .from("profiles")
      .select("subscription_tier")
      .eq("id", userId)
      .maybeSingle();
    if (profile?.subscription_tier === "pro") {
      await getSupabase().from("profiles").update({ subscription_tier: "free" }).eq("id", userId);
    }
  }
}

async function handleWebhook(req: Request, env: PaddleEnv) {
  const event = await verifyWebhook(req, env);
  switch (event.eventType) {
    case EventName.SubscriptionCreated:
      await handleSubscriptionCreated(event.data, env);
      break;
    case EventName.SubscriptionUpdated:
      await handleSubscriptionUpdated(event.data, env);
      break;
    case EventName.SubscriptionCanceled:
      await handleSubscriptionCanceled(event.data, env);
      break;
    default:
      console.log("Unhandled event:", event.eventType);
  }
}

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const env = (url.searchParams.get("env") || "sandbox") as PaddleEnv;
        try {
          assertEnvAllowed(env);
          await handleWebhook(request, env);
          return Response.json({ received: true });
        } catch (e) {
          console.error("Webhook error:", e);
          return new Response("Webhook error", { status: 400 });
        }
      },
    },
  },
});
