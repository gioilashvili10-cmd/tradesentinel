const COACH_KEY = "ts:coachLogTrade";

/** Arm the one-time "Log Trade" coach mark on the dashboard. */
export function armLogTradeCoach() {
  try {
    sessionStorage.setItem(COACH_KEY, "1");
  } catch {}
}

export function consumeLogTradeCoach(): boolean {
  try {
    if (sessionStorage.getItem(COACH_KEY) !== "1") return false;
    sessionStorage.removeItem(COACH_KEY);
    return true;
  } catch {
    return false;
  }
}
