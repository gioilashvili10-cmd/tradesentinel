import { nsGet, nsSet } from "./storage";
import { supabase } from "@/integrations/supabase/client";
import { localUser } from "@/lib/current-user";
import type { Trade } from "./trades";

export interface DisciplineRule {
  id: string;
  label: string;
  isCritical: boolean;
  sortOrder: number;
  active: boolean;
  createdAt: string;
}

export interface TradeReview {
  id: string;
  tradeId: string;
  followedRuleIds: string[];
  brokenRuleIds: string[];
  reflection?: string;
  compliant: boolean;
  createdAt: string;
}

export interface DisciplineSettings {
  /** true = every active rule must be followed; false = only Critical rules must be followed. */
  strictMode: boolean;
}

const RULES_KEY = "ts-discipline-rules-v1";
const REVIEWS_KEY = "ts-trade-reviews-v1";
const SETTINGS_KEY = "ts-discipline-settings-v1";
export const DISCIPLINE_EVT = "ts-discipline-change";

let cloudRuleIds = new Set<string>();
let cloudReviewIds = new Set<string>();

/* ------------------------------------------------------------------ */
/* Row mapping                                                         */
/* ------------------------------------------------------------------ */

type RuleRow = {
  id: string;
  user_id: string;
  label: string;
  is_critical: boolean;
  sort_order: number;
  active: boolean;
  created_at: string;
};

type ReviewRow = {
  id: string;
  user_id: string;
  trade_id: string;
  followed_rule_ids: string[] | null;
  broken_rule_ids: string[] | null;
  reflection: string | null;
  compliant: boolean;
  created_at: string;
};

function rowToRule(row: RuleRow): DisciplineRule {
  return {
    id: row.id,
    label: row.label,
    isCritical: row.is_critical,
    sortOrder: row.sort_order,
    active: row.active,
    createdAt: row.created_at,
  };
}

function ruleToRow(rule: DisciplineRule, userId: string) {
  return {
    id: rule.id,
    user_id: userId,
    label: rule.label,
    is_critical: rule.isCritical,
    sort_order: rule.sortOrder,
    active: rule.active,
    created_at: rule.createdAt,
  };
}

function rowToReview(row: ReviewRow): TradeReview {
  return {
    id: row.id,
    tradeId: row.trade_id,
    followedRuleIds: row.followed_rule_ids ?? [],
    brokenRuleIds: row.broken_rule_ids ?? [],
    reflection: row.reflection ?? undefined,
    compliant: row.compliant,
    createdAt: row.created_at,
  };
}

function reviewToRow(review: TradeReview, userId: string) {
  return {
    id: review.id,
    user_id: userId,
    trade_id: review.tradeId,
    followed_rule_ids: review.followedRuleIds,
    broken_rule_ids: review.brokenRuleIds,
    reflection: review.reflection ?? null,
    compliant: review.compliant,
    created_at: review.createdAt,
  };
}

/* ------------------------------------------------------------------ */
/* Starter rules                                                       */
/* ------------------------------------------------------------------ */

const STARTER_RULES: { label: string; isCritical: boolean }[] = [
  { label: "I waited for my full setup confirmation", isCritical: true },
  { label: "I risked no more than my planned max risk", isCritical: true },
  { label: "This was not a revenge or tilt trade", isCritical: true },
  { label: "I took the exit my plan told me to take", isCritical: false },
  { label: "I did not move my stop against me", isCritical: false },
  { label: "I logged this trade honestly, right after closing", isCritical: false },
];

export function buildStarterRules(): DisciplineRule[] {
  const now = new Date().toISOString();
  return STARTER_RULES.map((r, i) => ({
    id: crypto.randomUUID(),
    label: r.label,
    isCritical: r.isCritical,
    sortOrder: i,
    active: true,
    createdAt: now,
  }));
}

/* ------------------------------------------------------------------ */
/* Local + cloud persistence                                           */
/* ------------------------------------------------------------------ */

function emit() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(DISCIPLINE_EVT));
}

