import { useEffect, useLayoutEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { startLiquidLens } from "@/lib/liquidLens";
import { NUM_FONTS, clearLocalDisplayPrefs, flushDisplayPrefs, fontForPage, loadCloudDisplayPrefs, pageKeyForPath, useDisplayPrefs } from "@/lib/display-prefs";

/**
 * Tags every element whose text is a plain figure ($1,100.00 · 63.4% · +2.4R · 09:30 …) with `data-n`, so the chosen
 * number font reaches numbers in every component — including ones that carry no special class. Inert while the
 * font is "Original" (the CSS only applies under `html[data-numfont]`).
 */
const NUM_RE = /^[+\-−–]?\s?[$€£¥]?\s?[+\-−–]?\d[\d,.:/]*\s?(?:%|R|x|k|K|M|B|AM|PM|am|pm)?$/;
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "OPTION", "CODE", "PRE"]);
function tagNumbers(root: Node) {
  const base = root.nodeType === 3 ? root.parentElement : (root as Element);
  if (!base || !base.isConnected) return;
  const walker = document.createTreeWalker(base, NodeFilter.SHOW_TEXT);
  let n: Node | null = root.nodeType === 3 ? root : walker.nextNode();
  while (n) {
    const t = n.nodeValue?.trim() ?? "";
    const el = n.parentElement;
    if (el && t.length > 0 && t.length <= 22 && /\d/.test(t) && NUM_RE.test(t) && !SKIP.has(el.tagName) && !el.closest("[data-no-numfont]")) {
      if (!el.hasAttribute("data-n")) el.setAttribute("data-n", "");
    }
    n = root.nodeType === 3 ? null : walker.nextNode();
  }
}
function useNumberTagger(active: boolean) {
  const queue = useRef<Set<Node>>(new Set());
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const flush = () => {
      raf = 0;
      const items = [...queue.current];
      queue.current.clear();
      for (const node of items) tagNumbers(node);
    };
    const enqueue = (node: Node) => {
      queue.current.add(node);
      if (!raf) raf = requestAnimationFrame(flush);
    };
    enqueue(document.body);
    const mo = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === "characterData") enqueue(m.target);
        else m.addedNodes.forEach((a) => (a.nodeType === 1 || a.nodeType === 3) && enqueue(a));
      }
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      mo.disconnect();
      if (raf) cancelAnimationFrame(raf);
      queue.current.clear();
    };
  }, [active]);
}

/** Applies the number font chosen for the current page to <html> (CSS in styles.css reads these two variables). */
export function DisplayPrefsApplier() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { prefs } = useDisplayPrefs();
  const activeFont = NUM_FONTS.find((f) => f.id === fontForPage(prefs, pageKeyForPath(pathname)));
  useNumberTagger(!!activeFont?.stack);

  // Keep this device in step with the account: load on sign-in, refresh when the tab regains focus, wipe on sign-out.
  useEffect(() => {
    void loadCloudDisplayPrefs();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") clearLocalDisplayPrefs();
      else if (event === "SIGNED_IN" || event === "INITIAL_SESSION") void loadCloudDisplayPrefs();
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") void loadCloudDisplayPrefs();
      else flushDisplayPrefs();
    };
    const onFocus = () => void loadCloudDisplayPrefs();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pagehide", flushDisplayPrefs);
    // A device that stays open still picks up changes made on another one.
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadCloudDisplayPrefs();
    }, 30_000);
    return () => {
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pagehide", flushDisplayPrefs);
      window.clearInterval(poll);
    };
  }, []);

  // Liquid / Aurora cards: the light highlight follows the pointer (written as --mx/--my on the card under it).
  const lit = prefs.cardStyle === "liquid" || prefs.cardStyle === "aurora";
  useEffect(() => {
    if (!lit || typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let ev: PointerEvent | null = null;
    const paint = () => {
      raf = 0;
      const e = ev;
      ev = null;
      const el = e && e.target instanceof Element ? e.target.closest<HTMLElement>(".premium-card,.dashboard-widget,.glass-card") : null;
      if (!el || !e) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${Math.round(e.clientX - r.left)}px`);
      el.style.setProperty("--my", `${Math.round(e.clientY - r.top)}px`);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      ev = e;
      if (!raf) raf = requestAnimationFrame(paint);
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      document.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
      document.querySelectorAll<HTMLElement>(".premium-card,.dashboard-widget,.glass-card").forEach((el) => {
        el.style.removeProperty("--mx");
        el.style.removeProperty("--my");
      });
    };
  }, [lit]);

  // Liquid glass: real edge refraction (Chromium browsers only; elsewhere it stays the plain frosted look).
  const lens = prefs.cardStyle === "liquid" || pathname.startsWith("/settings");
  useEffect(() => (lens ? startLiquidLens() : undefined), [lens]);

  // Layout effect: the look is on <html> before the browser paints, so nothing flashes in the default style first.
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (prefs.cardStyle !== "glass") root.setAttribute("data-cards", prefs.cardStyle);
    else root.removeAttribute("data-cards");
    root.setAttribute("data-motion", prefs.cardMotion);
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
