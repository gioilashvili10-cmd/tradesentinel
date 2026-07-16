// Cloud sync layer for accounts + trades.
// The rest of the app keeps its synchronous loadAccounts/loadTrades API backed
// by localStorage. This module pulls from Supabase on sign-in into that cache
// and pushes deltas on every save.

import { supabase } from "@/integrations/supabase/client";
import { nsGet, nsSet } from "./storage";
import type { Account, AccountType } from "./accounts";
import type { Trade, Direction, TradeStatus, Session as TradeSession } from "./trades";

const ACC_KEY = "ts-accounts-v1";
const TRADES_KEY = "trading-journal-trades-v1";

let currentUserId: string | null = null;
let prevAccountIds = new Set<string>();
let prevTradeIds = new Set<string>();
let pulling = false;

type AccountRow = {
  id: string;
  user_id: string;
  name: string;
  balance: number;
  type: string;
  status: string | null;
  icon: string | null;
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
  risked: number;
  returned: number;
  emotion: string | null;
  psych_tags: string[] | null;
  confluences: string[] | null;
  notes: string | null;
  chart_url: string | null;
  chart_image: string | null;
  narrative_correct: boolean | null;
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
    created_at: a.createdAt,
  };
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
    notes: r.notes ?? undefined,
    emotion: (r.emotion as Trade["emotion"]) ?? undefined,
    chartImage: r.chart_image ?? undefined,
    chartUrl: r.chart_url ?? undefined,
    entryTime: r.entry_time ?? undefined,
    exitTime: r.exit_time ?? undefined,
    session: (r.session as TradeSession) ?? undefined,
    psychTags: r.psych_tags ?? undefined,
    confluences: (r.confluences as Trade["confluences"]) ?? undefined,
    accountId: r.account_id ?? undefined,
    narrativeCorrect: r.narrative_correct ?? undefined,
    copyOf: r.copy_of ?? undefined,
  };
}

function tradeToRow(t: Trade, userId: string): Omit<TradeRow, "created_at"> {
  return {
    id: t.id,
    user_id: userId,
    account_id: t.accountId ?? null,
    ticker: t.ticker,
    direction: t.direction,
    status: t.status,
    session: t.session ?? null,
    datetime: t.datetime,
    entry_time: t.entryTime ?? null,
    exit_time: t.exitTime ?? null,
    quantity: null,
    risked: t.risked,
    returned: t.returned,
    emotion: t.emotion ?? null,
    psych_tags: t.psychTags ?? null,
    confluences: (t.confluences as string[] | undefined) ?? null,
    notes: t.notes ?? null,
    chart_url: t.chartUrl ?? null,
    chart_image: t.chartImage ?? null,
    narrative_correct: t.narrativeCorrect ?? null,
    copy_of: t.copyOf ?? null,
  };
}

/** Pull all cloud data for the user into the local cache. Called on sign-in. */
export async function pullFromCloud(userId: string) {
  if (typeof window === "undefined") return;
  currentUserId = userId;
  pulling = true;
  try {
    const [accRes, trRes] = await Promise.all([
      supabase.from("accounts").select("*").eq("user_id", userId),
      supabase.from("trades").select("*").eq("user_id", userId),
    ]);

    const localAccounts: Account[] = (() => {
      try { return JSON.parse(nsGet(ACC_KEY) || "[]"); } catch { return []; }
    })();
    const localTrades: Trade[] = (() => {
      try { return JSON.parse(nsGet(TRADES_KEY) || "[]"); } catch { return []; }
    })();

    if (accRes.error) console.error("pull accounts", accRes.error);
    if (trRes.error) console.error("pull trades", trRes.error);

    const cloudAccounts = (accRes.data ?? []) as AccountRow[];
    const cloudTrades = (trRes.data ?? []) as TradeRow[];

    // First-time migration: if cloud is empty but we have local data, push it up.
    if (cloudAccounts.length === 0 && localAccounts.length > 0) {
      await supabase.from("accounts").upsert(localAccounts.map((a) => accountToRow(a, userId)));
      prevAccountIds = new Set(localAccounts.map((a) => a.id));
      nsSet(ACC_KEY, JSON.stringify(localAccounts));
    } else {
      const accts = cloudAccounts.map(rowToAccount);
      prevAccountIds = new Set(accts.map((a) => a.id));
      nsSet(ACC_KEY, JSON.stringify(accts));
    }

    if (cloudTrades.length === 0 && localTrades.length > 0) {
      await supabase.from("trades").upsert(localTrades.map((t) => tradeToRow(t, userId)));
      prevTradeIds = new Set(localTrades.map((t) => t.id));
      nsSet(TRADES_KEY, JSON.stringify(localTrades));
    } else {
      const trades = cloudTrades.map(rowToTrade);
      prevTradeIds = new Set(trades.map((t) => t.id));
      nsSet(TRADES_KEY, JSON.stringify(trades));
    }
  } finally {
    pulling = false;
    window.dispatchEvent(new Event("ts-trades-change"));
    window.dispatchEvent(new Event("ts-accounts-change"));
  }
}

export function clearCloudState() {
  currentUserId = null;
  prevAccountIds = new Set();
  prevTradeIds = new Set();
}

/** Push accounts to cloud after local save. Diffs against previous snapshot. */
export function pushAccounts(list: Account[]) {
  if (pulling || !currentUserId) return;
  const userId = currentUserId;
  const nextIds = new Set(list.map((a) => a.id));
  const toDelete = [...prevAccountIds].filter((id) => !nextIds.has(id));
  prevAccountIds = nextIds;
  void (async () => {
    try {
      if (list.length > 0) {
        const { error } = await supabase
          .from("accounts")
          .upsert(list.map((a) => accountToRow(a, userId)));
        if (error) console.error("push accounts upsert", error);
      }
      if (toDelete.length > 0) {
        const { error } = await supabase.from("accounts").delete().in("id", toDelete);
        if (error) console.error("push accounts delete", error);
      }
    } catch (e) {
      console.error("push accounts failed", e);
    }
  })();
}

/** Push trades to cloud after local save. Diffs against previous snapshot. */
export function pushTrades(list: Trade[]) {
  if (pulling || !currentUserId) return;
  const userId = currentUserId;
  const nextIds = new Set(list.map((t) => t.id));
  const toDelete = [...prevTradeIds].filter((id) => !nextIds.has(id));
  prevTradeIds = nextIds;
  void (async () => {
    try {
      if (list.length > 0) {
        const { error } = await supabase
          .from("trades")
          .upsert(list.map((t) => tradeToRow(t, userId)));
        if (error) console.error("push trades upsert", error);
      }
      if (toDelete.length > 0) {
        const { error } = await supabase.from("trades").delete().in("id", toDelete);
        if (error) console.error("push trades delete", error);
      }
    } catch (e) {
      console.error("push trades failed", e);
    }
  })();
}
