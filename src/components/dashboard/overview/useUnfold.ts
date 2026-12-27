import { useEffect, type RefObject } from "react";
import { createInk } from "./ink";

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

/**
 * Brings the dashboard cards in, top to bottom and left to right, each as it first comes into view: a droplet of the
 * logo splats into its shape and opens on it (ink.ts). Until then CSS keeps a card out of sight (see "arrival" in
 * overview.css).
 */
export function useUnfold(wrap: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = wrap.current;
    if (!root) return;
    const cards = Array.from(root.querySelectorAll<HTMLElement>(".db-card"));
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      cards.forEach((c) => { c.dataset.unfold = "done"; });
      return;
    }
    const ink = createInk(root);
    const timers: number[] = [];
    const counts: Array<() => void> = [];
    let first = true, left = false;
    const open = (card: HTMLElement, delay: number) => {
      card.style.setProperty("--db-delay", `${Math.round(delay)}ms`);
      card.dataset.unfold = "open";
      counts.push(countUp(card, delay + 200));
      timers.push(window.setTimeout(() => { card.dataset.unfold = "done"; }, delay + SETTLED));
    };
    const seen = new IntersectionObserver((entries) => {
      const batch = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
        .map((e) => e.target as HTMLElement);
      if (!batch.length) return;
      batch.forEach((c) => seen.unobserve(c));
      const opening = first;
      first = false;
      // two frames' grace, so the page has its data and its size before the cards are measured
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (left) return;
        const delays = ink.add(batch, opening);
        batch.forEach((card, i) => open(card, delays[i]));
      }));
    });
    cards.filter((c) => c.dataset.unfold !== "done").forEach((c) => seen.observe(c));
    return () => {
      left = true;
      seen.disconnect();
      ink.stop();
      counts.forEach((stop) => stop());
      timers.forEach(window.clearTimeout);
      cards.forEach((c) => { if (c.dataset.unfold) c.dataset.unfold = "done"; });
    };
  }, [wrap]);
}
