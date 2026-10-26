import { createServerFn } from "@tanstack/react-start";
import { assertEnvAllowed, gatewayFetch, type PaddleEnv } from "@/lib/paddle.server";

// Only our own price keys may be resolved (this endpoint is public, so it must not be a generic Paddle proxy).
const ALLOWED_PRICE_KEYS = new Set(["pro_monthly", "pro_yearly", "pro_monthly_no_trial", "pro_yearly_no_trial"]);

export const resolvePaddlePrice = createServerFn({ method: "GET" })
  .inputValidator((data: { priceId: string; environment: PaddleEnv }) => data)
  .handler(async ({ data }) => {
    if (data.environment !== "sandbox" && data.environment !== "live") throw new Error("Invalid environment");
    assertEnvAllowed(data.environment);
    if (typeof data.priceId !== "string" || !ALLOWED_PRICE_KEYS.has(data.priceId)) throw new Error("Price not found");
    const response = await gatewayFetch(
      data.environment,
      `/prices?external_id=${encodeURIComponent(data.priceId)}`,
    );
    const result = await response.json();
    if (!result.data?.length) throw new Error("Price not found");
    return result.data[0].id as string;
  });
