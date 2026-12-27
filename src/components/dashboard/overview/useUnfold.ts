import { useLayoutEffect, type RefObject } from "react";
import { playIntro } from "./intro/intro";

const SETTLED = 2400; // a card and everything inside it have finished moving

/** Runs the card's headline figures up from zero, keeping their format. Returns how to stop early. */
function countUp(card: HTMLElement, delay: number) {
  const stops: Array<() => void> = [];
  card.querySelectorAll(".db-value, .db-ring span, .db-traj-total b").forEach((el) => {
    const node = el.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    const text = node.nodeValue ?? "";
    const found = [...text.matchAll(/\d[\d,]*(\.\d+)?/g)].pop(); // "1 : 3.0" counts the 3.0
    if (!found) return;
    const to = Number(found[0].replace(/,/g, ""));
    const places = found[1] ? found[1].length - 1 : 0;
    const format = { minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: found[0].includes(",") };
    const show = (v: number) => text.slice(0, found.index) + v.toLocaleString("en-US", format) + text.slice(found.index + found[0].length);
    const start = performance.now() + delay;
    let wrote = show(0), frame = 0;
    node.nodeValue = wrote;
    const tick = () => {
      if (node.nodeValue !== wrote) return; // the figure itself changed meanwhile: leave it be
      const k = Math.min(1, Math.max(0, (performance.now() - start) / 900));
      wrote = k < 1 ? show(to * (1 - Math.pow(1 - k, 3))) : text;
      node.nodeValue = wrote;
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    stops.push(() => {
      cancelAnimationFrame(frame);
      if (node.nodeValue === wrote) node.nodeValue = text;
    });
  });
  return () => stops.forEach((stop) => stop());
}

const FALL = 760; // the snowflake fall in overview.css
/** Which card sets off when: scattered like snowfall, not left to right. */
const SCATTER = [1, 3, 0, 2, 5, 4, 7, 6];

/** The film plays once per visit to the site (a reload plays it again); after that the cards simply settle in. */
let played = false;

/**
 * Brings the dashboard in: the opening film (intro/), then the cards settling down like snowflakes, each as
 * it first comes into view. Until then CSS keeps a card out of sight (see "arrival" in overview.css).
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
    const counts: Array<() => void> = [];
    let seen: IntersectionObserver | null = null;
    const open = (card: HTMLElement, delay: number, side: 1 | -1) => {
      card.style.setProperty("--db-sway", `${side * 1.5}rem`);
      card.style.setProperty("--db-tilt", `${side * 2.2}deg`);
      card.style.setProperty("--db-delay", `${Math.round(delay)}ms`);
      card.dataset.unfold = "open";
      counts.push(countUp(card, delay + 180));
      timers.push(window.setTimeout(() => { card.dataset.landed = ""; }, delay + FALL));
      timers.push(window.setTimeout(() => { card.dataset.unfold = "done"; delete card.dataset.landed; }, delay + SETTLED));
    };
    const watch = () => {
      seen = new IntersectionObserver((entries) => {
        const batch = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
          .map((e) => e.target as HTMLElement);
        batch.forEach((card, i) => {
          seen?.unobserve(card);
          open(card, 40 + (SCATTER[i] ?? i) * 55, i % 2 ? 1 : -1);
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
      counts.forEach((stop) => stop());
      timers.forEach(window.clearTimeout);
      cards.forEach((c) => { if (c.dataset.unfold) c.dataset.unfold = "done"; delete c.dataset.landed; });
    };
  }, [wrap]);
}
