import type { Session } from "@/lib/auth";

/** Only accounts created after this moment get the first-run welcome. Everyone who signed up earlier is a returning user. */
export const WELCOME_FLOW_FROM = Date.parse("2026-11-25T22:00:00Z");

/** True for a brand-new sign-up that has not seen the welcome yet. Never true for people who are just logging in. */
export function isWelcomePending(s: Session | null | undefined): boolean {
  if (!s || s.welcomed || !s.createdAt) return false;
  const t = Date.parse(s.createdAt);
  return Number.isFinite(t) && t >= WELCOME_FLOW_FROM;
}
