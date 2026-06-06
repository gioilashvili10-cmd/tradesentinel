import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getSession, onAuthChange } from "@/lib/auth";

/** Returns whether the current signed-in user has the `admin` role. */
export function useIsAdmin() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      const s = getSession();
      if (!s) {
        if (!cancelled) {
          setIsAdmin(false);
          setReady(true);
        }
        return;
      }
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", s.userId)
        .eq("role", "admin")
        .maybeSingle();
      if (cancelled) return;
      setIsAdmin(!error && Boolean(data));
      setReady(true);
    }

    check();
    const off = onAuthChange(() => {
      setReady(false);
      check();
    });
    return () => {
      cancelled = true;
      off();
    };
  }, []);

  return { isAdmin, ready };
}
