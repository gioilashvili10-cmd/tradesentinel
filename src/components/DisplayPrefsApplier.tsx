import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { NUM_FONTS, clearLocalDisplayPrefs, fontForPage, loadCloudDisplayPrefs, pageKeyForPath, useDisplayPrefs } from "@/lib/display-prefs";

/** Applies the number font chosen for the current page to <html> (CSS in styles.css reads these two variables). */
export function DisplayPrefsApplier() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { prefs } = useDisplayPrefs();

  // Keep this device in step with the account: load on sign-in, refresh when the tab regains focus, wipe on sign-out.
  useEffect(() => {
    void loadCloudDisplayPrefs();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") clearLocalDisplayPrefs();
      else if (event === "SIGNED_IN" || event === "INITIAL_SESSION") void loadCloudDisplayPrefs();
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") void loadCloudDisplayPrefs();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (prefs.cardStyle !== "glass") root.setAttribute("data-cards", prefs.cardStyle);
    else root.removeAttribute("data-cards");
    const font = NUM_FONTS.find((f) => f.id === fontForPage(prefs, pageKeyForPath(pathname)));
    if (!font || !font.stack) {
      root.removeAttribute("data-numfont");
      root.style.removeProperty("--num-font");
      root.style.removeProperty("--num-weight");
      return;
    }
    root.setAttribute("data-numfont", font.id);
    root.style.setProperty("--num-font", font.stack);
    root.style.setProperty("--num-weight", String(font.weight));
  }, [pathname, prefs]);

  return null;
}
