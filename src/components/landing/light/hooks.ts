import { useEffect, useLayoutEffect, useRef, useState } from "react";

export const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** True once the element has entered the viewport (stays true). Renders "in view" when IO is unavailable. */
export function useInView<T extends Element>(threshold = 0.25) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver(
      (es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, seen] as const;
}

/** Eases a number up to `target` once `run` is true. Final value is exact; reduced motion jumps straight to it. */
export function useCountUp(target: number, run: boolean, ms = 1100) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!run) return;
    if (reducedMotion()) { setV(target); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      setV(target * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, run, ms]);
  return run ? v : 0;
}

/** Parts of the page that get the blur-in reveal automatically (inside <main> only). */
const AUTO_REVEAL = [
  ".es-sec h2", ".es-sec h3", ".es-sec .lead", ".es-sec .es-eyebrow",
  ".es-card", ".es-plan", ".es-step", ".es-pillar", ".es-also", ".es-guar", ".es-cycle",
  ".es-an-copy", ".es-an-vis", ".es-show .es-wrap > *",
].join(",");

/** Splits a heading into words (each wrapped in .es-w) so they can blur in one after another. Only touches headings that hold plain text, <em>, <span> or <br>. */
function splitWords(h: HTMLElement) {
  const safe = Array.from(h.querySelectorAll("*")).every((n) => ["EM", "SPAN", "B", "I", "STRONG", "BR"].includes(n.tagName) && !n.querySelector("*:not(br)"));
  if (!safe || h.classList.contains("es-split")) return;
  let i = 0;
  const walk = (node: Node) => {
    for (const c of Array.from(node.childNodes)) {
      if (c.nodeType === 3) {
        const parts = (c.textContent ?? "").split(/(\s+)/);
        if (parts.length === 1 && !parts[0]) continue;
        const frag = document.createDocumentFragment();
        for (const p of parts) {
          if (!p) continue;
          if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(p)); continue; }
          const s = document.createElement("span");
          s.className = "es-w"; s.style.setProperty("--i", String(i++)); s.textContent = p;
          frag.appendChild(s);
        }
        c.parentNode?.replaceChild(frag, c);
      } else if (c.nodeType === 1 && (c as Element).tagName !== "BR") walk(c);
    }
  };
  walk(h);
  h.classList.add("es-split");
}

/**
 * Blur-in reveal. Adds `.is-in` to every [data-rv] inside `root` as it scrolls into view. Headings and the main blocks of the page
 * are tagged automatically (with a small stagger between siblings) and headings are split into words. Runs before paint so nothing
 * flashes. Elements are only hidden while `html.es-anim` is set, i.e. never for people who asked for reduced motion.
 */
export function useReveal(root: React.RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const host = root.current;
    if (!host) return;
    const motion = typeof IntersectionObserver !== "undefined" && !reducedMotion();
    const main = host.querySelector("main") ?? host;
    if (motion) {
      const used = new Map<Element, number>();
      main.querySelectorAll<HTMLElement>(AUTO_REVEAL).forEach((el) => {
        if (el.hasAttribute("data-rv") || el.parentElement?.closest("[data-rv]")) return;
        el.setAttribute("data-rv", "");
        const parent = el.parentElement as Element;
        const n = used.get(parent) ?? 0; used.set(parent, n + 1);
        if (!el.style.getPropertyValue("--d")) el.style.setProperty("--d", `${Math.min(n * 80, 400)}ms`);
      });
      main.querySelectorAll<HTMLElement>("h1, h2").forEach((h) => { if (h.hasAttribute("data-rv")) splitWords(h); });
    }
    const els = Array.from(host.querySelectorAll<HTMLElement>("[data-rv]"));
    if (!motion) { els.forEach((e) => e.classList.add("is-in")); return; }
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) if (e.isIntersecting) { (e.target as HTMLElement).classList.add("is-in"); io.unobserve(e.target); }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [root]);
}

/** Writes --p (0 → 1 as the element travels from the bottom of the viewport to its centre) onto the element. */
export function useScrollProgress<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) { el?.style.setProperty("--p", "1"); return; }
    let raf = 0;
    const calc = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.85)));
      el.style.setProperty("--p", p.toFixed(3));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(calc); };
    calc();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); cancelAnimationFrame(raf); };
  }, []);
  return ref;
}