export function loadRules(): DisciplineRule[] {
  try {
    const list = JSON.parse(nsGet(RULES_KEY) || "[]") as DisciplineRule[];
    return list.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  } catch {
    return [];
  }
}

export function activeRules(): DisciplineRule[] {
  return loadRules().filter((r) => r.active);
}

/** Cloud writes run one after another, and a pull waits for them so it can never overwrite an edit that is still being saved. */
let pendingSync = 0;
let syncChain: Promise<unknown> = Promise.resolve();
function queueSync(job: () => Promise<void>) {
  pendingSync++;
  syncChain = syncChain.then(job).catch(() => {}).finally(() => { pendingSync--; });
}

export function saveRules(list: DisciplineRule[]) {
  const normalized = list.map((r, i) => ({ ...r, sortOrder: i }));
  nsSet(RULES_KEY, JSON.stringify(normalized));
  emit();
  queueSync(() => syncRulesToCloud(normalized));
}

export function loadReviews(): TradeReview[] {
  try {
    return JSON.parse(nsGet(REVIEWS_KEY) || "[]") as TradeReview[];
  } catch {
    return [];
  }
}

export function reviewForTrade(tradeId: string): TradeReview | null {
  return loadReviews().find((r) => r.tradeId === tradeId) ?? null;
}

/** Upsert a single review (one per trade) locally and in the cloud. */
export function saveReview(review: TradeReview) {
  const existing = loadReviews();
  const idx = existing.findIndex((r) => r.tradeId === review.tradeId);
  const next =
    idx >= 0
      ? existing.map((r, i) => (i === idx ? { ...review, id: r.id } : r))
      : [review, ...existing];
  nsSet(REVIEWS_KEY, JSON.stringify(next));
  emit();
  queueSync(() => syncReviewsToCloud(next));
}

export function deleteReviewForTrade(tradeId: string) {
  const next = loadReviews().filter((r) => r.tradeId !== tradeId);
  nsSet(REVIEWS_KEY, JSON.stringify(next));
  emit();
  queueSync(() => syncReviewsToCloud(next));
}

export function loadDisciplineSettings(): DisciplineSettings {
  try {
    const raw = nsGet(SETTINGS_KEY);
    if (!raw) return { strictMode: true };
    const parsed = JSON.parse(raw) as Partial<DisciplineSettings>;
    return { strictMode: parsed.strictMode !== false };
  } catch {
    return { strictMode: true };
  }
}

export function saveDisciplineSettings(settings: DisciplineSettings) {
  nsSet(SETTINGS_KEY, JSON.stringify(settings));
  emit();
}

async function currentUserId(): Promise<string | null> {
  return (await localUser())?.id ?? null;
}

async function syncRulesToCloud(list: DisciplineRule[]) {
  const userId = await currentUserId();
  if (!userId) return;
  const nextIds = new Set(list.map((r) => r.id));
  const removed = [...cloudRuleIds].filter((id) => !nextIds.has(id));
  if (list.length > 0) {
    const { error } = await supabase
      .from("discipline_rules")
      .upsert(list.map((r) => ruleToRow(r, userId)));
    if (error) {
      console.error("Failed to save discipline rules", error);
      return;
    }
  }
  if (removed.length > 0) {
    const { error } = await supabase.from("discipline_rules").delete().in("id", removed);
    if (error) {
      console.error("Failed to delete discipline rules", error);
      return;
    }
  }
  cloudRuleIds = nextIds;
}

async function syncReviewsToCloud(list: TradeReview[]) {
  const userId = await currentUserId();
  if (!userId) return;
  const nextIds = new Set(list.map((r) => r.id));
  const removed = [...cloudReviewIds].filter((id) => !nextIds.has(id));
  if (list.length > 0) {
    const { error } = await supabase
      .from("trade_reviews")
      .upsert(list.map((r) => reviewToRow(r, userId)), { onConflict: "user_id,trade_id" });
    if (error) {
      console.error("Failed to save trade reviews", error);
      return;
    }
  }
  if (removed.length > 0) {
    const { error } = await supabase.from("trade_reviews").delete().in("id", removed);
    if (error) {
      console.error("Failed to delete trade reviews", error);
      return;
    }
  }
  cloudReviewIds = nextIds;
}

