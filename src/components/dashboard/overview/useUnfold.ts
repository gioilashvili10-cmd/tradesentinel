import { useEffect, type RefObject } from "react";

const STEP = 120; // between one card and the next
const SETTLED = 2400; // a card and everything inside it have finished moving

/**
 * Opens the dashboard cards one after another, top to bottom and left to right, each as it first comes into view.
 * Until then CSS keeps a card folded back along its top edge (see "unfold" in overview.css).
 */
export function useUnfold(wrap: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const cards = Array.from(wrap.current?.querySelectorAll<HTMLElement>(".db-card") ?? []);
    const timers: number[] = [];
    let next = 0; // when the next card in the queue may start
    const open = (card: HTMLElement, delay: number) => {
      card.style.setProperty("--db-delay", `${Math.round(delay)}ms`);
      card.dataset.unfold = "open";
      timers.push(window.setTimeout(() => { card.dataset.unfold = "done"; }, delay + SETTLED));
    };
    if (!("IntersectionObserver" in window)) {
      cards.forEach((c) => { c.dataset.unfold = "done"; });
      return;
    }
    const seen = new IntersectionObserver((entries) => {
      const now = performance.now();
      entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
        .forEach((e) => {
          const card = e.target as HTMLElement;
          seen.unobserve(card);
          const start = Math.max(now + STEP, next);
          next = start + STEP;
          open(card, start - now);
        });
    });
    cards.filter((c) => c.dataset.unfold !== "done").forEach((c) => seen.observe(c));
    return () => {
      seen.disconnect();
      timers.forEach(window.clearTimeout);
      cards.forEach((c) => { if (c.dataset.unfold) c.dataset.unfold = "done"; });
    };
  }, [wrap]);
}
