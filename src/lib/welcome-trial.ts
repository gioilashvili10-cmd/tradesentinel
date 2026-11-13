/** Every account gets this many days of full Pro at sign-up, with no card. */
export const WELCOME_TRIAL_DAYS = 7;
/** Accounts that existed before the card-less trial launched get their 7 days from this moment. */
export const WELCOME_FROM = Date.parse("2026-11-13T00:00:00Z");

/** End of the welcome trial (ms) for an account created at `createdAt`, or null when the date is unknown. */
export function welcomeTrialEndMs(createdAt: string | null | undefined): number | null {
  const t = createdAt ? new Date(createdAt).getTime() : NaN;
  if (!Number.isFinite(t)) return null;
  return Math.max(t, WELCOME_FROM) + WELCOME_TRIAL_DAYS * 86_400_000;
}
