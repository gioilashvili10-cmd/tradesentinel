import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PRICES, OLD_YEARLY_PRICE } from "@/lib/billing";

export type RevenueDay = { d: string; gross: number; net: number; refunded: number; n: number };
export type RevenueResult = {
  payments:
    | { ok: true; days: RevenueDay[]; truncated: boolean; skipped: number; from: string }
    | { ok: false; error: string };
  mrr: { mrr: number; monthly: number; yearly: number; trialing: number; pastDue: number };
  asOf: string;
};

let cache: { at: number; payments: RevenueResult["payments"] } | null = null;
const TTL = 5 * 60_000;
const HISTORY_DAYS = 750;
const MAX_PAGES = 30;

/**
 * Revenue for the admin panel. Money comes from Creem's transactions (paid ones, in USD), per day, with the tax in them
 * and what was refunded. The subscription numbers (MRR) are an estimate from the live subscriptions at list price.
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
    const mrr = { mrr: monthly * PRICES.monthly + (yearly * OLD_YEARLY_PRICE) / 12, monthly, yearly, trialing, pastDue };

    if (!data?.force && cache && Date.now() - cache.at < TTL) return { payments: cache.payments, mrr, asOf: new Date(cache.at).toISOString() };

    // ── payments ──
    const payments = await readPayments().catch((e): RevenueResult["payments"] => ({ ok: false, error: e instanceof Error ? e.message : "Could not read the payments." }));
    if (payments.ok) cache = { at: Date.now(), payments };
    return { payments, mrr, asOf: new Date().toISOString() };
  });

const PAID = ["paid", "refunded", "partialRefund", "chargedBack"];

/** Creem gives a timestamp as a number (seconds or milliseconds) or a date string. */
function when(v: unknown): Date | null {
  const d = typeof v === "number" ? new Date(v < 1e12 ? v * 1000 : v) : new Date(String(v ?? ""));
  return Number.isFinite(d.getTime()) ? d : null;
}

async function readPayments(): Promise<RevenueResult["payments"]> {
  const { creemFetch } = await import("@/lib/creem.server");
  if (!process.env.CREEM_API_KEY?.trim()) return { ok: false, error: "Creem is not connected yet: add CREEM_API_KEY and CREEM_WEBHOOK_SECRET." };
  const since = Date.now() - HISTORY_DAYS * 86_400_000;
  const byDay = new Map<string, RevenueDay>();
  let skipped = 0, truncated = false;
  const t0 = Date.now();

  for (let page = 1; ; ) {
    const res = await creemFetch(`/v1/transactions/search?page_number=${page}&page_size=100`);
    if (!res.ok) return { ok: false, error: `Creem transactions answered HTTP ${res.status}` };
    const j = (await res.json()) as { items?: Record<string, any>[]; pagination?: { next_page?: number | null } };
    for (const t of j.items ?? []) {
      if (!PAID.includes(String(t.status))) continue;
      const at = when(t.created_at);
      if (!at || String(t.currency ?? "").toUpperCase() !== "USD") { skipped++; continue; }
      if (at.getTime() < since) continue;
      // cents
      const gross = Number(t.amount_paid ?? t.amount) / 100;
      if (!Number.isFinite(gross) || gross <= 0) continue; // trials and other free charges are not revenue
      const back = t.status === "refunded" || t.status === "chargedBack" ? gross : Math.min(gross, Number(t.refunded_amount ?? 0) / 100);
      const d = at.toISOString().slice(0, 10);
      const row = byDay.get(d) ?? { d, gross: 0, net: 0, refunded: 0, n: 0 };
      row.gross += gross;
      row.net += gross - Math.min(gross, Number(t.tax_amount ?? 0) / 100);
      row.refunded += back;
      row.n += 1;
      byDay.set(d, row);
    }
    const next = j.pagination?.next_page;
    if (!next) break;
    if (next > MAX_PAGES || Date.now() - t0 > 22_000) { truncated = true; break; }
    page = next;
  }

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const days = [...byDay.values()].sort((a, b) => (a.d < b.d ? -1 : 1)).map((x) => ({ ...x, gross: r2(x.gross), net: r2(x.net), refunded: r2(x.refunded) }));
  return { ok: true, days, truncated, skipped, from: new Date(since).toISOString().slice(0, 10) };
}
