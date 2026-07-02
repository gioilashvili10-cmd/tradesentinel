import { nsGet, nsSet } from "./storage";

export type AccountType = "Live" | "Funded" | "Evaluation" | "Demo";

export interface Account {
  id: string;
  name: string;
  balance: number;
  type: AccountType;
  icon?: string;
  createdAt: string;
}

const KEY = "ts-accounts-v1";
const ACTIVE_KEY = "ts-accounts-active-v1";
const EVT = "ts-accounts-change";

export function loadAccounts(): Account[] {
  try {
    const raw = JSON.parse(nsGet(KEY) || "[]") as Account[];
    // De-dupe defensively by id, then by normalized name (last write wins) so
    // legacy state that accidentally stored the same account twice doesn't
    // render duplicate rows in the Accounts list.
    const byId = new Map<string, Account>();
    for (const a of raw) {
      if (!a || !a.id) continue;
      byId.set(a.id, a);
    }
    const byName = new Map<string, Account>();
    for (const a of byId.values()) {
      const key = (a.name || "").trim().toLowerCase();
      if (!key) {
        byName.set(a.id, a);
        continue;
      }
      byName.set(key, a);
    }
    return Array.from(byName.values());
  } catch {
    return [];
  }
}


export function saveAccounts(list: Account[]) {
  nsSet(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(EVT));
}

export function getActiveAccountId(): string | null {
  return nsGet(ACTIVE_KEY);
}

export function setActiveAccountId(id: string | null) {
  if (id) nsSet(ACTIVE_KEY, id);
  else nsSet(ACTIVE_KEY, "");
  window.dispatchEvent(new Event(EVT));
}

export function deleteAccount(id: string) {
  const list = loadAccounts().filter((a) => a.id !== id);
  saveAccounts(list);
  if (getActiveAccountId() === id) {
    setActiveAccountId(list[0]?.id ?? null);
  }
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
  Demo: "border-zinc-400/30 bg-zinc-400/10 text-zinc-300",
};
