import { nsGet, nsSet } from "./storage";
import { pushAccounts, pushTrades } from "./cloudSync";
import { cacheTrades } from "./trade-cache";
import type { Trade } from "./trades";
import type { AccountRules } from "./prop-firms";

export type AccountType = "Live" | "Funded" | "Evaluation" | "Demo";

export interface Account {
  id: string;
  name: string;
  /** Starting / deposited capital. */
  balance: number;
  type: AccountType;
  icon?: string;
  createdAt: string;
  /** Cumulative withdrawn profit (payouts). Reduces live equity. */
  payouts?: number;
  /** Prop-firm id (see prop-firms.ts) when the account was made from a preset. */
  firm?: string;
  /** Which market a prop account trades, for firms that run both a futures and a CFD arm. */
  market?: "Futures" | "Forex / CFD";
  /** Evaluation / Funded stage for prop accounts. */
  stage?: "Evaluation" | "Funded";
  /** Rule limits tracked on the dashboard (profit target, MLL, DLL). */
  rules?: AccountRules;
  /** Tucked away: hidden from the account switcher and the trade form, kept (with its trades) under Settings → Archives. */
  archived?: boolean;
}

/** Live equity for an account: starting balance + net P&L − payouts. */
export function accountEquity(account: Account, netPnL: number): number {
  return account.balance + netPnL - (account.payouts ?? 0);
}

/** Virtual, undeletable account representing every account combined. */
export const ALL_ACCOUNTS_ID = "__all__";

export function isAllAccounts(id: string | null | undefined): boolean {
  return id === ALL_ACCOUNTS_ID;
}

/** Synthetic account aggregating starting capital and payouts across all accounts. */
export function overallAccount(list: Account[] = loadAccounts()): Account {
  return {
    id: ALL_ACCOUNTS_ID,
    name: "Overall Performance",
    balance: list.reduce((s, a) => s + (a.balance || 0), 0),
    payouts: list.reduce((s, a) => s + (a.payouts ?? 0), 0),
    type: "Live",
    icon: "🌐",
    createdAt: list.reduce(
      (min, a) => (a.createdAt && a.createdAt < min ? a.createdAt : min),
      new Date().toISOString(),
    ),
  };
}

const KEY = "ts-accounts-v1";
const ACTIVE_KEY = "ts-accounts-active-v1";
const TRADES_KEY = "trading-journal-trades-v1";
const EVT = "ts-accounts-change";
const TRADES_EVT = "ts-trades-change";

export function loadAccounts(): Account[] {
  try {
    const raw = JSON.parse(nsGet(KEY) || "[]") as Account[];
    // De-dupe by id only. Users can legitimately have multiple accounts with
    // the same or similar names (e.g. duplicate prop firm accounts).
    const byId = new Map<string, Account>();
    for (const a of raw) {
      if (!a || !a.id) continue;
      byId.set(a.id, a);
    }
    return Array.from(byId.values());
  } catch {
    return [];
  }
}


export function saveAccounts(list: Account[]) {
  nsSet(KEY, JSON.stringify(list));
  pushAccounts(list);
  window.dispatchEvent(new Event(EVT));
}

/** Patch a single account (name, balance, type, icon, payouts) and sync. */
export function updateAccount(id: string, patch: Partial<Omit<Account, "id" | "createdAt">>) {
  const list = loadAccounts().map((a) => (a.id === id ? { ...a, ...patch } : a));
  saveAccounts(list);
}

/** Record a payout/withdrawal on an account. Pass a negative amount to undo. */
export function recordPayout(id: string, amount: number) {
  const acc = loadAccounts().find((a) => a.id === id);
  if (!acc) return;
  updateAccount(id, { payouts: Math.max(0, (acc.payouts ?? 0) + amount) });
}


export function getActiveAccountId(): string | null {
  const id = nsGet(ACTIVE_KEY);
  const accounts = loadAccounts();
  if (isAllAccounts(id)) return ALL_ACCOUNTS_ID;
  if (id && id.trim() && accounts.some((a) => a.id === id && !a.archived)) return id;
  return (accounts.find((a) => !a.archived) ?? accounts[0])?.id ?? null;
}

export function setActiveAccountId(id: string | null) {
  if (id) nsSet(ACTIVE_KEY, id);
  else nsSet(ACTIVE_KEY, "");
  window.dispatchEvent(new Event(EVT));
}

/**
 * The account a newly logged trade should belong to. The virtual "Overall
 * Performance" scope cannot own trades, so fall back to a real account.
 */
export function getLoggingAccountId(): string {
  const active = getActiveAccountId();
  if (active && !isAllAccounts(active)) return active;
  const all = loadAccounts();
  return (all.find((a) => !a.archived) ?? all[0])?.id ?? ensureDefaultAccount().id;
}

/** Move an account out of the way. Its trades stay in the journal and in Overall Performance. */
export function archiveAccount(id: string) {
  if (isAllAccounts(id)) return;
  const was = nsGet(ACTIVE_KEY) === id;
  const list = loadAccounts().map((a) => (a.id === id ? { ...a, archived: true } : a));
  saveAccounts(list);
  if (was) setActiveAccountId(list.find((a) => !a.archived)?.id ?? null);
}

export function restoreAccount(id: string) {
  updateAccount(id, { archived: false });
}

export function deleteAccount(id: string) {
  if (isAllAccounts(id)) return;
  const list = loadAccounts().filter((a) => a.id !== id);

  // Remove the account locally first so trade sync cannot resurrect it while
  // cleaning stale account references.
  nsSet(KEY, JSON.stringify(list));
  if (getActiveAccountId() === id) {
    setActiveAccountId(list[0]?.id ?? null);
  }

  // Detach, don't delete, trades that belonged to this account. This prevents
  // stale account_id values from breaking cloud saves after an account removal.
  try {
    const trades = JSON.parse(nsGet(TRADES_KEY) || "[]") as Trade[];
    const cleaned = trades.map((t) => (t.accountId === id ? { ...t, accountId: undefined } : t));
    // Route through cacheTrades so the in-memory mirror stays in sync and
    // every stats view updates instantly.
    cacheTrades(cleaned);
    pushTrades(cleaned);
    window.dispatchEvent(new Event(TRADES_EVT));
  } catch {
    /* ignore malformed legacy cache */
  }

  pushAccounts(list);
  window.dispatchEvent(new Event(EVT));
}

export function ensureDefaultAccount(): Account {
  let list = loadAccounts();
  if (list.length === 0) {
    const def: Account = {
      id: crypto.randomUUID(),
      name: "Main Account",
      balance: 10000,
      type: "Demo",
      icon: "💼",
      createdAt: new Date().toISOString(),
    };
    list = [def];
    saveAccounts(list);
    setActiveAccountId(def.id);
    return def;
  }
  if (!getActiveAccountId()) setActiveAccountId(list[0].id);
  return list.find((a) => a.id === getActiveAccountId()) ?? list[0];
}

export function onAccountsChange(handler: () => void): () => void {
  window.addEventListener(EVT, handler);
  return () => window.removeEventListener(EVT, handler);
}

export const ACCOUNT_TYPE_STYLES: Record<AccountType, string> = {
  Live: "border-primary/40 bg-primary/12 text-primary",
  Funded: "border-primary/40 bg-primary/12 text-primary",
  Evaluation: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  Demo: "border-border/30 bg-muted/10 text-muted-foreground",
};
