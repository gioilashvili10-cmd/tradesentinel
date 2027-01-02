// Cloud sync layer for accounts + trades.
// Supabase is the source of truth. localStorage is only a synchronous cache
// so existing loadAccounts/loadTrades APIs stay sync. Every save awaits a
// Supabase upsert/delete; failures are surfaced to the user via toast.
// A realtime channel + window-focus refetch keep every browser in sync.

import { externalizeList, resolveImage, resolveImages } from "@/lib/photo-storage";
import { hasUnresolved, mergeStored, photoKey, storedList, type TradeImageSet } from "@/lib/photo-refs";
import { queueCleanup, runCleanup } from "@/lib/photo-cleanup";
import { supabase } from "@/integrations/supabase/client";
import { localUser } from "@/lib/current-user";
import { toast } from "@/lib/island-toast";
import { nsGet, nsSet } from "./storage";
import { readStoredImages, writeStoredImages } from "./image-store";
import { cacheTrades, forgetTradeImages, getTradeImages, hydrateTradeImages, readCachedTrades, setTradeImages } from "./trade-cache";
import type { Account, AccountType } from "./accounts";

/** Mirror of ALL_ACCOUNTS_ID; duplicated to avoid a circular import. */
const ALL_ACCOUNTS_ID = "__all__";
import type { Trade, Direction, TradeStatus, Session as TradeSession } from "./trades";

// Chart screenshots are stored inline as base64 on the trade row, so a
// `select("*")` list query used to transfer every screenshot on every page
// load (tens of MB) and regularly tripped the 8s Postgres statement timeout.
// The list query now skips the image columns; screenshots load per trade on
// demand via fetchTradeImages().
const TRADE_LIST_COLUMNS =
  "id,user_id,account_id,ticker,direction,status,session,datetime,entry_time,exit_time,quantity,entry_price,exit_price,risked,returned,emotion,psych_tags,confluences,notes,chart_url,narrative_correct,news,copy_of,created_at";

const ACC_KEY = "ts-accounts-v1";
const TRADES_KEY = "trading-journal-trades-v1";

let currentUserId: string | null = null;
let prevAccountIds = new Set<string>();
let prevTradeIds = new Set<string>();
let realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
let focusListener: (() => void) | null = null;

// Tombstones: ids the user just deleted locally. Cloud DELETE + realtime can
// briefly return the stale row before propagation, which used to make deleted
// accounts/trades "reappear" in the UI. We ignore these ids in any cloud read
// for a short window.
const deletedAccountIds = new Map<string, number>();
const deletedTradeIds = new Map<string, number>();
const TOMBSTONE_MS = 20_000;
function markDeleted(map: Map<string, number>, ids: string[]) {
  const now = Date.now();
  for (const id of ids) map.set(id, now);
}
function filterTombstoned<T extends { id: string }>(rows: T[], map: Map<string, number>): T[] {
  const now = Date.now();
  for (const [id, ts] of map) if (now - ts > TOMBSTONE_MS) map.delete(id);
  if (map.size === 0) return rows;
  return rows.filter((r) => !map.has(r.id));
}

type AccountRow = {
  id: string;
  user_id: string;
  name: string;
  balance: number;
  type: string;
  status: string | null;
  icon: string | null;
  payouts?: number;
  created_at: string;
};

type TradeRow = {
  id: string;
  user_id: string;
  account_id: string | null;
  ticker: string;
  direction: string;
  status: string;
  session: string | null;
  datetime: string;
  entry_time: string | null;
  exit_time: string | null;
  quantity: number | null;
  entry_price?: number | null;
  exit_price?: number | null;
  risked: number;
  returned: number;
  emotion: string | null;
  psych_tags: string[] | null;
  confluences: string[] | null;
  notes: string | null;
  chart_url: string | null;
  chart_image: string | null;
  chart_images?: string[];
  narrative_correct: boolean | null;
  news?: boolean | null;
  copy_of: string | null;
  created_at: string;
};


function rowToAccount(r: AccountRow): Account {
  return {
    id: r.id,
    name: r.name,
    balance: Number(r.balance) || 0,
    type: (r.type as AccountType) || "Demo",
    icon: r.icon ?? undefined,
    payouts: Number(r.payouts ?? 0) || 0,
    createdAt: r.created_at,
    ...parseMeta(r.status),
  };
}

