/** Billing constants shared by the browser and the server. Payments run through Creem, or Whop until Creem's keys are set (live only). */

export type BillingEnv = "live";
export const getBillingEnvironment = (): BillingEnv => "live";

export const PRICES = {
  monthly: 29.99,
  yearly: 269.99,
} as const;

/** What the yearly plan costs per month, shown next to the price. */
export const YEARLY_PER_MONTH = Math.round((PRICES.yearly / 12) * 100) / 100;

/** The yearly plan's saving against twelve monthly payments, in whole percent. */
export const YEARLY_SAVING_PCT = Math.round((1 - PRICES.yearly / (PRICES.monthly * 12)) * 100);

/**
 * From this moment new accounts no longer get the card-less 7-day welcome trial: their 7 days start when they add a card.
 * Accounts created before it keep what they had.
 */
export const CARD_TRIAL_FROM = Date.parse("2026-11-27T07:00:00Z");
/** Most active (non-archived) trading accounts on the free plan. The database enforces the same number. */
export const FREE_ACCOUNT_LIMIT = 3;
export const CARD_TRIAL_DAYS = 7;

export const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