/**
 * Hydrate rules + reviews from the cloud. Seeds the starter rule set the first
 * time a user opens the feature so the checklist is never empty.
 */
export async function pullDisciplineFromCloud(): Promise<void> {
  if (pendingSync > 0) await syncChain;
  const userId = await currentUserId();
  if (!userId) return;

  const [rulesRes, reviewsRes] = await Promise.all([
    supabase
      .from("discipline_rules")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("trade_reviews")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ]);

  // An edit was made while this read was in flight: the fetched copy is already stale, so skip this pull entirely.
  if (pendingSync > 0) return;

  if (rulesRes.error) {
    console.error("Failed to load discipline rules", rulesRes.error);
  } else {
    const cloudRules = ((rulesRes.data ?? []) as RuleRow[]).map(rowToRule);
    const localRules = loadRules();
    if (cloudRules.length === 0) {
      // First run (or migrating a browser-only set): push what we have, or seed.
      const seed = localRules.length > 0 ? localRules : buildStarterRules();
      cloudRuleIds = new Set();
      nsSet(RULES_KEY, JSON.stringify(seed));
      await syncRulesToCloud(seed);
    } else {
      cloudRuleIds = new Set(cloudRules.map((r) => r.id));
      nsSet(RULES_KEY, JSON.stringify(cloudRules));
    }
  }

  if (reviewsRes.error) {
    console.error("Failed to load trade reviews", reviewsRes.error);
  } else {
    const cloudReviews = ((reviewsRes.data ?? []) as ReviewRow[]).map(rowToReview);
    const localReviews = loadReviews();
    if (cloudReviews.length === 0 && localReviews.length > 0) {
      cloudReviewIds = new Set();
      await syncReviewsToCloud(localReviews);
    } else {
      cloudReviewIds = new Set(cloudReviews.map((r) => r.id));
      nsSet(REVIEWS_KEY, JSON.stringify(cloudReviews));
    }
  }

  emit();
}

export function onDisciplineChange(handler: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(DISCIPLINE_EVT, handler);
  return () => window.removeEventListener(DISCIPLINE_EVT, handler);
}

/* ------------------------------------------------------------------ */
/* Pure compliance / streak helpers                                    */
/* ------------------------------------------------------------------ */

/** Whether a review counts as compliant under the current rule set + strictness. */
export function isCompliant(
  review: TradeReview,
  rules: DisciplineRule[],
  strictMode: boolean,
): boolean {
  const broken = new Set(review.brokenRuleIds);
  const relevant = rules.filter((r) => r.active && (strictMode || r.isCritical));
  if (relevant.length === 0) return broken.size === 0;
  return relevant.every((r) => !broken.has(r.id));
}

export type ComplianceState = "compliant" | "broken" | "unreviewed";

export interface TradeCompliance {
  trade: Trade;
  review: TradeReview | null;
  state: ComplianceState;
  /** followed / total, based on the rules that existed for that review. */
  score: { followed: number; total: number };
}

export function buildCompliance(
  trades: Trade[],
  reviews: TradeReview[],
  rules: DisciplineRule[],
  strictMode: boolean,
): TradeCompliance[] {
  const byTrade = new Map(reviews.map((r) => [r.tradeId, r]));
  return trades.map((trade) => {
    const review = byTrade.get(trade.id) ?? null;
    if (!review) {
      return { trade, review: null, state: "unreviewed" as const, score: { followed: 0, total: 0 } };
    }
    const total = review.followedRuleIds.length + review.brokenRuleIds.length;
    return {
      trade,
      review,
      state: isCompliant(review, rules, strictMode) ? ("compliant" as const) : ("broken" as const),
      score: { followed: review.followedRuleIds.length, total },
    };
  });
}

