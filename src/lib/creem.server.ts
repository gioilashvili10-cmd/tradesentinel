import { PRICES, CARD_TRIAL_DAYS } from "@/lib/billing";

/**
 * Creem (payments) — server side only. Checkout opens once BOTH secrets are set in the server environment:
 * CREEM_API_KEY and CREEM_WEBHOOK_SECRET. The keys never reach the browser.
 * Products are looked up by price + period + trial days, so no product ids need to be copied around.
 */
export const SITE_URL = (process.env.SITE_URL || "https://tradesentinel.co").replace(/\/+$/, "");

export type PlanKey = "monthly_trial" | "monthly" | "yearly";

const base = () => (process.env.CREEM_API_URL || "https://api.creem.io").replace(/\/+$/, "");

const apiKey = () => process.env.CREEM_API_KEY?.trim() ?? "";

export function creemOn(): boolean {
  const key = apiKey();
  if (!key || !process.env.CREEM_WEBHOOK_SECRET?.trim()) return false;
  // A test-mode key must never open the live site: a free test purchase would hand out real Pro access.
  return !key.startsWith("creem_test_") || Boolean(process.env.CREEM_API_URL);
}

/** Creem customer ids start with `cust_`. Rows with any other buyer id are left over from an earlier provider. */
export const isCreemCustomer = (id: string | null | undefined): boolean => Boolean(id?.startsWith("cust_"));

export async function creemFetch(path: string, init?: RequestInit): Promise<Response> {
  const key = apiKey();
  if (!key) throw new Error("CREEM_API_KEY is not configured");
  const t0 = Date.now();
  try {
    return await fetch(`${base()}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", Accept: "application/json", "x-api-key": key, ...init?.headers },
      signal: init?.signal ?? AbortSignal.timeout(8_000),
    });
  } catch (e) {
    const route = path.split("?")[0];
    throw new Error(`Creem ${route} did not answer (${Date.now() - t0} ms): ${(e as Error).name}: ${(e as Error).message}`);
  }
}

const ENV_PRODUCT: Record<PlanKey, string> = {
  monthly_trial: "CREEM_PRODUCT_MONTHLY_TRIAL",
  monthly: "CREEM_PRODUCT_MONTHLY",
  yearly: "CREEM_PRODUCT_YEARLY",
};

const productCache = new Map<PlanKey, { id: string; at: number }>();

/** The Creem product id for one of our three plans. */
export async function resolveProductId(key: PlanKey): Promise<string> {
  const fixed = process.env[ENV_PRODUCT[key]]?.trim();
  if (fixed) return fixed;
  const hit = productCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.id;

  const list: Record<string, any>[] = [];
  for (let page = 1; page <= 5; page++) {
    const res = await creemFetch(`/v1/products/search?page_number=${page}&page_size=50&status=active`);
    if (!res.ok) {
      const body = (await res.text()).slice(0, 240);
      console.error("Creem product list failed:", res.status, body);
      throw new Error(`Could not load plans (HTTP ${res.status}).`);
    }
    const json = (await res.json()) as any;
    list.push(...((json?.items ?? []) as Record<string, any>[]));
    if (!json?.pagination?.next_page) break;
  }

  const wantPeriod = key === "yearly" ? "every-year" : "every-month";
  const wantCents = Math.round((key === "yearly" ? PRICES.yearly : PRICES.monthly) * 100);
  const wantTrial = key === "monthly_trial" ? CARD_TRIAL_DAYS : 0;
  const found = list.find(
    (p) =>
      p?.id &&
      String(p.status ?? "active") === "active" &&
      p.billing_type === "recurring" &&
      p.billing_period === wantPeriod &&
      String(p.currency ?? "").toUpperCase() === "USD" &&
      Number(p.price) === wantCents &&
      (Number(p.trial_period_days) || 0) === wantTrial,
  );
  if (!found) throw new Error(`The ${key.replace("_", " ")} plan was not found in Creem.`);
  productCache.set(key, { id: String(found.id), at: Date.now() });
  return String(found.id);
}

/* ---------------------------------------------------------------- webhook */
const enc = new TextEncoder();

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Creem signs the raw body with HMAC-SHA256 (key = the webhook secret) and sends it as hex in `creem-signature`. */
export async function verifyCreemWebhook(req: Request): Promise<{ type: string; object: any }> {
  const secret = process.env.CREEM_WEBHOOK_SECRET?.trim();
  if (!secret) throw new Error("CREEM_WEBHOOK_SECRET is not configured");
  const given = req.headers.get("creem-signature")?.trim().toLowerCase();
  const body = await req.text();
  if (!given || !body) throw new Error("Missing signature or body");
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(body)));
  const expected = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  if (!safeEqual(given, expected)) throw new Error("Invalid webhook signature");
  const evt = JSON.parse(body);
  return { type: String(evt.eventType ?? ""), object: evt.object ?? {} };
}
