import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

/**
 * Lenis (inertial smooth scroll) wired to GSAP's ScrollTrigger the way the Lenis docs describe:
 *  - Lenis' scroll event tells ScrollTrigger to update,
 *  - Lenis is advanced from GSAP's ticker (one clock for both), with lag smoothing off so they never drift apart.
 * Scroll velocity is published through `scrollVel` (an eased -1..1 value, 0 when idle) for the elements that react to it
 * (the marquee, the rail, the footer word). They read it from the same GSAP ticker, so nothing re-renders.
 */
let lenis: Lenis | null = null;

/** Eased scroll velocity: `v` is -1..1 (negative = scrolling up), `abs` is 0..1. */
export const scrollVel = { v: 0, abs: 0 };

export const getLenis = () => lenis;

export const reducedMotion = () =>
  typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

/** Starts smooth scrolling. Returns the cleanup. Does nothing (plain native scroll) for people who asked for reduced motion. */
export function startSmoothScroll(): () => void {
  if (typeof window === "undefined") return () => {};
  gsap.registerPlugin(ScrollTrigger);
  if (reducedMotion()) return () => {};

  const l = new Lenis({ lerp: 0.115, wheelMultiplier: 0.95, smoothWheel: true, syncTouch: false });
  lenis = l;

  const onScroll = () => ScrollTrigger.update();
  l.on("scroll", onScroll);

  const tick = (time: number) => {
    l.raf(time * 1000);
    // velocity in px/frame -> an eased -1..1 value
    const v = Math.max(-1, Math.min(1, l.velocity / 60));
    scrollVel.v += (v - scrollVel.v) * 0.12;
    scrollVel.abs = Math.abs(scrollVel.v);
  };
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  return () => {
    gsap.ticker.remove(tick);
    l.off("scroll", onScroll);
    l.destroy();
    if (lenis === l) lenis = null;
    scrollVel.v = 0; scrollVel.abs = 0;
  };
}

/** Smooth-scroll to an element id (or to the top). Works with or without Lenis. */
export function scrollToId(id: string | null, offset = 0) {
  const el = id ? document.getElementById(id) : null;
  if (lenis) {
    if (el) lenis.scrollTo(el, { offset, duration: 1.15, easing: (t) => 1 - Math.pow(1 - t, 4) });
    else lenis.scrollTo(0, { duration: 1.15, easing: (t) => 1 - Math.pow(1 - t, 4) });
    return;
  }
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  else window.scrollTo({ top: 0, behavior: "smooth" });
}