export interface StreakResult {
  current: number;
  best: number;
  /** Most recent → oldest, capped at `limit`. Used for the mini strip. */
  recent: ComplianceState[];
  /** Label of the rule broken most often, if any. */
  topBrokenRuleLabel: string | null;
}

/**
 * Streak = consecutive compliant trades, newest first. Unreviewed trades are
 * skipped (they neither extend nor break the streak) so forgetting to review
 * one trade doesn't wipe out honest progress.
 */
export function computeStreak(
  trades: Trade[],
  reviews: TradeReview[],
  rules: DisciplineRule[],
  strictMode: boolean,
  limit = 20,
): StreakResult {
  const chronological = [...trades].sort(
    (a, b) => new Date(a.datetime).getTime() - new Date(b.datetime).getTime(),
  );
  const items = buildCompliance(chronological, reviews, rules, strictMode);

  let best = 0;
  let run = 0;
  for (const it of items) {
    if (it.state === "compliant") {
      run += 1;
      best = Math.max(best, run);
    } else if (it.state === "broken") {
      run = 0;
    }
  }

  let current = 0;
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const state = items[i].state;
    if (state === "compliant") current += 1;
    else if (state === "broken") break;
  }

  const breakCounts = new Map<string, number>();
  for (const it of items) {
    for (const id of it.review?.brokenRuleIds ?? []) {
      breakCounts.set(id, (breakCounts.get(id) ?? 0) + 1);
    }
  }
  let topId: string | null = null;
  let topCount = 0;
  for (const [id, count] of breakCounts) {
    if (count > topCount) {
      topCount = count;
      topId = id;
    }
  }

  return {
    current,
    best: Math.max(best, current),
    recent: items.slice(-limit).reverse().map((it) => it.state),
    topBrokenRuleLabel: topId ? rules.find((r) => r.id === topId)?.label ?? null : null,
  };
}

export type ComplianceTimeframe = "Daily" | "Weekly" | "Monthly" | "All-Time";

function inTimeframe(date: Date, tf: ComplianceTimeframe): boolean {
  if (tf === "All-Time") return true;
  const now = new Date();
  if (tf === "Daily")
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    );
  if (tf === "Monthly")
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  const start = new Date(now);
  start.setDate(now.getDate() - now.getDay());
  start.setHours(0, 0, 0, 0);
  return date >= start && date <= now;
}

export interface ComplianceStats {
  reviewed: number;
  compliant: number;
  broken: number;
  unreviewed: number;
  rate: number;
  /** Net P&L of compliant vs rule-breaking trades. */
  compliantPnL: number;
  brokenPnL: number;
}

export function computeComplianceStats(
  trades: Trade[],
  reviews: TradeReview[],
  rules: DisciplineRule[],
  strictMode: boolean,
  timeframe: ComplianceTimeframe = "All-Time",
): ComplianceStats {
  const scoped = trades.filter((t) => {
    const d = new Date(t.datetime);
    return !Number.isNaN(d.getTime()) && inTimeframe(d, timeframe);
  });
  const items = buildCompliance(scoped, reviews, rules, strictMode);
  const compliant = items.filter((i) => i.state === "compliant");
  const broken = items.filter((i) => i.state === "broken");
  const unreviewed = items.filter((i) => i.state === "unreviewed");
  const reviewed = compliant.length + broken.length;
  return {
    reviewed,
    compliant: compliant.length,
    broken: broken.length,
    unreviewed: unreviewed.length,
    rate: reviewed ? (compliant.length / reviewed) * 100 : 0,
    compliantPnL: compliant.reduce((s, i) => s + i.trade.returned, 0),
    brokenPnL: broken.reduce((s, i) => s + i.trade.returned, 0),
  };
}

export interface RuleBreakdownRow {
  rule: DisciplineRule;
  followed: number;
  broken: number;
  breakRate: number;
  avgPnLFollowed: number;
  avgPnLBroken: number;
  /** avgPnLBroken - avgPnLFollowed: how much breaking this rule costs per trade. */
  costPerBreak: number;
}

