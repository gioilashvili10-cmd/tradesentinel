import { useEffect, useState } from "react";

/** Accelerate, then glide to a stop. */
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

/**
 * 0 → 1 progress that restarts whenever `key` changes. Drives arcs, counters
 * and bars so they sweep in together. Honors prefers-reduced-motion.
 */
export function useReveal(key: unknown, duration = 1100, delay = 0): number {
  const [p, setP] = useState(0);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setP(1);
      return;
    }
    let raf = 0;
    let t0 = 0;
    setP(0);
    const tick = (now: number) => {
      if (!t0) t0 = now;
      const t = Math.min(1, Math.max(0, (now - t0 - delay) / duration));
      setP(t);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [key, duration, delay]);
  return p;
}

/** Staggered slice of a shared progress value (item i of n). */
export function stage(p: number, i: number, n: number, spread = 0.45): number {
  const start = (i / Math.max(1, n)) * spread;
  return Math.min(1, Math.max(0, (p - start) / (1 - spread)));
}
