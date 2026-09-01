// Cloud sync layer for accounts + trades.
// Supabase is the source of truth. localStorage is only a synchronous cache
// so existing loadAccounts/loadTrades APIs stay sync. Every save awaits a
// Supabase upsert/delete; failures are surfaced to the user via toast.
// A realtime channel + window-focus refetch keep every browser in sync.

import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { nsGet, nsSet } from "./storage";
import { cacheTrades, getTradeImages, hydrateTradeImages, readCachedTrades, setTradeImages } from "./trade-cache";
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
  };
}

function accountToRow(a: Account, userId: string): AccountRow {
  return {
    id: a.id,
    user_id: userId,
    name: a.name,
    balance: a.balance,
    type: a.type,
    status: null,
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

function rowToTrade(r: TradeRow): Trade {
  return {
    id: r.id,
    datetime: r.datetime,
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
    const { data } = await supabase.auth.getUser();
    if (data.user?.id) {
      currentUserId = data.user.id;
      return currentUserId;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Ids of trades that have screenshots in the cloud. Cheap: only ids come back,
 * never the base64 payloads.
 */
async function fetchImageFlags(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("trades")
    .select("id")
    .eq("user_id", userId)
    .not("chart_image", "is", null);
  if (error) return new Set();
  return new Set((data ?? []).map((r) => r.id as string));
}

function markImageFlags(trades: Trade[], ids: Set<string>): Trade[] {
  if (ids.size === 0) return trades;
  return trades.map((t) =>
    ids.has(t.id) && !t.chartImage && !(t.chartImages?.length ?? 0)
      ? { ...t, hasImages: true }
      : t,
  );
}

/**
 * Download the screenshots for a single trade. Cached in memory for the rest of
 * the session so reopening a trade doesn't refetch.
 */
export async function fetchTradeImages(
  tradeId: string,
): Promise<{ chartImage?: string; chartImages?: string[] }> {
  const cached = getTradeImages(tradeId);
  if (cached) return cached;
  const { data, error } = await supabase
    .from("trades")
    .select("chart_image,chart_images")
    .eq("id", tradeId)
    .maybeSingle();
  if (error || !data) return {};
  const row = data as { chart_image: string | null; chart_images: string[] | null };
  const imgs = {
    chartImage: row.chart_image ?? undefined,
    chartImages: row.chart_images && row.chart_images.length > 0 ? row.chart_images : undefined,
  };
  setTradeImages(tradeId, imgs);
  return imgs;
}

// Background screenshot hydration.
// The list query intentionally omits the base64 image columns (they used to
// trip the 8s statement timeout). Consumers still read trade.chartImage(s)
// directly, so once the fast list has rendered we pull the screenshots in small
// batches and re-attach them to the cache. Small batches keep every request far
// away from the statement timeout.
let hydrationToken = 0;
const IMAGE_BATCH = 4;

async function hydrateImagesInBackground(ids: string[]) {
  if (typeof window === "undefined" || ids.length === 0) return;
  const token = ++hydrationToken;
  const pending = ids.filter((id) => !getTradeImages(id));
  for (let i = 0; i < pending.length; i += IMAGE_BATCH) {
    if (token !== hydrationToken) return;
    const batch = pending.slice(i, i + IMAGE_BATCH);
    const { data, error } = await supabase
      .from("trades")
      .select("id,chart_image,chart_images")
      .in("id", batch);
    if (error) {
      console.error("hydrate trade images", error);
      return;
    }
    for (const row of (data ?? []) as {
      id: string;
      chart_image: string | null;
      chart_images: string[] | null;
    }[]) {
      setTradeImages(row.id, {
        chartImage: row.chart_image ?? undefined,
        chartImages: row.chart_images && row.chart_images.length > 0 ? row.chart_images : undefined,
      });
    }
    const cached = readCachedTrades();
    if (cached) cacheTrades(hydrateTradeImages(cached));
    window.dispatchEvent(new Event("ts-trades-change"));
  }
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
    const trades = markImageFlags([...localOnlyTrades, ...cloudTradeModels], imageIds);
    prevTradeIds = new Set(trades.map((t) => t.id));
    cacheTrades(hydrateTradeImages(trades));
    void hydrateImagesInBackground([...imageIds]);

    setupRealtime(userId);
    setupFocusRefetch();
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
      const trades = markImageFlags(
        filterTombstoned(((trRes.data ?? []) as unknown as TradeRow[]), deletedTradeIds).map(rowToTrade),
        imageIds,
      );
      prevTradeIds = new Set(trades.map((t) => t.id));
      cacheTrades(hydrateTradeImages(trades));
      void hydrateImagesInBackground([...imageIds]);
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

/** Push trades to cloud. Diffs against previous snapshot. Awaits + toasts on error. */
export async function pushTrades(list: Trade[]) {
  const userId = await resolveUserId();
  if (!userId) return;
  const nextIds = new Set(list.map((t) => t.id));
  const toDelete = [...prevTradeIds].filter((id) => !nextIds.has(id));
  if (toDelete.length > 0) markDeleted(deletedTradeIds, toDelete);
  prevTradeIds = nextIds;
  try {
    const localAccounts: Account[] = (() => {
      try { return JSON.parse(nsGet(ACC_KEY) || "[]"); } catch { return []; }
    })();
    const localAccountIds = new Set(localAccounts.map((a) => a.id));

    // Ensure every still-local referenced account exists in the cloud first;
    // otherwise the FK constraint (trades_account_id_fkey) blows up on insert.
    // Deleted local accounts are intentionally not resurrected.
    const referencedAccountIds = new Set(
      list
        .map((t) => t.accountId)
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
    const rows = list.map((t) => {
      const row = tradeToRow(t, userId);
      if (row.account_id && !validAccountIds.has(row.account_id)) {
        row.account_id = null;
      }
      return row;
    });

    // CRITICAL: the local cache strips large inline screenshots when it hits the
    // browser quota, so a locally-cached trade can look image-less even though
    // the cloud has the screenshots. Never send NULL image columns for those —
    // an upsert only writes the columns it includes, so omitting them keeps the
    // cloud copy intact. Only trades that actually carry images write them.
    const withImages = rows.filter((r) => r.chart_image || (r.chart_images?.length ?? 0) > 0);
    const withoutImages = rows
      .filter((r) => !r.chart_image && (r.chart_images?.length ?? 0) === 0)
      .map(({ chart_image: _ci, chart_images: _cis, ...rest }) => rest);

    for (const batch of [withImages, withoutImages]) {
      if (batch.length === 0) continue;
      const { error } = await supabase.from("trades").upsert(batch as never);
      if (error) { console.error("push trades upsert", error); toast.error(`Cloud save failed: ${error.message}`); }
    }

    if (toDelete.length > 0) {
      const { error } = await supabase.from("trades").delete().in("id", toDelete);
      if (error) { console.error("push trades delete", error); toast.error(`Cloud delete failed: ${error.message}`); }
    }
  } catch (e) {
    console.error("push trades failed", e);
    toast.error("Couldn't sync trades to cloud");
  }

}