export function perRuleBreakdown(
  trades: Trade[],
  reviews: TradeReview[],
  rules: DisciplineRule[],
): RuleBreakdownRow[] {
  const tradeById = new Map(trades.map((t) => [t.id, t]));
  return rules
    .filter((r) => r.active)
    .map((rule) => {
      const followedPnL: number[] = [];
      const brokenPnL: number[] = [];
      for (const review of reviews) {
        const trade = tradeById.get(review.tradeId);
        if (!trade) continue;
        if (review.brokenRuleIds.includes(rule.id)) brokenPnL.push(trade.returned);
        else if (review.followedRuleIds.includes(rule.id)) followedPnL.push(trade.returned);
      }
      const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
      const total = followedPnL.length + brokenPnL.length;
      const avgFollowed = avg(followedPnL);
      const avgBroken = avg(brokenPnL);
      return {
        rule,
        followed: followedPnL.length,
        broken: brokenPnL.length,
        breakRate: total ? (brokenPnL.length / total) * 100 : 0,
        avgPnLFollowed: avgFollowed,
        avgPnLBroken: avgBroken,
        costPerBreak: brokenPnL.length ? avgBroken - avgFollowed : 0,
      };
    })
    .sort((a, b) => b.broken - a.broken);
}

/** Streak value used by the auto-tracked "Discipline Streak" goal type. */
export function currentStreakValue(trades: Trade[]): number {
  const settings = loadDisciplineSettings();
  return computeStreak(trades, loadReviews(), loadRules(), settings.strictMode).current;
}

/* ------------------------------------------------------------------ */
/* Day-based streak: "5 days following risk rules"                     */
/* ------------------------------------------------------------------ */

export interface DayCompliance {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  state: ComplianceState;
  compliant: number;
  broken: number;
}

export interface DayStreakResult {
  current: number;
  best: number;
  /** Newest → oldest, capped at `limit`. */
  recent: DayCompliance[];
}

function dayKey(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * A day is clean when it has at least one reviewed trade and every reviewed
 * trade that day is compliant. Days with no reviewed trades are neutral —
 * they neither extend nor break the streak (weekends, no-trade days).
 */
export function computeDayStreak(
  trades: Trade[],
  reviews: TradeReview[],
  rules: DisciplineRule[],
  strictMode: boolean,
  limit = 14,
): DayStreakResult {
  const items = buildCompliance(trades, reviews, rules, strictMode);
  const byDay = new Map<string, { compliant: number; broken: number }>();
  for (const it of items) {
    const key = dayKey(it.trade.datetime);
    if (!key) continue;
    const bucket = byDay.get(key) ?? { compliant: 0, broken: 0 };
    if (it.state === "compliant") bucket.compliant += 1;
    else if (it.state === "broken") bucket.broken += 1;
    byDay.set(key, bucket);
  }

  const days: DayCompliance[] = Array.from(byDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([day, b]) => ({
      day,
      compliant: b.compliant,
      broken: b.broken,
      state:
        b.broken > 0
          ? ("broken" as const)
          : b.compliant > 0
            ? ("compliant" as const)
            : ("unreviewed" as const),
    }));

  let best = 0;
  let run = 0;
  for (const d of days) {
    if (d.state === "compliant") {
      run += 1;
      best = Math.max(best, run);
    } else if (d.state === "broken") {
      run = 0;
    }
  }

  let current = 0;
  for (let i = days.length - 1; i >= 0; i -= 1) {
    const state = days[i].state;
    if (state === "compliant") current += 1;
    else if (state === "broken") break;
  }

  return {
    current,
    best: Math.max(best, current),
    recent: days.slice(-limit).reverse(),
  };
}

/** Convenience wrapper that reads local rules/reviews/settings. */
export function currentDayStreakValue(trades: Trade[]): number {
  const settings = loadDisciplineSettings();
  return computeDayStreak(trades, loadReviews(), loadRules(), settings.strictMode).current;
}

