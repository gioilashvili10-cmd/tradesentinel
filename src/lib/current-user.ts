// Who is signed in. `supabase.auth.getUser()` goes to the server and holds the client's queue while it waits, so several of
// them on page load ran one after another and every data request stood in line behind them (seconds of loading screen).
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/** From the saved session, without a trip to the server (the server still checks every request it receives). */
export async function localUser(): Promise<User | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user ?? null;
}

let inflight: Promise<User | null> | null = null;

/** The account as the server has it now (for settings kept on it). One request shared by everyone asking at the same
 *  time, and sent with the token in hand, which keeps it out of the queue. */
export function freshUser(): Promise<User | null> {
  return (inflight ??= (async () => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return null;
    const res = await supabase.auth.getUser(token);
    return res.data.user ?? null;
  })().finally(() => { inflight = null; }));
}
