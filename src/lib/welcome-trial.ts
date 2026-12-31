import { CARD_TRIAL_FROM } from "@/lib/billing";

/** Accounts created before the card trial get this many days of full Realm+ at sign-up, with no card. */
export const WELCOME_TRIAL_DAYS = 7;
/** Accounts that existed before the card-less trial launched get their 7 days from this moment. */
export const WELCOME_FROM = Date.parse("2026-11-13T00:00:00Z");

/**
 * End of the welcome trial (ms) for an account created at `createdAt`, or null when the date is unknown
 * or the account is newer than the card trial (those start the card trial when they add a card).
 */
export function welcomeTrialEndMs(createdAt: string | null | undefined): number | null {
  const t = createdAt ? new Date(createdAt).getTime() : NaN;
  if (!Number.isFinite(t) || t >= CARD_TRIAL_FROM) return null;
  return Math.max(t, WELCOME_FROM) + WELCOME_TRIAL_DAYS * 86_400_000;
}
