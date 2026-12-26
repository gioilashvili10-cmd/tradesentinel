/**
 * Bug reports and suggestions sent from the account menu. Each one is a row of the sender's own in `user_kv`
 * (its key starts with `feedback:`, which the settings sync leaves alone); the admin panel reads them all.
 */
import { supabase } from "@/integrations/supabase/client";

export type FeedbackKind = "bug" | "idea";
export const FEEDBACK_PREFIX = "feedback:";
export const FEEDBACK_MAX = 2000;

export async function sendFeedback(userId: string, kind: FeedbackKind, text: string): Promise<void> {
  const { error } = await supabase.from("user_kv").insert({
    user_id: userId,
    key: `${FEEDBACK_PREFIX}${kind}:${Date.now()}`,
    value: JSON.stringify({
      text: text.trim().slice(0, FEEDBACK_MAX),
      page: window.location.pathname,
      screen: `${window.innerWidth}×${window.innerHeight}`,
      browser: navigator.userAgent.slice(0, 200),
    }),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}
