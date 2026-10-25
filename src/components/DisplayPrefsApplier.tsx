import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { NUM_FONTS, fontForPage, pageKeyForPath, useDisplayPrefs } from "@/lib/display-prefs";

/** Applies the number font chosen for the current page to <html> (CSS in styles.css reads these two variables). */
export function DisplayPrefsApplier() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { prefs } = useDisplayPrefs();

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
