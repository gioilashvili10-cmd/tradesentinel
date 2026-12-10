import { useEffect, useRef, useState } from "react";

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

/** true once the element has scrolled into view (stays true) */
export function useInView<T extends HTMLElement>(threshold = 0.25) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen, threshold]);
  return { ref, seen };
}

/** count-up that starts when `go` becomes true */
export function useCountUp(target: number, go: boolean, duration = 1600, decimals = 0) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!go) return;
    if (prefersReducedMotion()) { setV(target); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      setV(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
      else setV(target);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [go, target, duration]);
  const k = Math.pow(10, decimals);
  return Math.round(v * k) / k;
}

/** adds .is-visible to [data-reveal] elements as they enter (CSS lives in styles.css) */
export function useScrollReveal() {
  useEffect(() => {
    // Lists reveal row by row (each row rises a beat after the one above), the footer block by block.
    document.querySelectorAll<HTMLElement>(".lp-def-list, .lp-trust, .lp-faq").forEach((g) => {
      if (!g.hasAttribute("data-reveal")) return;
      g.removeAttribute("data-reveal");
      Array.from(g.children).forEach((c, i) => {
        (c as HTMLElement).setAttribute("data-reveal", "");
        (c as HTMLElement).style.setProperty("--rv", `${Math.min(i, 8) * 90}ms`);
      });
    });
    document.querySelectorAll<HTMLElement>(".lp-footer > :not(.lp-giant)").forEach((c, i) => {
      c.setAttribute("data-reveal", "");
      c.style.setProperty("--rv", `${i * 90}ms`);
    });
    const els = document.querySelectorAll<HTMLElement>("[data-reveal]");
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); }
      },
      { threshold: 0.08, rootMargin: "0px 0px -6% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}
