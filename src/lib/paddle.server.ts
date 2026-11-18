import { Environment, Paddle, EventName } from "@paddle/paddle-node-sdk";

const getEnv = (key: string): string => {
  const value = process.env[key];
  if (!value) throw new Error(`${key} is not configured`);
  return value;
};

export { EventName };

export type PaddleEnv = "sandbox" | "live";

const GATEWAY_BASE_URL = "https://connector-gateway.lovable.dev/paddle";

/** Real payments are on: sandbox (test) checkouts/webhooks must not be able to grant access. */
export function assertEnvAllowed(env: PaddleEnv) {
  if (env !== "sandbox" && env !== "live") throw new Error("Invalid environment.");
  if (env === "sandbox" && process.env.PADDLE_LIVE_API_KEY && process.env.ALLOW_PADDLE_SANDBOX !== "true") {
    throw new Error("Sandbox payments are disabled.");
  }
}

export function getConnectionApiKey(env: PaddleEnv): string {
  return env === "sandbox"
    ? getEnv("PADDLE_SANDBOX_API_KEY")
    : getEnv("PADDLE_LIVE_API_KEY");
}

export function getPaddleClient(env: PaddleEnv): Paddle {
  const connectionApiKey = getConnectionApiKey(env);
  const lovableApiKey = process.env.LOVABLE_API_KEY;

  // Outside Lovable (no gateway key): talk to Paddle directly with your own Paddle API key.
  if (!lovableApiKey) {
    return new Paddle(connectionApiKey, { environment: env === "sandbox" ? Environment.sandbox : Environment.production });
  }

  return new Paddle(connectionApiKey, {
    environment: GATEWAY_BASE_URL as unknown as Environment,
    customHeaders: {
      "X-Connection-Api-Key": connectionApiKey,
      "Lovable-API-Key": lovableApiKey,
    },
  });
}

export async function gatewayFetch(env: PaddleEnv, path: string, init?: RequestInit): Promise<Response> {
  const connectionApiKey = getConnectionApiKey(env);
  const lovableApiKey = process.env.LOVABLE_API_KEY;
  // Outside Lovable: the same call straight to Paddle's API with your own key.
  if (!lovableApiKey) {
    const base = env === "sandbox" ? "https://sandbox-api.paddle.com" : "https://api.paddle.com";
    return fetch(`${base}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${connectionApiKey}`, ...init?.headers },
    });
  }
  return fetch(`${GATEWAY_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Connection-Api-Key": connectionApiKey,
      "Lovable-API-Key": lovableApiKey,
      ...init?.headers,
    },
  });
}

export function getWebhookSecret(env: PaddleEnv): string {
  return env === "sandbox"
    ? getEnv("PAYMENTS_SANDBOX_WEBHOOK_SECRET")
    : getEnv("PAYMENTS_LIVE_WEBHOOK_SECRET");
}

export async function verifyWebhook(req: Request, env: PaddleEnv) {
  const signature = req.headers.get("paddle-signature");
  const body = await req.text();
  const secret = getWebhookSecret(env);

  if (!signature || !body) {
    throw new Error("Missing signature or body");
  }

  const paddle = getPaddleClient(env);
  return await paddle.webhooks.unmarshal(body, secret, signature);
}
