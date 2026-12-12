import { createFileRoute } from "@tanstack/react-router";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  assertEnvAllowed,
  verifyWebhook,
  EventName,
  getPaddleClient,
  InvalidWebhookError,
  type PaddleEnv,
} from "@/lib/paddle.server";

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

class WebhookPersistenceError extends Error {
  constructor(operation: string) {
    super(operation);
    this.name = "WebhookPersistenceError";
  }
}

function assertWebhookDb<T extends { error: { code?: string } | null }>(result: T, operation: string): T {
  if (result.error) {
    console.error("Paddle webhook database operation failed", operation, result.error.code ?? "unknown");
    throw new WebhookPersistenceError(operation);
  }
  return result;
}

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
  if (typeof userId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    throw new InvalidWebhookError();
  }
  const item = Array.isArray(items) ? items[0] : undefined;
  if (!item) throw new InvalidWebhookError();
  const priceId = item.price?.importMeta?.externalId;
  const productId = item.product?.importMeta?.externalId ?? item.price?.productId;
  if (!priceId || !productId) {
    throw new InvalidWebhookError();
  }

  const profileResult = assertWebhookDb(await getSupabase()
    .from("profiles")
    .select("subscription_tier, has_used_trial")
    .eq("id", userId)
    .maybeSingle(), "load profile");
  const profile = profileResult.data;

  const nextBilledAt = getNextBilledAt(data);
  const periodStart = currentBillingPeriod?.startsAt ?? getPeriodStart(data);
  const periodEnd = currentBillingPeriod?.endsAt ?? getPeriodEnd(data) ?? nextBilledAt;

  if (status === "trialing" && profile?.has_used_trial) {
    console.warn("Blocking duplicate trial subscription", { subscriptionId: id, userId, env });
    try {
      const paddle = getPaddleClient(env);
      await paddle.subscriptions.cancel(id, { effectiveFrom: "immediately" });
    } catch (e) {
      console.warn("Duplicate trial upstream cancel failed:", (e as Error).message);
    }
    assertWebhookDb(await getSupabase().from("subscriptions").upsert(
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
    ), "save blocked trial");
    return;
  }

  assertWebhookDb(await getSupabase().from("subscriptions").upsert(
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
  ), "save subscription");

  if (profile?.subscription_tier !== "lifetime_pro") {
    assertWebhookDb(await getSupabase()
      .from("profiles")
      .update({
        subscription_tier: "pro",
        has_used_trial: status === "trialing" ? true : profile?.has_used_trial ?? false,
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId), "update subscription access");
  }
}

async function handleSubscriptionUpdated(data: any, env: PaddleEnv) {
  const { id, status, currentBillingPeriod, scheduledChange } = data;
  const existingResult = assertWebhookDb(await getSupabase()
    .from("subscriptions")
    .select("user_id,status")
    .eq("paddle_subscription_id", id)
    .eq("environment", env)
    .maybeSingle(), "load subscription");
  const existing = existingResult.data;

  const blockedDuplicateTrial = status === "trialing" && existing?.status === "canceled";
  const nextBilledAt = getNextBilledAt(data);
  const periodStart = currentBillingPeriod?.startsAt ?? getPeriodStart(data);
  const periodEnd = currentBillingPeriod?.endsAt ?? getPeriodEnd(data) ?? nextBilledAt;

  assertWebhookDb(await getSupabase()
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
    .eq("environment", env), "update subscription");

  if (existing?.user_id && !blockedDuplicateTrial && (status === "active" || status === "trialing" || status === "past_due")) {
    assertWebhookDb(await getSupabase()
      .from("profiles")
      .update({
        subscription_tier: "pro",
        ...(status === "trialing" ? { has_used_trial: true } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.user_id)
      .neq("subscription_tier", "lifetime_pro"), "update subscription access");
  }
}

async function handleSubscriptionCanceled(data: any, env: PaddleEnv) {
  const { id } = data;
  const periodEnd = getPeriodEnd(data) ?? getNextBilledAt(data);
  assertWebhookDb(await getSupabase()
    .from("subscriptions")
    .update({
      status: "canceled",
      current_period_start: getPeriodStart(data),
      current_period_end: periodEnd,
      next_billed_at: periodEnd,
      updated_at: new Date().toISOString(),
    })
    .eq("paddle_subscription_id", id)
    .eq("environment", env), "cancel subscription");

  // `customData.userId` is supplied by the browser at checkout, so it can never be trusted to pick who
  // gets downgraded. Use the user we stored for this subscription, and only downgrade when they have
  // no other live subscription.
  const rowResult = assertWebhookDb(await getSupabase()
    .from("subscriptions")
    .select("user_id")
    .eq("paddle_subscription_id", id)
    .eq("environment", env)
    .maybeSingle(), "load canceled subscription");
  const row = rowResult.data;
  const userId = row?.user_id;
  if (userId) {
    const liveResult = assertWebhookDb(await getSupabase()
      .from("subscriptions")
      .select("id")
      .eq("user_id", userId)
      .neq("paddle_subscription_id", id)
      .in("status", ["active", "trialing", "past_due"])
      .limit(1), "check remaining subscriptions");
    const stillLive = liveResult.data;
    if (stillLive && stillLive.length > 0) return;
    const profileResult = assertWebhookDb(await getSupabase()
      .from("profiles")
      .select("subscription_tier")
      .eq("id", userId)
      .maybeSingle(), "load canceled profile");
    const profile = profileResult.data;
    if (profile?.subscription_tier === "pro") {
      assertWebhookDb(
        await getSupabase().from("profiles").update({ subscription_tier: "free" }).eq("id", userId),
        "downgrade canceled subscription",
      );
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
        const requestedEnv = url.searchParams.get("env") || "sandbox";
        if (requestedEnv !== "sandbox" && requestedEnv !== "live") {
          return new Response("Invalid payment environment", { status: 400 });
        }
        const env = requestedEnv as PaddleEnv;
        try {
          assertEnvAllowed(env);
        } catch {
          return new Response("Payment environment is unavailable", { status: 400 });
        }
        try {
          await handleWebhook(request, env);
          return Response.json({ received: true });
        } catch (e) {
          if (e instanceof InvalidWebhookError) {
            return new Response("Invalid webhook", { status: 400 });
          }
          if (e instanceof WebhookPersistenceError) {
            return new Response("Webhook processing failed", { status: 500 });
          }
          console.error("Paddle webhook configuration or processing failure");
          return new Response("Webhook processing failed", { status: 500 });
        }
      },
    },
  },
});
