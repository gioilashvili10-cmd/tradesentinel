import { Environment, Paddle, EventName } from "@paddle/paddle-node-sdk";

const getEnv = (key: string): string => {
  const value = process.env[key];
  if (!value) throw new Error(`${key} is not configured`);
  return value;
};

export { EventName };

export type PaddleEnv = "sandbox" | "live";

export class InvalidWebhookError extends Error {
  constructor() {
    super("Invalid webhook request");
    this.name = "InvalidWebhookError";
  }
}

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
  const lovableApiKey = getEnv("LOVABLE_API_KEY");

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
  const lovableApiKey = getEnv("LOVABLE_API_KEY");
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
  if (!signature || signature.length > 4096 || !req.body) throw new InvalidWebhookError();

  const maxBytes = 1024 * 1024;
  const contentLength = req.headers.get("content-length");
  if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > maxBytes)) {
    throw new InvalidWebhookError();
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new InvalidWebhookError();
    }
    chunks.push(value);
  }
  if (size === 0) throw new InvalidWebhookError();

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const body = new TextDecoder().decode(bytes);
  const secret = getWebhookSecret(env);

  const paddle = getPaddleClient(env);
  try {
    return await paddle.webhooks.unmarshal(body, secret, signature);
  } catch {
    throw new InvalidWebhookError();
  }
}
