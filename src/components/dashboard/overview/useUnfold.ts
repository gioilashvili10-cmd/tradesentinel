import { useLayoutEffect, type RefObject } from "react";
import { whenBooted } from "@/lib/bootVeil";
import { queueFilm, releaseScreen, setFilmPlaying, takeFilm } from "@/lib/introFilm";
import { getActiveUserId } from "@/lib/storage";
import { playIntro } from "./intro/intro";

const RISE = 1100; // the slow rise in overview.css
const STEP = 90; // between one card and the next

/**
 * Brings the dashboard in: the cards rise in, each as it first comes into view; for a brand-new account the opening
 * film (intro/) plays before them.
 * Until then CSS keeps a card out of sight (see "arrival" in overview.css).
 * `opening: false` for other pages that show these cards: the film belongs to the dashboard and stays queued for it.
 */
export function useUnfold(wrap: RefObject<HTMLElement | null>, still = false, opening = true) {
  useLayoutEffect(() => {
    const root = wrap.current;
    if (!root || still) return; // a still copy (the Appearance preview) must not take the film or wait to be seen
    const cards = Array.from(root.querySelectorAll<HTMLElement>(".db-card"));
    const uid = getActiveUserId();
    const film = opening && !!uid && takeFilm(uid); // queued by onboarding, for a new account only
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      cards.forEach((c) => { c.dataset.unfold = "done"; });
      releaseScreen();
      if (film) setFilmPlaying(false);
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
    if (film) setFilmPlaying(true);
    // on a reload the loading cover is still up: come in when it lifts
    const cancel = whenBooted(() => {
      if (!film) {
        releaseScreen();
        watch();
        return;
      }
      // the film brings the cards in itself; only after a skip do they make their usual entrance
      intro = playIntro(
        (skipped) => (skipped ? watch() : cards.forEach((c) => { c.dataset.unfold = "done"; })),
        () => setFilmPlaying(false),
      );
    });

    return () => {
      // torn down before a frame was shown (React's double mount in development): let the next mount play it
      cancel();
      if (film && !intro?.started()) queueFilm(uid!);
      else if (intro) setFilmPlaying(false);
      intro?.stop();
      seen?.disconnect();
      timers.forEach(window.clearTimeout);
      cards.forEach((c) => { if (c.dataset.unfold) c.dataset.unfold = "done"; });
    };
  }, [wrap, still, opening]);
}
