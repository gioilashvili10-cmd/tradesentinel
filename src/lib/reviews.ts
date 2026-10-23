import { ns, nsGet, nsSet } from "./storage";
import { supabase } from "@/integrations/supabase/client";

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

function isMissingTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    /does not exist|schema cache|Could not find the table/i.test(err.message ?? "")
  );
}

async function userId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getUser();
    return data.user?.id ?? null;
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
  for (const [id, l] of Object.entries(store)) {
    if (!cloud.has(id)) toPush.push(l);
  }
  writeStore(store);
  let ok = true;
  for (const r of toPush) ok = (await pushOne(r)) && ok;
  if (ok) setStatus("synced");
}

/* ======================================================================
 * Chart prediction entries — a cropped chart screenshot (usually captured
 * from the Whiteboard) + the prediction made on it + the outcome later.
 * ====================================================================== */

export type Outcome = "pending" | "correct" | "partial" | "wrong";
export type Bias = "Bullish" | "Bearish" | "Range";

export interface ReviewEntry {
  id: string;
  type: ReviewType;
  start: string;
  title: string;
  bias: Bias | null;
  prediction: string;
  outcome: Outcome;
  /** What actually happened. */
  result: string;
  /** Data URL of the cropped chart. May be absent until lazily fetched. */
  image?: string;
  /** Screenshot of what price actually did (added after the fact). */
  resultImage?: string;
  /** Cloud says a result screenshot exists (it may not be downloaded yet). */
  hasResult?: boolean;
  createdAt: string;
  updatedAt: string;
}

const E_KEY = "ts-review-entries-v1";
const E_DEL = "ts-review-entries-del-v1";
const E_EVT = "ts-review-entries-change";

/* Screenshots live in IndexedDB (big, and localStorage is shared with trade screenshots and
 * runs out of room — which used to silently drop every review screenshot after the first). */
const IMG_DB = "ts-review-images";
const memImages = new Map<string, string>();
const imgKey = (id: string, kind: "i" | "r") => `${nsKeyPrefix()}${id}:${kind}`;
function nsKeyPrefix(): string {
  return ns("");
}

function openImgDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const req = indexedDB.open(IMG_DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("img");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
async function idbPut(key: string, val: string): Promise<void> {
  memImages.set(key, val);
  const db = await openImgDb();
  if (!db) return;
  await new Promise<void>((res) => {
    const tx = db.transaction("img", "readwrite");
    tx.objectStore("img").put(val, key);
    tx.oncomplete = () => res();
    tx.onerror = () => res();
    tx.onabort = () => res();
  });
  db.close();
}
async function idbGet(key: string): Promise<string | undefined> {
  const hit = memImages.get(key);
  if (hit) return hit;
  const db = await openImgDb();
  if (!db) return undefined;
  const val = await new Promise<string | undefined>((res) => {
    const g = db.transaction("img").objectStore("img").get(key);
    g.onsuccess = () => res(typeof g.result === "string" ? g.result : undefined);
    g.onerror = () => res(undefined);
  });
  db.close();
  if (val) memImages.set(key, val);
  return val;
}
async function idbDel(key: string): Promise<void> {
  memImages.delete(key);
  const db = await openImgDb();
  if (!db) return;
  await new Promise<void>((res) => {
    const tx = db.transaction("img", "readwrite");
    tx.objectStore("img").delete(key);
    tx.oncomplete = () => res();
    tx.onerror = () => res();
  });
  db.close();
}

/** Metadata only — screenshots are kept out of localStorage. */
function stripImages(e: ReviewEntry): ReviewEntry {
  const { image: _i, resultImage: _r, ...rest } = e;
  void _i;
  void _r;
  return rest as ReviewEntry;
}

function readEntries(): Record<string, ReviewEntry> {
  let map: Record<string, ReviewEntry> = {};
  try {
    map = JSON.parse(nsGet(E_KEY) || "{}") as Record<string, ReviewEntry>;
  } catch {
    return {};
  }
  // One-time migration of screenshots that older versions left inside localStorage.
  let migrated = false;
  for (const e of Object.values(map)) {
    if (e.image) {
      void idbPut(imgKey(e.id, "i"), e.image);
      migrated = true;
    }
    if (e.resultImage) {
      void idbPut(imgKey(e.id, "r"), e.resultImage);
      e.hasResult = true;
      migrated = true;
    }
  }
  if (migrated) {
    const slim: Record<string, ReviewEntry> = {};
    for (const e of Object.values(map)) slim[e.id] = stripImages(e);
    try {
      nsSet(E_KEY, JSON.stringify(slim));
    } catch {
      /* ignore */
    }
    map = slim;
  }
  return map;
}

function writeEntries(map: Record<string, ReviewEntry>): boolean {
  const slim: Record<string, ReviewEntry> = {};
  for (const e of Object.values(map)) slim[e.id] = stripImages(e);
  let ok = true;
  try {
    nsSet(E_KEY, JSON.stringify(slim));
  } catch {
    ok = false;
  }
  window.dispatchEvent(new Event(E_EVT));
  return ok;
}

function readDeleted(): string[] {
  try {
    return JSON.parse(nsGet(E_DEL) || "[]") as string[];
  } catch {
    return [];
  }
}
function writeDeleted(ids: string[]) {
  try {
    nsSet(E_DEL, JSON.stringify(ids));
  } catch {
    /* ignore */
  }
}

export function loadEntries(): ReviewEntry[] {
  if (typeof window === "undefined") return [];
  return Object.values(readEntries())
    .map((e) => ({
      ...e,
      image: memImages.get(imgKey(e.id, "i")),
      resultImage: memImages.get(imgKey(e.id, "r")),
    }))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

async function withImages(e: ReviewEntry): Promise<ReviewEntry> {
  return {
    ...e,
    image: e.image ?? (await idbGet(imgKey(e.id, "i"))),
    resultImage: e.resultImage ?? (await idbGet(imgKey(e.id, "r"))),
  };
}
export function onEntriesChange(fn: () => void): () => void {
  window.addEventListener(E_EVT, fn);
  return () => window.removeEventListener(E_EVT, fn);
}

export function newEntry(
  type: ReviewType,
  start: string,
  init: Partial<ReviewEntry> = {},
): ReviewEntry {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    type,
    start,
    title: "",
    bias: null,
    prediction: "",
    outcome: "pending",
    result: "",
    createdAt: now,
    updatedAt: now,
    ...init,
  };
}

type EntryRow = {
  id: string;
  period_type: string;
  period_start: string;
  title: string;
  bias: string | null;
  prediction: string;
  outcome: string;
  result: string;
  image?: string | null;
  result_image?: string | null;
  has_result_image?: boolean | null;
  created_at: string;
  updated_at: string;
};

function entryToRow(e: ReviewEntry, uid: string) {
  return {
    id: e.id,
    user_id: uid,
    period_type: e.type,
    period_start: e.start,
    title: e.title,
    bias: e.bias,
    prediction: e.prediction,
    outcome: e.outcome,
    result: e.result,
    // Omit when unknown so an upsert never wipes a screenshot we simply haven't downloaded.
    ...(e.image ? { image: e.image } : {}),
    ...(e.resultImage ? { result_image: e.resultImage } : {}),
    created_at: e.createdAt,
    updated_at: e.updatedAt,
  };
}
function rowToEntry(r: EntryRow): ReviewEntry {
  return {
    id: r.id,
    type: r.period_type === "weekly" ? "weekly" : "daily",
    start: r.period_start,
    title: r.title ?? "",
    bias: (r.bias as Bias | null) ?? null,
    prediction: r.prediction ?? "",
    outcome: (["pending", "correct", "partial", "wrong"].includes(r.outcome) ? r.outcome : "pending") as Outcome,
    result: r.result ?? "",
    image: r.image ?? undefined,
    resultImage: r.result_image ?? undefined,
    hasResult: !!r.has_result_image || !!r.result_image,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

async function pushEntry(e: ReviewEntry): Promise<boolean> {
  const uid = await userId();
  if (!uid) {
    setStatus("offline");
    return false;
  }
  const { error } = await supabase.from("review_entries").upsert(entryToRow(e, uid));
  if (error) {
    console.error("Failed to save review entry", error);
    setStatus(isMissingTable(error) ? "missing" : "offline");
    return false;
  }
  return true;
}

/** Save (create or update). Local first, then cloud. Resolves false if only the cloud failed. */
export async function saveEntry(e: ReviewEntry): Promise<boolean> {
  const full = await withImages(e);
  if (full.image) await idbPut(imgKey(e.id, "i"), full.image);
  if (full.resultImage) await idbPut(imgKey(e.id, "r"), full.resultImage);
  const map = readEntries();
  const next: ReviewEntry = {
    ...full,
    hasResult: !!full.resultImage || !!full.hasResult || !!map[e.id]?.hasResult,
    updatedAt: new Date().toISOString(),
  };
  map[next.id] = stripImages(next);
  writeEntries(map);
  setStatus("syncing");
  const ok = await pushEntry(next);
  if (ok) setStatus("synced");
  return ok;
}

export async function deleteEntry(id: string): Promise<void> {
  const map = readEntries();
  delete map[id];
  writeEntries(map);
  void idbDel(imgKey(id, "i"));
  void idbDel(imgKey(id, "r"));
  const uid = await userId();
  if (!uid) {
    writeDeleted([...new Set([...readDeleted(), id])]);
    return;
  }
  const { error } = await supabase.from("review_entries").delete().eq("id", id).eq("user_id", uid);
  if (error && !isMissingTable(error)) writeDeleted([...new Set([...readDeleted(), id])]);
}

/** Screenshots of one entry: this device first, then the cloud (the list query skips images). */
export async function fetchEntryImages(
  id: string,
): Promise<{ image?: string; resultImage?: string } | null> {
  let image = await idbGet(imgKey(id, "i"));
  let resultImage = await idbGet(imgKey(id, "r"));
  if (image && resultImage) return { image, resultImage };
  const uid = await userId();
  if (uid) {
    const { data, error } = await supabase
      .from("review_entries")
      .select("image,result_image")
      .eq("id", id)
      .eq("user_id", uid)
      .maybeSingle();
    if (!error && data) {
      const row = data as { image: string | null; result_image: string | null };
      if (!image && row.image) {
        image = row.image;
        await idbPut(imgKey(id, "i"), image);
      }
      if (!resultImage && row.result_image) {
        resultImage = row.result_image;
        await idbPut(imgKey(id, "r"), resultImage);
      }
    }
  }
  return image || resultImage ? { image, resultImage } : null;
}

export async function pullEntriesFromCloud(): Promise<void> {
  const uid = await userId();
  if (!uid) return;
  const pendingDel = new Set(readDeleted());
  if (pendingDel.size) {
    const { error } = await supabase
      .from("review_entries")
      .delete()
      .in("id", [...pendingDel])
      .eq("user_id", uid);
    if (!error) {
      writeDeleted([]);
      pendingDel.clear();
    }
  }
  const { data, error } = await supabase
    .from("review_entries")
    .select("id,period_type,period_start,title,bias,prediction,outcome,result,created_at,updated_at,has_result_image")
    .eq("user_id", uid);
  if (error) {
    console.error("Failed to load review entries", error);
    setStatus(isMissingTable(error) ? "missing" : "offline");
    return;
  }
  const map = readEntries();
  const cloudIds = new Set<string>();
  const toPush: ReviewEntry[] = [];
  for (const row of (data ?? []) as EntryRow[]) {
    if (pendingDel.has(row.id)) continue;
    cloudIds.add(row.id);
    const c = rowToEntry(row);
    const l = map[c.id];
    if (!l) map[c.id] = c;
    else if (new Date(c.updatedAt) > new Date(l.updatedAt)) map[c.id] = { ...c, hasResult: c.hasResult || l.hasResult };
    else if (new Date(c.updatedAt) < new Date(l.updatedAt)) toPush.push(l);
  }
  for (const l of Object.values(map)) if (!cloudIds.has(l.id)) toPush.push(l);
  writeEntries(map);
  for (const e of toPush) await pushEntry(await withImages(e));
}

export function accuracy(list: ReviewEntry[]): { pct: number | null; correct: number; decided: number } {
  const correct = list.filter((e) => e.outcome === "correct").length;
  const partial = list.filter((e) => e.outcome === "partial").length;
  const wrong = list.filter((e) => e.outcome === "wrong").length;
  const decided = correct + partial + wrong;
  return { pct: decided ? ((correct + partial * 0.5) / decided) * 100 : null, correct, decided };
}

/** Consecutive days (ending today or yesterday) with a written daily review or a captured chart. */
export function reviewStreak(reviews: PeriodReview[], entries: ReviewEntry[]): number {
  const days = new Set<string>();
  for (const r of reviews) if (r.type === "daily" && !isBlank(r)) days.add(r.start);
  for (const e of entries) if (e.type === "daily") days.add(e.start);
  let d = new Date();
  if (!days.has(toKey(d))) d = addDays(d, -1);
  let n = 0;
  while (days.has(toKey(d))) {
    n += 1;
    d = addDays(d, -1);
  }
  return n;
}

/* ----- "active review file": where the Whiteboard sends new screenshots ----- */
export interface ReviewTarget {
  type: ReviewType;
  start: string;
  /** true = follow "today's daily review" automatically */
  auto: boolean;
}
const T_KEY = "ts-review-target-v1";
const T_EVT = "ts-review-target-change";

export function getTarget(): ReviewTarget {
  const today = toKey(new Date());
  try {
    const t = JSON.parse(nsGet(T_KEY) || "null") as ReviewTarget | null;
    if (t && (t.type === "daily" || t.type === "weekly") && typeof t.start === "string") {
      return t.auto ? { type: "daily", start: today, auto: true } : t;
    }
  } catch {
    /* fall through */
  }
  return { type: "daily", start: today, auto: true };
}
export function setTarget(t: ReviewTarget) {
  try {
    nsSet(T_KEY, JSON.stringify(t));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(T_EVT));
}
export function onTargetChange(fn: () => void): () => void {
  window.addEventListener(T_EVT, fn);
  return () => window.removeEventListener(T_EVT, fn);
}
export function targetLabel(t: { type: ReviewType; start: string }): string {
  const s = fromKey(t.start);
  if (t.type === "daily") {
    return `Daily · ${s.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}`;
  }
  const e = addDays(s, 6);
  const o: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  return `Weekly · ${s.toLocaleDateString(undefined, o)} – ${e.toLocaleDateString(undefined, o)}`;
}
