import { ns, nsGet, nsSet } from "./storage";
import { supabase } from "@/integrations/supabase/client";
import { localUser } from "@/lib/current-user";

export type ReviewType = "daily" | "weekly";

export interface PeriodReview {
  type: ReviewType;
  /** YYYY-MM-DD — the day itself (daily) or the Monday of the week (weekly). */
  start: string;
  rating: number | null;
  mood: string | null;
  wentWell: string;
  mistakes: string;
  lessons: string;
  plan: string;
  updatedAt: string;
}

export type CloudStatus = "idle" | "syncing" | "synced" | "offline" | "missing";

const KEY = "ts-period-reviews-v1";
/** Reviews the cloud confirmed having (this device). */
const KNOWN = "ts-period-reviews-known-v1";
const EVT = "ts-reviews-change";

export const reviewId = (type: ReviewType, start: string) => `${type}:${start}`;

export function emptyReview(type: ReviewType, start: string): PeriodReview {
  return {
    type,
    start,
    rating: null,
    mood: null,
    wentWell: "",
    mistakes: "",
    lessons: "",
    plan: "",
    updatedAt: new Date(0).toISOString(),
  };
}

export function isBlank(r: PeriodReview): boolean {
  return !r.rating && !r.mood && !r.wentWell.trim() && !r.mistakes.trim() && !r.lessons.trim() && !r.plan.trim();
}

/* ---------- date helpers (local time) ---------- */
export function toKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
export function fromKey(k: string): Date {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - dow);
  return x;
}
export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
export function periodStartFor(type: ReviewType, d: Date): string {
  return toKey(type === "weekly" ? weekStart(d) : d);
}

/* ---------- local cache ---------- */
type Store = Record<string, PeriodReview>;

function readStore(): Store {
  try {
    return JSON.parse(nsGet(KEY) || "{}") as Store;
  } catch {
    return {};
  }
}
function writeStore(s: Store) {
  nsSet(KEY, JSON.stringify(s));
  window.dispatchEvent(new Event(EVT));
}

export function loadReviews(): PeriodReview[] {
  if (typeof window === "undefined") return [];
  return Object.values(readStore()).sort((a, b) => (a.start < b.start ? 1 : -1));
}
export function getReview(type: ReviewType, start: string): PeriodReview {
  return readStore()[reviewId(type, start)] ?? emptyReview(type, start);
}
export function onReviewsChange(fn: () => void): () => void {
  window.addEventListener(EVT, fn);
  return () => window.removeEventListener(EVT, fn);
}

/* ---------- cloud ---------- */
let status: CloudStatus = "idle";
const STATUS_EVT = "ts-reviews-status";
export function setCloudStatus(s: CloudStatus) {
  setStatus(s);
}
function setStatus(s: CloudStatus) {
  status = s;
  window.dispatchEvent(new Event(STATUS_EVT));
}
export function getCloudStatus(): CloudStatus {
  return status;
}
export function onCloudStatus(fn: () => void): () => void {
  window.addEventListener(STATUS_EVT, fn);
  return () => window.removeEventListener(STATUS_EVT, fn);
}

type Row = {
  period_type: string;
  period_start: string;
  rating: number | null;
  mood: string | null;
  went_well: string;
  mistakes: string;
  lessons: string;
  plan: string;
  updated_at: string;
};

function rowToReview(r: Row): PeriodReview {
  return {
    type: r.period_type === "weekly" ? "weekly" : "daily",
    start: r.period_start,
    rating: r.rating,
    mood: r.mood,
    wentWell: r.went_well ?? "",
    mistakes: r.mistakes ?? "",
    lessons: r.lessons ?? "",
    plan: r.plan ?? "",
    updatedAt: r.updated_at,
  };
}
function reviewToRow(r: PeriodReview, userId: string) {
  return {
    user_id: userId,
    period_type: r.type,
    period_start: r.start,
    rating: r.rating,
    mood: r.mood,
    went_well: r.wentWell,
    mistakes: r.mistakes,
    lessons: r.lessons,
    plan: r.plan,
    updated_at: r.updatedAt,
  };
}

export function isMissingTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    /does not exist|schema cache|Could not find the table/i.test(err.message ?? "")
  );
}

export async function userId(): Promise<string | null> {
  try {
    return (await localUser())?.id ?? null;
  } catch {
    return null;
  }
}

async function pushOne(r: PeriodReview): Promise<boolean> {
  const uid = await userId();
  if (!uid) {
    setStatus("offline");
    return false;
  }
  const { error } = await supabase
    .from("period_reviews")
    .upsert(reviewToRow(r, uid), { onConflict: "user_id,period_type,period_start" });
  if (error) {
    console.error("Failed to save review", error);
    setStatus(isMissingTable(error) ? "missing" : "offline");
    return false;
  }
  return true;
}

/** Save locally right away, then push to the cloud. */
export async function saveReview(r: PeriodReview): Promise<void> {
  const next: PeriodReview = { ...r, updatedAt: new Date().toISOString() };
  const store = readStore();
  if (isBlank(next)) delete store[reviewId(next.type, next.start)];
  else store[reviewId(next.type, next.start)] = next;
  writeStore(store);
  if (isBlank(next)) {
    const uid = await userId();
    if (uid) {
      await supabase
        .from("period_reviews")
        .delete()
        .eq("user_id", uid)
        .eq("period_type", next.type)
        .eq("period_start", next.start);
    }
    return;
  }
  setStatus("syncing");
  const ok = await pushOne(next);
  if (ok) setStatus("synced");
}

/** Pull from the cloud; newest copy of each review wins; push local-only/newer ones up. */
export async function pullReviewsFromCloud(): Promise<void> {
  const uid = await userId();
  if (!uid) {
    setStatus("offline");
    return;
  }
  setStatus("syncing");
  const { data, error } = await supabase.from("period_reviews").select("*").eq("user_id", uid);
  if (error) {
    console.error("Failed to load reviews", error);
    setStatus(isMissingTable(error) ? "missing" : "offline");
    return;
  }
  const cloud = new Map<string, PeriodReview>();
  for (const row of (data ?? []) as Row[]) {
    const r = rowToReview(row);
    cloud.set(reviewId(r.type, r.start), r);
  }
  const store = readStore();
  const toPush: PeriodReview[] = [];
  for (const [id, c] of cloud) {
    const l = store[id];
    if (!l || new Date(c.updatedAt) >= new Date(l.updatedAt)) store[id] = c;
    else toPush.push(l);
  }
  // Known to have been in the cloud and now missing = deleted on another device: drop it here instead of re-uploading it.
  let known: Set<string>;
  try { known = new Set(cloud.size > 0 ? (JSON.parse(nsGet(KNOWN) || "[]") as string[]) : []); } catch { known = new Set(); }
  for (const [id, l] of Object.entries(store)) {
    if (cloud.has(id)) continue;
    if (known.has(id)) delete store[id];
    else toPush.push(l);
  }
  writeStore(store);
  let ok = true;
  const confirmed = new Set(cloud.keys());
  for (const r of toPush) {
    const pushed = await pushOne(r);
    if (pushed) confirmed.add(reviewId(r.type, r.start));
    ok = pushed && ok;
  }
  if (confirmed.size > 0) nsSet(KNOWN, JSON.stringify([...confirmed]));
  if (ok) setStatus("synced");
}
