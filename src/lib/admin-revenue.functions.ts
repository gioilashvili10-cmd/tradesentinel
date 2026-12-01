import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PRICES } from "@/lib/billing";

export type RevenueDay = { d: string; gross: number; net: number; refunded: number; n: number };
export type RevenuePayment = { at: string; amount: number; email: string | null; kind: "new" | "renewal" | "other"; refunded: boolean };
export type RevenueResult = {
  payments:
    | { ok: true; days: RevenueDay[]; recent: RevenuePayment[]; truncated: boolean; skipped: number; from: string }
    | { ok: false; error: string };
  mrr: { mrr: number; monthly: number; yearly: number; trialing: number; pastDue: number };
  asOf: string;
};

/** A Whop money field: `{ amount: "29.99", currency }`, a decimal string or a number — as a plain number. */
function num(m: unknown): number | null {
  const v = m && typeof m === "object" ? (m as { amount?: unknown }).amount : m;
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

let cache: { at: number; payments: RevenueResult["payments"] } | null = null;
const TTL = 5 * 60_000;
const HISTORY_DAYS = 750;
const MAX_PAGES = 30;

/**
 * Revenue for the admin panel. Money comes from Whop's payments (paid ones only, in USD), per day, with the fees Whop kept and
 * what was refunded. The subscription numbers (MRR) are an estimate from the live memberships at list price.
 */
export const adminRevenue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ force: z.boolean().optional() }).optional())
  .handler(async ({ data, context }): Promise<RevenueResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: role, error: roleErr } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", context.userId).eq("role", "admin").maybeSingle();
    if (roleErr) throw new Error(roleErr.message);
    if (!role) throw new Error("Forbidden: admin role required");

    // ── MRR estimate: live memberships at list price ──
    const { data: subs } = await supabaseAdmin.from("subscriptions").select("price_id, status").in("status", ["active", "trialing", "past_due"]);
    let monthly = 0, yearly = 0, trialing = 0, pastDue = 0;
    for (const s of subs ?? []) {
      if (s.status === "trialing") { trialing++; continue; }
      if (s.status === "past_due") pastDue++;
      if (s.price_id === "pro_yearly") yearly++; else monthly++;
    }
    const mrr = { mrr: monthly * PRICES.monthly + (yearly * PRICES.yearly) / 12, monthly, yearly, trialing, pastDue };

    if (!data?.force && cache && Date.now() - cache.at < TTL) return { payments: cache.payments, mrr, asOf: new Date(cache.at).toISOString() };

    // ── payments ──
    const payments = await readPayments().catch((e): RevenueResult["payments"] => ({ ok: false, error: e instanceof Error ? e.message : "Could not read the payments." }));
    if (payments.ok) cache = { at: Date.now(), payments };
    return { payments, mrr, asOf: new Date().toISOString() };
  });

async function readPayments(): Promise<RevenueResult["payments"]> {
  const { whopFetch, whopAccountId } = await import("@/lib/whop.server");
  const account = await whopAccountId();
  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
  const byDay = new Map<string, RevenueDay>();
  const recent: RevenuePayment[] = [];
  let skipped = 0, truncated = false, after: string | null = null;
  const t0 = Date.now();

  for (let page = 0; ; page++) {
    if (page >= MAX_PAGES || Date.now() - t0 > 22_000) { truncated = true; break; }
    const qs = new URLSearchParams({ account_id: account, created_after: since, order: "created_at", direction: "desc", first: "100" });
    qs.append("statuses", "paid");
    if (after) qs.set("after", after);
    const res = await whopFetch(`/payments?${qs}`);
    if (!res.ok) {
      const body = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160);
      if (res.status === 401 || res.status === 403) {
        return { ok: false, error: `Whop refused to list payments (HTTP ${res.status}). The API key needs the payment:basic:read permission.` };
      }
      return { ok: false, error: `Whop payments answered HTTP ${res.status}${body ? `: ${body}` : ""}` };
    }
    const j = (await res.json()) as { data?: Record<string, any>[]; page_info?: { has_next_page?: boolean; end_cursor?: string | null } };
    for (const p of j.data ?? []) {
      const cur = String(p.currency ?? "usd").toLowerCase();
      const local = num(p.total) ?? num(p.amount_charged);
      // dollars: Whop's own USD figure, or the payment itself when it was charged in USD
      const gross = num(p.usd_total) ?? (cur === "usd" ? local : null);
      if (gross === null) { skipped++; continue; }
      if (gross <= 0) continue; // free / zero-value charges are not revenue
      const ratio = (x: number | null) => (x !== null && local && local > 0 ? Math.min(1, Math.max(0, x / local)) : null);
      const keep = ratio(num(p.amount_after_fees));
      const back = ratio(num(p.refunded_amount)) ?? 0;
      const net = gross * (keep ?? 1);
      const at = String(p.paid_at ?? p.created_at ?? "");
      const d = at.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { skipped++; continue; }
      const row = byDay.get(d) ?? { d, gross: 0, net: 0, refunded: 0, n: 0 };
      row.gross += gross;
      row.net += net;
      row.refunded += gross * back;
      row.n += 1;
      byDay.set(d, row);
      if (recent.length < 8) {
        const reason = String(p.billing_reason ?? "");
        recent.push({
          at,
          amount: gross,
          email: typeof p.customer_email === "string" ? p.customer_email : null,
          kind: reason === "subscription_create" ? "new" : reason === "subscription_cycle" ? "renewal" : "other",
          refunded: back > 0.99,
        });
      }
    }
    if (!j.page_info?.has_next_page || !j.page_info.end_cursor) break;
    after = j.page_info.end_cursor;
  }

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const days = [...byDay.values()].sort((a, b) => (a.d < b.d ? -1 : 1)).map((x) => ({ ...x, gross: r2(x.gross), net: r2(x.net), refunded: r2(x.refunded) }));
  return { ok: true, days, recent, truncated, skipped, from: since.slice(0, 10) };
}
