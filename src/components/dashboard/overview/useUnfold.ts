import { useLayoutEffect, type RefObject } from "react";
import { playIntro } from "./intro/intro";

const RISE = 1100; // the slow rise in overview.css
const STEP = 90; // between one card and the next

/** The film plays once per visit to the site (a reload plays it again); after that the cards simply rise in. */
let played = false;

/**
 * Brings the dashboard in: the opening film (intro/), then the cards rising in, each as it first comes into view.
 * Until then CSS keeps a card out of sight (see "arrival" in overview.css).
 */
export function useUnfold(wrap: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = wrap.current;
    if (!root) return;
    const cards = Array.from(root.querySelectorAll<HTMLElement>(".db-card"));
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      cards.forEach((c) => { c.dataset.unfold = "done"; });
      return;
    }
    const timers: number[] = [];
    let seen: IntersectionObserver | null = null;
    const open = (card: HTMLElement, delay: number) => {
      card.style.setProperty("--db-delay", `${delay}ms`);
      card.dataset.unfold = "open";
      timers.push(window.setTimeout(() => { card.dataset.unfold = "done"; }, delay + RISE + 100));
    };
    const watch = () => {
      seen = new IntersectionObserver((entries) => {
        const batch = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
          .map((e) => e.target as HTMLElement);
        batch.forEach((card, i) => {
          seen?.unobserve(card);
          open(card, i * STEP);
        });
      });
      cards.filter((c) => c.dataset.unfold !== "done").forEach((c) => seen?.observe(c));
    };

    let intro: ReturnType<typeof playIntro> | null = null;
    if (!played) {
      played = true;
      intro = playIntro(watch);
    } else watch();

    return () => {
      // torn down before a frame was shown (React's double mount in development): let the next mount play it
      if (intro && !intro.started()) played = false;
      intro?.stop();
      seen?.disconnect();
      timers.forEach(window.clearTimeout);
      cards.forEach((c) => { if (c.dataset.unfold) c.dataset.unfold = "done"; });
    };
  }, [wrap]);
}
