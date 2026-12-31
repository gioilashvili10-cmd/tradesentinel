/** Billing constants shared by the browser and the server. Payments run through Creem (live only). */

export type BillingEnv = "live";
export const getBillingEnvironment = (): BillingEnv => "live";

/** Per month. `monthly` is Realm+, the plan on sale; `elite` is Realm Elite, shown on the homepage and not sold yet. */
export const PRICES = { monthly: 29.99, elite: 49.99 } as const;

/** No longer sold. Kept so that a yearly subscription bought earlier is still counted right in the admin revenue. */
export const OLD_YEARLY_PRICE = 269.99;

/**
 * From this moment new accounts no longer get the card-less welcome trial: their free days start when they add a card (Realm+ monthly only).
 * Accounts created before it keep what they had.
 */
export const CARD_TRIAL_FROM = Date.parse("2026-11-27T07:00:00Z");
/** Most active (non-archived) trading accounts on the free plan. The database enforces the same number. */
export const FREE_ACCOUNT_LIMIT = 3;
export const CARD_TRIAL_DAYS = 14;

export const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
