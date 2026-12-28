// Onboarding answers: the options, the saved row, a local draft (so a refresh loses nothing) and the "who still needs it" rule.

import { supabase } from "@/integrations/supabase/client";
import type { Session } from "@/lib/auth";

/** Accounts created before this moment are existing users: they are never sent through onboarding. */
export const ONBOARDING_FROM = Date.parse("2026-12-22T00:00:00Z");

export type Option = { id: string; label: string };
const opts = (pairs: [string, string][]): Option[] => pairs.map(([id, label]) => ({ id, label }));

export const DISCOVERY = opts([
  ["youtube", "YouTube"], ["tiktok", "TikTok"], ["instagram", "Instagram"], ["x", "X (Twitter)"],
  ["google", "Google Search"], ["ai", "AI"], ["friend", "Friend or Colleague"], ["community", "Trading Community"], ["other", "Other"],
]);
export const EXPERIENCE = opts([
  ["just_started", "Just getting started"], ["lt_6m", "Less than 6 months"], ["6_12m", "6–12 months"],
  ["1_2y", "1–2 years"], ["2_5y", "2–5 years"], ["5y_plus", "5+ years"],
]);
export const MARKETS = opts([
  ["futures", "Futures"], ["forex", "Forex"], ["stocks", "Stocks"], ["crypto", "Crypto"], ["options", "Options"], ["other", "Other"],
]);
export const PLATFORMS = opts([
  ["tradovate", "Tradovate"], ["topstepx", "TopstepX"], ["rithmic", "Rithmic"], ["ninjatrader", "NinjaTrader"],
  ["tradelocker", "TradeLocker"], ["binance", "Binance"], ["hyperliquid", "Hyperliquid"], ["tradingview", "TradingView"], ["other", "Other"],
]);
export const GOALS = opts([
  ["discipline", "Improve trading discipline"], ["performance", "Track performance"], ["mistakes", "Identify mistakes"],
  ["statistics", "Analyze trading statistics"], ["consistency", "Improve consistency"], ["habits", "Build better trading habits"],
]);

export type Answers = {
  discovery_source: string | null;
  experience_level: string | null;
  markets: string[];
  platforms: string[];
  goals: string[];
};
export const EMPTY_ANSWERS: Answers = { discovery_source: null, experience_level: null, markets: [], platforms: [], goals: [] };

/** Keeps only known option ids, once each. The database enforces the same lists. */
export function cleanAnswers(a: Partial<Answers> | null | undefined): Answers {
  const one = (v: unknown, list: Option[]) => (typeof v === "string" && list.some((o) => o.id === v) ? v : null);
  const many = (v: unknown, list: Option[]) => (Array.isArray(v) ? list.filter((o) => v.includes(o.id)).map((o) => o.id) : []);
  return {
    discovery_source: one(a?.discovery_source, DISCOVERY),
    experience_level: one(a?.experience_level, EXPERIENCE),
    markets: many(a?.markets, MARKETS),
    platforms: many(a?.platforms, PLATFORMS),
    goals: many(a?.goals, GOALS),
  };
}

const offKey = (uid: string) => `ts:onboarding-off:${uid}`;

/** Stop sending this tab to onboarding (the table is not there yet, or saving keeps failing). Asked again next visit. */
export function pauseOnboarding(userId: string) {
  try { sessionStorage.setItem(offKey(userId), "1"); } catch { /* storage blocked */ }
}

/** True only for a new account that has neither finished nor skipped onboarding. */
export function isOnboardingPending(s: Session | null | undefined): boolean {
  if (!s || s.onboarded || !s.createdAt) return false;
  const t = Date.parse(s.createdAt);
  if (!Number.isFinite(t) || t < ONBOARDING_FROM) return false;
  try { return sessionStorage.getItem(offKey(s.userId)) !== "1"; } catch { return false; /* no storage: never risk a redirect loop */ }
}

export type SavedRow = Answers & { current_step: number; onboarding_completed: boolean; skipped: boolean; updated_at: string };
export type LoadResult = { kind: "ok"; row: SavedRow | null } | { kind: "missing-table" } | { kind: "error" };

const isMissingTable = (code?: string) => code === "PGRST205" || code === "42P01";

export async function loadOnboarding(userId: string): Promise<LoadResult> {
  try {
    const request = supabase
      .from("user_onboarding")
      .select("discovery_source, experience_level, markets, platforms, goals, current_step, onboarding_completed, skipped, updated_at")
      .eq("user_id", userId)
      .maybeSingle();
    const slow = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 6000));
    const { data, error } = await Promise.race([request, slow]);
    if (error) return isMissingTable(error.code) ? { kind: "missing-table" } : { kind: "error" };
    return { kind: "ok", row: data ? { ...data, ...cleanAnswers(data) } : null };
  } catch {
    return { kind: "error" };
  }
}

/** One row per account: an upsert on the primary key, so repeating a save can never create a second record. */
export async function saveOnboarding(
  userId: string,
  answers: Answers,
  step: number,
  outcome?: "completed" | "skipped",
): Promise<boolean> {
  try {
    const row = {
      user_id: userId,
      ...cleanAnswers(answers),
      current_step: Math.min(7, Math.max(1, Math.round(step))),
      ...(outcome === "completed" ? { onboarding_completed: true, skipped: false, completed_at: new Date().toISOString() } : {}),
      ...(outcome === "skipped" ? { skipped: true } : {}),
    };
    const request = supabase.from("user_onboarding").upsert(row, { onConflict: "user_id" });
    const slow = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000));
    let { error } = await Promise.race([request, slow]);
    // a database that has not had the newest answer added to its list yet turns the whole row down: save the rest
    if (error?.code === "23514" && row.discovery_source === "ai") {
      ({ error } = await supabase.from("user_onboarding").upsert({ ...row, discovery_source: null }, { onConflict: "user_id" }));
    }
    return !error;
  } catch {
    return false;
  }
}

export type Draft = { step: number; answers: Answers; at: number };
const draftKey = (uid: string) => `ts:onboarding-draft:${uid}`;

export function readDraft(userId: string): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(userId)) || "null") as Draft | null;
    if (!d || typeof d.step !== "number") return null;
    return { step: Math.min(6, Math.max(1, Math.round(d.step))), answers: cleanAnswers(d.answers), at: Number(d.at) || 0 };
  } catch {
    return null;
  }
}
export function writeDraft(userId: string, step: number, answers: Answers) {
  try { localStorage.setItem(draftKey(userId), JSON.stringify({ step, answers, at: Date.now() })); } catch { /* storage blocked */ }
}
export function clearDraft(userId: string) {
  try { localStorage.removeItem(draftKey(userId)); } catch { /* storage blocked */ }
}
