import { supabase } from "@/integrations/supabase/client";

export type JournalingPreference = "manual" | "import";

const PREF_KEY = "ts:journalingPreference";
const COACH_KEY = "ts:coachLogTrade";

export function getLocalPreference(): JournalingPreference | null {
  if (typeof window === "undefined") return null;
  try {
    const v = localStorage.getItem(PREF_KEY);
    return v === "manual" || v === "import" ? v : null;
  } catch {
    return null;
  }
}

export function setLocalPreference(pref: JournalingPreference) {
  try {
    localStorage.setItem(PREF_KEY, pref);
  } catch {}
}

/** Persist the choice on the user's profile (best-effort, never blocks the UI). */
export async function saveJournalingPreference(pref: JournalingPreference) {
  setLocalPreference(pref);
  try {
    const { data } = await supabase.auth.getUser();
    const id = data.user?.id;
    if (!id) return;
    await supabase.from("profiles").update({ journaling_preference: pref }).eq("id", id);
  } catch (e) {
    console.error("Failed to save journaling preference", e);
  }
}

/** Pull the stored preference from the profile, falling back to local cache. */
export async function fetchJournalingPreference(): Promise<JournalingPreference | null> {
  try {
    const { data } = await supabase.auth.getUser();
    const id = data.user?.id;
    if (!id) return getLocalPreference();
    const { data: row } = await supabase
      .from("profiles")
      .select("journaling_preference")
      .eq("id", id)
      .maybeSingle();
    const v = row?.journaling_preference;
    if (v === "manual" || v === "import") {
      setLocalPreference(v);
      return v;
    }
  } catch {}
  return getLocalPreference();
}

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