// Prop-firm preset + rule limits ride in the existing nullable `status` text column as JSON, so no schema change is needed.
function parseMeta(raw: string | null | undefined): Pick<Account, "firm" | "stage" | "rules" | "archived"> {
  if (!raw || raw[0] !== "{") return {};
  try {
    const m = JSON.parse(raw) as Pick<Account, "firm" | "stage" | "rules" | "archived">;
    return { firm: m.firm, stage: m.stage, rules: m.rules, ...(m.archived ? { archived: true } : {}) };
  } catch {
    return {};
  }
}

function metaOf(a: Account): string | null {
  if (!a.firm && !a.rules && !a.archived) return null;
  return JSON.stringify({ firm: a.firm, stage: a.stage, rules: a.rules, archived: a.archived ? true : undefined });
}

function accountToRow(a: Account, userId: string): AccountRow {
  return {
    id: a.id,
    user_id: userId,
    name: a.name,
    balance: a.balance,
    type: a.type,
    status: metaOf(a),
    icon: a.icon ?? null,
    payouts: a.payouts ?? 0,
    created_at: a.createdAt,
  };
}

function isoToTimeInput(v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  if (/^\d{1,2}:\d{2}$/.test(v)) return v;
  const d = new Date(v);
  if (isNaN(d.getTime())) return undefined;
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** The cloud returns a UTC timestamp; the app everywhere else uses local wall-clock "YYYY-MM-DDTHH:MM". Converting here keeps
 *  day grouping, sorting and session detection identical for trades created locally and trades pulled from the cloud. */
function cloudToLocalDatetime(v: string): string {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return v; // already local format
  const d = new Date(v);
  if (isNaN(d.getTime())) return v;
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

function rowToTrade(r: TradeRow): Trade {
  return {
    id: r.id,
    datetime: cloudToLocalDatetime(r.datetime),
    ticker: r.ticker,
    direction: r.direction as Direction,
    status: r.status as TradeStatus,
    risked: Number(r.risked) || 0,
    returned: Number(r.returned) || 0,
    entryPrice: r.entry_price === null || r.entry_price === undefined ? undefined : Number(r.entry_price),
    exitPrice: r.exit_price === null || r.exit_price === undefined ? undefined : Number(r.exit_price),
    quantity: r.quantity === null || r.quantity === undefined ? undefined : Number(r.quantity),
    notes: r.notes ?? undefined,
    emotion: (r.emotion as Trade["emotion"]) ?? undefined,
    chartImage: r.chart_image ?? undefined,
    chartImages: r.chart_images && r.chart_images.length > 0 ? r.chart_images : undefined,
    chartUrl: r.chart_url ?? undefined,
    entryTime: isoToTimeInput(r.entry_time),
    exitTime: isoToTimeInput(r.exit_time),

    session: (r.session as TradeSession) ?? undefined,
    psychTags: r.psych_tags ?? undefined,
    confluences: (r.confluences as Trade["confluences"]) ?? undefined,
    accountId: r.account_id ?? undefined,
    narrativeCorrect: r.narrative_correct ?? undefined,
    news: r.news ?? undefined,
    copyOf: r.copy_of ?? undefined,
  };
}


function combineDateAndTime(baseIso: string, timeStr?: string): string | null {
  if (!timeStr) return null;
  // Already a full ISO/timestamp — pass through.
  if (/\d{4}-\d{2}-\d{2}T/.test(timeStr)) {
    const d = new Date(timeStr);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }
  const m = /^(\d{1,2}):(\d{2})/.exec(timeStr);
  if (!m) return null;
  const base = new Date(baseIso);
  if (isNaN(base.getTime())) return null;
  base.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
  return base.toISOString();
}

function cleanAccountId(id: string | undefined): string | null {
  return typeof id === "string" && id.trim().length > 0 ? id : null;
}

function ensureActiveAccount(accounts: Account[]) {
  const current = nsGet("ts-accounts-active-v1");
  if (accounts.length === 0) {
    nsSet("ts-accounts-active-v1", "");
    return;
  }
  // "__all__" is the virtual Overall Performance scope — keep it selected.
  if (current === ALL_ACCOUNTS_ID) return;
  if (!current || !accounts.some((a) => a.id === current)) {
    nsSet("ts-accounts-active-v1", accounts[0].id);
  }
}

function tradeToRow(t: Trade, userId: string): Omit<TradeRow, "created_at"> {
  const datetimeIso = (() => {
    const d = new Date(t.datetime);
    return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  })();
  return {
    id: t.id,
    user_id: userId,
    account_id: cleanAccountId(t.accountId),
    ticker: t.ticker,
    direction: t.direction,
    status: t.status,
    session: t.session ?? null,
    datetime: datetimeIso,
    entry_time: combineDateAndTime(datetimeIso, t.entryTime),
    exit_time: combineDateAndTime(datetimeIso, t.exitTime),

    quantity: t.quantity ?? null,
    entry_price: t.entryPrice ?? null,
    exit_price: t.exitPrice ?? null,
    risked: t.risked,
    returned: t.returned,
    emotion: t.emotion ?? null,
    psych_tags: t.psychTags ?? null,
    confluences: (t.confluences as string[] | undefined) ?? null,
    notes: t.notes ?? null,
    chart_url: t.chartUrl ?? null,
    chart_image: t.chartImage ?? (t.chartImages?.[0] ?? null),
    chart_images: t.chartImages ?? (t.chartImage ? [t.chartImage] : []),
    narrative_correct: t.narrativeCorrect ?? null,
    news: t.news ?? null,
    copy_of: t.copyOf ?? null,
  };
}


async function resolveUserId(): Promise<string | null> {
  if (currentUserId) return currentUserId;
  try {
    const user = await localUser();
    if (user?.id) {
      currentUserId = user.id;
      return currentUserId;
    }
  } catch {
    /* ignore */
  }
  return null;
}

// ---------------------------------------------------------------------------
// Change tracking, so every save only uploads what actually changed.
//
// The old push re-uploaded EVERY trade (including every base64 screenshot) on
// each save. That request grew huge, hit timeouts and failed, and the next
// refetch then replaced the local list with the cloud copy, so the freshly
// saved trade or screenshot appeared to vanish.
// ---------------------------------------------------------------------------

/** Last confirmed column values (screenshots excluded) per trade id. */
const syncedFields = new Map<string, string>();
/** Last confirmed screenshot fingerprint per trade id. */
const syncedImages = new Map<string, string>();

function imgFp(chartImage?: string, chartImages?: string[]): string {
  const list = chartImages && chartImages.length > 0 ? chartImages : chartImage ? [chartImage] : [];
  return list.map((s) => `${s.length}:${s.slice(0, 24)}:${s.slice(-24)}`).join("|");
}

function fieldsSig(row: Omit<TradeRow, "created_at">): string {
  const { chart_image: _ci, chart_images: _cis, ...rest } = row;
  return JSON.stringify(rest);
}

function recordCloudTrades(models: Trade[], userId: string) {
  for (const t of models) syncedFields.set(t.id, fieldsSig(tradeToRow(t, userId)));
}

// Trades saved locally whose cloud write is still running, failed, or so recent
// that a refetch snapshot cannot be trusted yet. Refetches merge these back in,
// so a just-saved trade never flickers away or gets replaced by a stale copy.
const pendingTrades = new Map<string, { trade: Trade; confirmedAt: number | null }>();
const PENDING_GRACE_MS = 30_000;

function mergePending(cloud: Trade[]): Trade[] {
  const now = Date.now();
  for (const [id, p] of pendingTrades) {
    if (p.confirmedAt !== null && now - p.confirmedAt > PENDING_GRACE_MS) pendingTrades.delete(id);
  }
  if (pendingTrades.size === 0) return cloud;
  const seen = new Set<string>();
  const merged = cloud.map((c) => {
    const p = pendingTrades.get(c.id);
    if (!p) return c;
    seen.add(c.id);
    return p.trade;
  });
  for (const [id, p] of pendingTrades) {
    if (!seen.has(id) && !deletedTradeIds.has(id)) merged.push(p.trade);
  }
  return merged;
}

/** Newest trades first, so the screenshots people look at first load first. */
function newestFirst(ids: Set<string>, trades: Trade[]): string[] {
  const when = new Map(trades.map((t) => [t.id, t.datetime]));
  return [...ids].sort((a, b) => (when.get(b) ?? "").localeCompare(when.get(a) ?? ""));
}

/**
 * Ids of trades that have screenshots in the cloud. Cheap: only ids come back,
 * never the base64 payloads.
 */
// id -> updated_at of trades that have screenshots (used as the cache stamp).
let imageStamps = new Map<string, string>();

async function fetchImageFlags(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("trades")
    .select("id,updated_at")
    .eq("user_id", userId)
    .not("chart_image", "is", null);
  if (error) return new Set();
  imageStamps = new Map((data ?? []).map((r) => [r.id as string, String(r.updated_at)]));
  return new Set(imageStamps.keys());
}

function markImageFlags(trades: Trade[], ids: Set<string>): Trade[] {
  if (ids.size === 0) return trades;
  return trades.map((t) =>
    ids.has(t.id) && !t.chartImage && !(t.chartImages?.length ?? 0)
      ? { ...t, hasImages: true }
      : t,
  );
}

/** Screenshots that are in memory AND completely loaded. A set with a failed photo is read again. */
function loadedImages(tradeId: string): TradeImageSet | undefined {
  const imgs = getTradeImages(tradeId);
  return imgs && !hasUnresolved(imgs) ? imgs : undefined;
}

/**
 * A row's photos as the app uses them: Storage references (`sb:…`) become `data:` strings, old inline photos pass through.
 * A photo that cannot be read stays in its place as the reference itself.
 */
async function imagesFromRow(row: { chart_image: string | null; chart_images: string[] | null }): Promise<TradeImageSet> {
  const list = row.chart_images && row.chart_images.length > 0 ? await resolveImages(row.chart_images) : [];
  const first = list[0] ?? (row.chart_image ? (await resolveImage(row.chart_image)) || row.chart_image : undefined);
  return { chartImage: first || undefined, chartImages: list.length > 0 ? list : undefined, imageKeys: storedList(row).map(photoKey) };
}

/** The screenshot list the database holds for a trade right now. Empty for a trade it does not have yet. Throws if unreadable. */
async function readStoredList(tradeId: string): Promise<string[]> {
  const { data, error } = await supabase.from("trades").select("chart_image,chart_images").eq("id", tradeId).maybeSingle();
  if (error) throw error;
  return data ? storedList(data as { chart_image: string | null; chart_images: string[] | null }) : [];
}

/** Cache entries written before references were protected may be missing photos, so they are not trusted any more. */
const cacheStamp = (tradeId: string) => {
  const s = imageStamps.get(tradeId);
  return s ? `v2:${s}` : undefined;
};

/**
 * Download the screenshots for a single trade. Cached in memory for the rest of
 * the session so reopening a trade doesn't refetch.
 */
export async function fetchTradeImages(tradeId: string): Promise<TradeImageSet> {
  const cached = loadedImages(tradeId);
  if (cached) return cached;
  const { data, error } = await supabase
    .from("trades")
    .select("chart_image,chart_images")
    .eq("id", tradeId)
    .maybeSingle();
  if (error || !data) return getTradeImages(tradeId) ?? {};
  const row = data as { chart_image: string | null; chart_images: string[] | null };
  const imgs = await imagesFromRow(row);
  setTradeImages(tradeId, imgs);
  syncedImages.set(tradeId, imgFp(imgs.chartImage, imgs.chartImages));
  return imgs;
}

// Background screenshot hydration.
// The list query intentionally omits the base64 image columns (they used to
// trip the 8s statement timeout). Consumers still read trade.chartImage(s)
// directly, so once the fast list has rendered we pull the screenshots in small
// batches and re-attach them to the cache. Small batches keep every request far
// away from the statement timeout.
let hydrationToken = 0;
const IMAGE_BATCH = 3;
// Several small requests in flight at once: each stays far from the statement
// timeout, but the whole set finishes much sooner than one-by-one.
const IMAGE_CONCURRENCY = 8;

async function hydrateImagesInBackground(ids: string[]) {
  if (typeof window === "undefined" || ids.length === 0) return;
  const token = ++hydrationToken;
  let pending = ids.filter((id) => !loadedImages(id));
  // Serve unchanged screenshots from the device instead of the database.
  const stored = await readStoredImages(pending);
  if (token !== hydrationToken) return;
  let restored = 0;
  pending = pending.filter((id) => {
    const e = stored.get(id);
    if (!e || e.stamp !== cacheStamp(id) || !e.stored || hasUnresolved(e.imgs)) return true;
    setTradeImages(id, { ...e.imgs, imageKeys: e.stored });
    syncedImages.set(id, imgFp(e.imgs.chartImage, e.imgs.chartImages));
    restored++;
    return false;
  });
  if (restored > 0) {
    const cached = readCachedTrades();
    if (cached) cacheTrades(hydrateTradeImages(cached));
    window.dispatchEvent(new Event("ts-trades-change"));
  }
  const batches: string[][] = [];
  for (let i = 0; i < pending.length; i += IMAGE_BATCH) batches.push(pending.slice(i, i + IMAGE_BATCH));

  let next = 0;
  async function worker() {
    while (next < batches.length) {
      if (token !== hydrationToken) return;
      const batch = batches[next++];
      const { data, error } = await supabase
        .from("trades")
        .select("id,chart_image,chart_images")
        .in("id", batch);
      if (error) {
        console.error("hydrate trade images", error);
        continue; // keep going: one slow batch must not block every other photo
      }
      for (const row of (data ?? []) as {
        id: string;
        chart_image: string | null;
        chart_images: string[] | null;
      }[]) {
        const imgs = await imagesFromRow(row);
        const values = storedList(row);
        setTradeImages(row.id, imgs);
        const stamp = cacheStamp(row.id);
        // only a complete set is kept on the device; an incomplete one is read again next time
        if (stamp && !hasUnresolved(imgs)) {
          void writeStoredImages([{ id: row.id, stamp, imgs, stored: values.map(photoKey) }]);
        }
        // Already in the cloud: a later save must not upload these again.
        syncedImages.set(row.id, imgFp(imgs.chartImage, imgs.chartImages));
      }
      if (token !== hydrationToken) return;
      const cached = readCachedTrades();
      if (cached) cacheTrades(hydrateTradeImages(cached));
      window.dispatchEvent(new Event("ts-trades-change"));
    }
  }
  await Promise.all(Array.from({ length: Math.min(IMAGE_CONCURRENCY, batches.length) }, worker));
}

/** Pull all cloud data for the user into the local cache. Cloud is authoritative. */
export async function pullFromCloud(userId: string) {
  if (typeof window === "undefined") return;
  currentUserId = userId;
  try {
    const [accRes, trRes] = await Promise.all([
      supabase.from("accounts").select("*").eq("user_id", userId),
      supabase.from("trades").select(TRADE_LIST_COLUMNS).eq("user_id", userId),
    ]);

    if (accRes.error) {
      console.error("pull accounts", accRes.error);
      toast.error("Couldn't load accounts from cloud");
    }
    if (trRes.error) {
      console.error("pull trades", trRes.error);
      toast.error("Couldn't load trades from cloud");
    }

    const cloudAccounts = filterTombstoned(((accRes.data ?? []) as AccountRow[]), deletedAccountIds);
    const cloudTrades = filterTombstoned(((trRes.data ?? []) as TradeRow[]), deletedTradeIds);

    const localAccounts: Account[] = (() => {
      try { return JSON.parse(nsGet(ACC_KEY) || "[]"); } catch { return []; }
    })();
    const localTrades: Trade[] = (() => {
      try { return JSON.parse(nsGet(TRADES_KEY) || "[]"); } catch { return []; }
    })();

    const cloudAccountModels = cloudAccounts.map(rowToAccount);
    const cloudAccountIds = new Set(cloudAccountModels.map((a) => a.id));

    // One-time backfill only when the cloud is COMPLETELY empty. Otherwise a
    // stale local cache (from another device or a previous delete) would push
    // ghost accounts back into the cloud and duplicate rows forever.
    const shouldBackfill = cloudAccountModels.length === 0 && localAccounts.length > 0;
    const localOnlyAccounts = shouldBackfill
      ? localAccounts.filter((a) => a?.id && !cloudAccountIds.has(a.id))
      : [];
    if (localOnlyAccounts.length > 0) {
      const { error } = await supabase
        .from("accounts")
        .upsert(localOnlyAccounts.map((a) => accountToRow(a, userId)));
      if (error) console.error("backfill accounts", error);
    }
    const accounts = [...localOnlyAccounts, ...cloudAccountModels];
    prevAccountIds = new Set(accounts.map((a) => a.id));
    nsSet(ACC_KEY, JSON.stringify(accounts));
    ensureActiveAccount(accounts);

    const cloudTradeModels = cloudTrades.map(rowToTrade);
    const cloudTradeIds = new Set(cloudTradeModels.map((t) => t.id));
    const validAccountIds = new Set(accounts.map((a) => a.id));
    const activeScope = nsGet("ts-accounts-active-v1");
    const fallbackAccountId =
      (activeScope && activeScope !== ALL_ACCOUNTS_ID ? activeScope : "") || accounts[0]?.id;
    const shouldBackfillTrades = cloudTradeModels.length === 0 && localTrades.length > 0;
    const localOnlyTrades = shouldBackfillTrades
      ? localTrades
          .filter((t) => t?.id && !cloudTradeIds.has(t.id))
          .map((t) => {
            const accountId = t.accountId && validAccountIds.has(t.accountId)
              ? t.accountId
              : fallbackAccountId;
            return accountId ? { ...t, accountId } : t;
          })
      : [];
    if (localOnlyTrades.length > 0) {
      const { error } = await supabase
        .from("trades")
        .upsert(localOnlyTrades.map((t) => tradeToRow(t, userId)));
      if (error) console.error("backfill trades", error);
    }
    const imageIds = await fetchImageFlags(userId);
    recordCloudTrades(cloudTradeModels, userId);
    const trades = mergePending(markImageFlags([...localOnlyTrades, ...cloudTradeModels], imageIds));
    prevTradeIds = new Set(trades.map((t) => t.id));
    cacheTrades(hydrateTradeImages(trades));
    void hydrateImagesInBackground(newestFirst(imageIds, trades));

    setupRealtime(userId);
    setupFocusRefetch();
    setTimeout(() => void runCleanup(), 20_000); // well after loading; does nothing when the queue is empty
  } finally {
    window.dispatchEvent(new Event("ts-trades-change"));
    window.dispatchEvent(new Event("ts-accounts-change"));
  }
}

/** Silent re-pull (no toasts on empty, no backfill). Used by realtime + focus. */
async function refetchSilent(userId: string) {
  try {
    const [accRes, trRes] = await Promise.all([
      supabase.from("accounts").select("*").eq("user_id", userId),
      supabase.from("trades").select(TRADE_LIST_COLUMNS).eq("user_id", userId),
    ]);
    if (!accRes.error) {
      const accts = filterTombstoned(((accRes.data ?? []) as AccountRow[]), deletedAccountIds).map(rowToAccount);
      prevAccountIds = new Set(accts.map((a) => a.id));
      nsSet(ACC_KEY, JSON.stringify(accts));
      ensureActiveAccount(accts);
    }
    if (!trRes.error) {
      const imageIds = await fetchImageFlags(userId);
      const cloudModels = filterTombstoned(((trRes.data ?? []) as unknown as TradeRow[]), deletedTradeIds).map(rowToTrade);
      recordCloudTrades(cloudModels, userId);
      const trades = mergePending(markImageFlags(cloudModels, imageIds));
      prevTradeIds = new Set(trades.map((t) => t.id));
      cacheTrades(hydrateTradeImages(trades));
      void hydrateImagesInBackground(newestFirst(imageIds, trades));
    }
    window.dispatchEvent(new Event("ts-trades-change"));
    window.dispatchEvent(new Event("ts-accounts-change"));
  } catch (e) {
    console.error("refetch failed", e);
  }
}

function setupRealtime(userId: string) {
  try { realtimeChannel?.unsubscribe(); } catch { /* ignore */ }
  realtimeChannel = supabase
    .channel(`ts-sync-${userId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "trades", filter: `user_id=eq.${userId}` },
      () => { void refetchSilent(userId); })
    .on("postgres_changes", { event: "*", schema: "public", table: "accounts", filter: `user_id=eq.${userId}` },
      () => { void refetchSilent(userId); })
    .subscribe();
}

function setupFocusRefetch() {
  if (focusListener) return;
  focusListener = () => {
    if (document.visibilityState === "visible" && currentUserId) {
      void refetchSilent(currentUserId);
    }
  };
  document.addEventListener("visibilitychange", focusListener);
  window.addEventListener("focus", focusListener);
}

export function clearCloudState() {
  currentUserId = null;
  prevAccountIds = new Set();
  prevTradeIds = new Set();
  try { realtimeChannel?.unsubscribe(); } catch { /* ignore */ }
  realtimeChannel = null;
  if (focusListener) {
    document.removeEventListener("visibilitychange", focusListener);
    window.removeEventListener("focus", focusListener);
    focusListener = null;
  }
}

/** Push accounts to cloud. Diffs against previous snapshot. Awaits + toasts on error. */
export async function pushAccounts(list: Account[]) {
  const userId = await resolveUserId();
  if (!userId) return;
  const nextIds = new Set(list.map((a) => a.id));
  const toDelete = [...prevAccountIds].filter((id) => !nextIds.has(id));
  if (toDelete.length > 0) markDeleted(deletedAccountIds, toDelete);
  prevAccountIds = nextIds;
  try {
    if (list.length > 0) {
      const { error } = await supabase
        .from("accounts")
        .upsert(list.map((a) => accountToRow(a, userId)));
      if (error) { console.error("push accounts upsert", error); toast.error(`Cloud save failed: ${error.message}`); }
    }
    if (toDelete.length > 0) {
      // Detach trades first so deleting an account cannot leave broken foreign
      // keys or race with a later trade save.
      const { error: detachErr } = await supabase
        .from("trades")
        .update({ account_id: null })
        .eq("user_id", userId)
        .in("account_id", toDelete);
      if (detachErr) console.error("detach trades from deleted accounts", detachErr);

      const { error } = await supabase.from("accounts").delete().in("id", toDelete);
      if (error) { console.error("push accounts delete", error); toast.error(`Cloud delete failed: ${error.message}`); }
    }
  } catch (e) {
    console.error("push accounts failed", e);
    toast.error("Couldn't sync accounts to cloud");
  }
}

/** After photos were put back into a saved trade, load the full list and show it. */
async function showRestored(trade: Trade) {
  forgetTradeImages(trade.id);
  const imgs = await fetchTradeImages(trade.id);
  if (!imgs.chartImage && !imgs.chartImages?.length) return;
  const next = { ...trade, ...imgs, hasImages: undefined };
  pendingTrades.set(trade.id, { trade: next, confirmedAt: Date.now() });
  const cached = readCachedTrades();
  if (cached) cacheTrades(cached.map((t) => (t.id === trade.id ? { ...t, ...imgs } : t)));
  window.dispatchEvent(new Event("ts-trades-change"));
}

/** The stored screenshots of trades about to be deleted. A failed read only means their files are not cleaned up now. */
async function screenshotsOf(ids: string[]): Promise<string[]> {
  const refs: string[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const { data, error } = await supabase.from("trades").select("chart_image,chart_images").in("id", ids.slice(i, i + 50));
    if (error) console.error("read screenshots before delete", error);
    for (const row of (data ?? []) as { chart_image: string | null; chart_images: string[] | null }[]) refs.push(...storedList(row));
  }
  return refs;
}

/**
 * Push trades to cloud. Only trades that actually changed are uploaded (and
 * screenshots only when they changed), so a save is a tiny request instead of
 * re-sending the whole journal. Unsaved/failed trades stay in `pendingTrades`,
 * so a refetch can never wipe a trade or photo that is still being saved.
 */
export async function pushTrades(list: Trade[]) {
  const userId = await resolveUserId();
  if (!userId) return;
  const nextIds = new Set(list.map((t) => t.id));
  const toDelete = [...prevTradeIds].filter((id) => !nextIds.has(id));
  if (toDelete.length > 0) {
    markDeleted(deletedTradeIds, toDelete);
    for (const id of toDelete) {
      pendingTrades.delete(id);
      syncedFields.delete(id);
      syncedImages.delete(id);
    }
  }
  prevTradeIds = nextIds;

  // 1) Work out what changed, and protect it from refetches right away.
  type Change = { trade: Trade; row: Omit<TradeRow, "created_at">; sig: string; writeImages: boolean; fp: string };
  const changes: Change[] = [];
  for (const t of list) {
    const row = tradeToRow(t, userId);
    const sig = fieldsSig(row);
    const hasLocalImages = !!row.chart_image || (row.chart_images?.length ?? 0) > 0;
    // an empty list (not a missing one) means the user removed every screenshot
    const cleared = !hasLocalImages && Array.isArray(t.chartImages) && t.chartImages.length === 0;
    const fp = hasLocalImages ? imgFp(t.chartImage, t.chartImages) : cleared ? "cleared" : "";
    const fieldsChanged = syncedFields.get(t.id) !== sig;
    const imagesChanged = (hasLocalImages || cleared) && syncedImages.get(t.id) !== fp;
    if (fieldsChanged || imagesChanged) {
      changes.push({ trade: t, row, sig, writeImages: imagesChanged, fp });
      pendingTrades.set(t.id, { trade: t, confirmedAt: null });
    }
  }
  if (changes.length === 0 && toDelete.length === 0) return;

  try {
    if (changes.length > 0) {
      const localAccounts: Account[] = (() => {
        try { return JSON.parse(nsGet(ACC_KEY) || "[]"); } catch { return []; }
      })();
      const localAccountIds = new Set(localAccounts.map((a) => a.id));

      // Ensure every still-local referenced account exists in the cloud first;
      // otherwise the FK constraint (trades_account_id_fkey) blows up on insert.
      // Deleted local accounts are intentionally not resurrected.
      const referencedAccountIds = new Set(
        changes
          .map((c) => c.trade.accountId)
          .filter((v): v is string => typeof v === "string" && v.length > 0 && localAccountIds.has(v)),
      );
      if (referencedAccountIds.size > 0) {
        try {
          const missing = localAccounts.filter((a) => referencedAccountIds.has(a.id));
          if (missing.length > 0) {
            const { error: accErr } = await supabase
              .from("accounts")
              .upsert(missing.map((a) => accountToRow(a, userId)));
            if (accErr) console.error("pre-push accounts upsert", accErr);
            else missing.forEach((a) => prevAccountIds.add(a.id));
          }
        } catch (e) {
          console.error("pre-push accounts failed", e);
        }
      }

      // Drop account_id references that still don't exist in the cloud so the
      // trade insert doesn't fail on the FK.
      const { data: existingAccts } = await supabase
        .from("accounts")
        .select("id")
        .eq("user_id", userId);
      // A valid trade account must exist BOTH locally and in the cloud. This
      // kills the account-delete race where a just-deleted account is still
      // visible for a moment in the cloud and then causes an FK failure.
      const validAccountIds = new Set(
        (existingAccts ?? [])
          .map((r) => r.id as string)
          .filter((id) => localAccountIds.has(id)),
      );
      for (const c of changes) {
        if (c.row.account_id && !validAccountIds.has(c.row.account_id)) c.row.account_id = null;
      }

      // Screenshot columns are only written for trades whose screenshots changed.
      // Omitting them keeps the cloud copy intact (an upsert only writes the
      // columns it includes), which also protects trades whose local copy had
      // its inline images stripped by the browser quota.
      const withImages = changes.filter((c) => c.writeImages);
      const withoutImages = changes.filter((c) => !c.writeImages);

      // One trade per request when screenshots are attached: keeps every request
      // small enough to finish, and a single failure can't take the others down.
      const groups: Change[][] = [
        ...withImages.map((c) => [c]),
        ...(withoutImages.length ? [withoutImages] : []),
      ];
      for (const group of groups) {
        // Photos go to Storage first; the row then keeps only their short references.
        let payload: object[];
        // stored photos the user's copy never had, put back into the list (a screenshot group holds one trade)
        let restored = false;
        // stored photos the user removed in this save
        let dropped: string[] = [];
        // what the user's copy holds once it is uploaded
        let held: string[] = [];
        try {
          payload = await Promise.all(
            group.map(async (c) => {
              if (!c.writeImages) return (({ chart_image: _a, chart_images: _b, ...rest }) => rest)(c.row);
              const next = await externalizeList(userId, storedList(c.row));
              const before = await readStoredList(c.trade.id);
              const list = mergeStored(next, before, new Set(c.trade.imageKeys ?? []));
              held = next.map(photoKey);
              restored = list.length > next.length;
              dropped = before.filter((v) => !list.includes(v));
              return { ...c.row, chart_image: list[0] ?? null, chart_images: list };
            }),
          );
        } catch (e) {
          // not knowing what is stored, writing the list could drop photos: keep it pending and try again on the next save
          console.error("push trades: could not read the stored screenshots", e);
          toast.error("Couldn't save the screenshots yet. They will be retried on the next save.");
          continue;
        }
        // queued before the row changes; the server keeps any file that is still used
        await queueCleanup(dropped);
        const { error } = await supabase.from("trades").upsert(payload as never);
        if (error) {
          console.error("push trades upsert", error);
          toast.error(`Cloud save failed: ${error.message}`);
          continue; // stays in pendingTrades, retried on the next save
        }
        const now = Date.now();
        for (const c of group) {
          syncedFields.set(c.trade.id, c.sig);
          if (c.writeImages) {
            syncedImages.set(c.trade.id, c.fp);
            // this very copy now has these stored screenshots, so removing one of them later is a real removal
            c.trade.imageKeys = held;
            // Keep the screenshots in memory so they never blink out after a refetch.
            setTradeImages(c.trade.id, { chartImage: c.trade.chartImage, chartImages: c.trade.chartImages, imageKeys: held });
          }
          pendingTrades.set(c.trade.id, { trade: c.trade, confirmedAt: now });
        }
        if (restored) await showRestored(group[0].trade);
      }
    }

    if (toDelete.length > 0) {
      await queueCleanup(await screenshotsOf(toDelete));
      const { error } = await supabase.from("trades").delete().in("id", toDelete);
      if (error) { console.error("push trades delete", error); toast.error(`Cloud delete failed: ${error.message}`); }
    }
  } catch (e) {
    console.error("push trades failed", e);
    toast.error("Couldn't sync trades to cloud");
  }
}
