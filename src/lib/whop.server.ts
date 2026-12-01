import { PRICES } from "@/lib/billing";

/**
 * Whop (payments) — server side only. The API key lives in the server environment (WHOP_API_KEY) and never reaches the browser.
 * Plans are looked up by price + period + trial days, so no plan ids need to be copied around.
 */
const BASE = "https://api.whop.com/api/v1";

export const SITE_URL = (process.env.SITE_URL || "https://tradesentinel.co").replace(/\/+$/, "");

export function whopKey(): string {
  const k = process.env.WHOP_API_KEY;
  if (!k) throw new Error("WHOP_API_KEY is not configured");
  return k;
}

export async function whopFetch(path: string, init?: RequestInit): Promise<Response> {
  const t0 = Date.now();
  try {
    return await fetch(`${BASE}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${whopKey()}`, ...init?.headers },
      signal: init?.signal ?? AbortSignal.timeout(6_000),
    });
  } catch (e) {
    const route = path.split("?")[0];
    throw new Error(`Whop ${route} did not answer (${Date.now() - t0} ms): ${(e as Error).name}: ${(e as Error).message}`);
  }
}

export type PlanKey = "monthly_trial" | "monthly" | "yearly";

const ENV_PLAN: Record<PlanKey, string> = {
  monthly_trial: "WHOP_PLAN_MONTHLY_TRIAL",
  monthly: "WHOP_PLAN_MONTHLY",
  yearly: "WHOP_PLAN_YEARLY",
};

/** A price from the API as dollars: a plain number, or an object whose `amount` is a decimal string like "29.99". */
function dollars(p: unknown): number | null {
  if (typeof p === "number") return p;
  if (p && typeof p === "object") {
    const n = Number((p as { amount?: unknown }).amount);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

const near = (a: number | null, b: number) => a != null && Math.abs(a - b) < 0.011;

let accountCache: string | null = null;

/** The Whop business (`biz_…`) this API key belongs to. `WHOP_ACCOUNT_ID` can override it. */
export async function whopAccountId(): Promise<string> {
  if (process.env.WHOP_ACCOUNT_ID) return process.env.WHOP_ACCOUNT_ID;
  if (accountCache) return accountCache;
  const res = await whopFetch("/accounts/me");
  if (!res.ok) {
    const body = (await res.text()).slice(0, 240);
    console.error("Whop account lookup failed:", res.status, body);
    throw new Error(`Could not read the Whop account (HTTP ${res.status}): ${body}`);
  }
  const a = (await res.json()) as { id?: string };
  if (!a?.id) throw new Error("Could not read the Whop account.");
  accountCache = a.id;
  return a.id;
}

const planCache = new Map<PlanKey, { id: string; at: number }>();

/** The Whop plan id for one of our three plans. */
export async function resolvePlanId(key: PlanKey): Promise<string> {
  const fixed = process.env[ENV_PLAN[key]];
  if (fixed) return fixed;
  const hit = planCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.id;

  // The plans list needs the account the API key belongs to.
  const accountId = await whopAccountId();
  const list: Record<string, any>[] = [];
  let after: string | null = null;
  for (let page = 0; page < 3; page++) {
    const res = await whopFetch(`/variants?account_id=${encodeURIComponent(accountId)}&first=100${after ? `&after=${encodeURIComponent(after)}` : ""}`);
    if (!res.ok) {
      const body = (await res.text()).slice(0, 240);
      console.error("Whop plans list failed:", res.status, body);
      throw new Error(`Could not load plans (HTTP ${res.status}, account ${accountId}): ${body}`);
    }
    const json = (await res.json()) as any;
    list.push(...((Array.isArray(json) ? json : json.data ?? []) as Record<string, any>[]));
    const info = json?.page_info;
    if (!info?.has_next_page || !info?.end_cursor) break;
    after = String(info.end_cursor);
  }

  const wantYear = key === "yearly";
  const wantTrial = key === "monthly_trial";
  const price = wantYear ? PRICES.yearly : PRICES.monthly;
  const found = list.find((v) => {
    if (!v?.id || String(v.visibility ?? "") === "archived") return false;
    const period = Number(v.billing_period);
    const periodOk = wantYear ? period >= 360 && period <= 370 : period >= 27 && period <= 32;
    const trial = Number(v.trial_period_days) || 0;
    return periodOk && near(dollars(v.renewal_price), price) && (wantTrial ? trial === 7 : trial === 0);
  });
  if (!found) throw new Error(`The ${key.replace("_", " ")} plan was not found in Whop.`);
  planCache.set(key, { id: String(found.id), at: Date.now() });
  return String(found.id);
}

/* ---------------------------------------------------------------- webhook */
const enc = new TextEncoder();

function b64(buf: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/**
 * Whop signs `{webhook-id}.{webhook-timestamp}.{raw body}` with HMAC-SHA256 (key = the `ws_…` secret exactly as issued)
 * and sends it base64 in the `webhook-signature` header as `v1,<signature>`.
 */
export async function verifyWhopWebhook(req: Request): Promise<{ type: string; data: any; id: string }> {
  const secret = process.env.WHOP_WEBHOOK_SECRET;
  if (!secret) throw new Error("WHOP_WEBHOOK_SECRET is not configured");
  const id = req.headers.get("webhook-id");
  const ts = req.headers.get("webhook-timestamp");
  const sigHeader = req.headers.get("webhook-signature");
  const body = await req.text();
  if (!id || !ts || !sigHeader || !body) throw new Error("Missing signature headers or body");
  const age = Math.abs(Date.now() / 1000 - Number(ts));
  if (!Number.isFinite(age) || age > 5 * 60) throw new Error("Webhook timestamp out of range");

  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = b64(await crypto.subtle.sign("HMAC", key, enc.encode(`${id}.${ts}.${body}`)));
  const given = sigHeader.split(" ").map((p) => (p.startsWith("v1,") ? p.slice(3) : p));
  if (!given.some((g) => safeEqual(g, expected))) throw new Error("Invalid webhook signature");

  const evt = JSON.parse(body);
  return { type: String(evt.type ?? ""), data: evt.data ?? {}, id };
}
