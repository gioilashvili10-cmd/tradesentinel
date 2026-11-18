import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getSession, onAuthChange } from "@/lib/auth";

/**
 * Realtime-ish check for whether the currently signed-in user has been
 * suspended by an admin (profiles.is_banned = true). Polls periodically so
 * a ban that happens while the app is open kicks the user immediately.
 */
export function useIsBanned() {
  const [state, setState] = useState<{ ready: boolean; banned: boolean; reason: string | null }>(
    { ready: false, banned: false, reason: null },
  );

  useEffect(() => {
    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function check() {
      const s = getSession();
      if (!s?.userId) {
        if (!cancelled) setState({ ready: true, banned: false, reason: null });
        return;
      }
      const { data, error } = await supabase
        .from("profiles")
        .select("is_banned, banned_reason")
        .eq("id", s.userId)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        setState({ ready: true, banned: false, reason: null });
        return;
      }
      setState({
        ready: true,
        banned: Boolean(data?.is_banned),
        reason: data?.banned_reason ?? null,
      });
    }

    function bind() {
      const s = getSession();
      if (!s?.userId) return;
      // Safety net only (live updates below do the real work): a slow check, and only while the tab is visible.
      intervalId = setInterval(() => { if (document.visibilityState === "visible") void check(); }, 180_000);
      // Live updates when the row changes.
      channel = supabase
        .channel(`profile-ban-${s.userId}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "profiles",
            filter: `id=eq.${s.userId}`,
          },
          () => void check(),
        )
        .subscribe();
    }

    void check();
    bind();

    const off = onAuthChange(() => {
      if (channel) {
        void supabase.removeChannel(channel);
        channel = null;
      }
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
      void check();
      bind();
    });

    return () => {
      cancelled = true;
      off();
      if (intervalId) clearInterval(intervalId);
      if (channel) void supabase.removeChannel(channel);
    };
  }, []);

  return state;
}
