import { useEffect, type RefObject } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { reducedMotion, scrollVel } from "./smooth";

/**
 * Page-level choreography for the landing page, all inside one gsap.context so a single revert() cleans everything up:
 *  - the kinetic hero headline (letters rise out of their masks) and its scroll-linked parallax: the headline spreads
 *    apart and fades, the artwork drifts the other way and scales up,
 *  - section headings (`.lp-kin`) that rise letter by letter as they enter,
 *  - magnetic buttons (`.lp-mag`) and tilting panels (`.lp-tilt`), done with one pointer listener each (event delegation),
 *  - the giant footer word, which lifts into place and leans with scroll velocity.
 * Without motion (reduced-motion preference) it only makes sure every letter is visible.
 */
export function useLandingMotion(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    gsap.registerPlugin(ScrollTrigger);

    if (reducedMotion()) {
      gsap.set(el.querySelectorAll(".kc"), { opacity: 1 });
      return;
    }

    const canHover = window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
    const cleanups: (() => void)[] = [];

    const ctx = gsap.context(() => {
      /* ---------- hero: entrance ---------- */
      const heroChars = gsap.utils.toArray<HTMLElement>(".lp-h1 .kc", el);
      gsap.fromTo(heroChars, { yPercent: 118, rotate: 7, opacity: 1, transformOrigin: "0% 100%" },
        { yPercent: 0, rotate: 0, duration: 1.35, ease: "expo.out", stagger: { each: 0.03, from: "start" }, delay: 0.2,
          // once the letters are in, the masks stop clipping so the scroll-linked spread can move them freely
          onComplete: () => el.querySelector(".lp-h1")?.classList.add("is-in") });
      gsap.fromTo(".lp-h1 em .kc", { filter: "blur(10px)" }, { filter: "blur(0px)", duration: 1.6, ease: "power2.out", stagger: 0.04, delay: 0.9 });

      /* ---------- hero: scroll-linked parallax ---------- */
      const hero = el.querySelector(".lp-hero");
      if (hero) {
        const mid = (heroChars.length - 1) / 2;
        const tl = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true } });
        tl.to(".lp-hero-inner", { yPercent: -16, scale: 0.9, opacity: 0.0, duration: 1 }, 0)
          .to(heroChars, { x: (i: number) => (i - mid) * 7, yPercent: (i: number) => -14 * Math.abs(Math.sin(i * 0.9)), rotate: (i: number) => (i - mid) * 0.5, duration: 1 }, 0)
          .to(".lp-hero-art-wrap", { yPercent: 12, scale: 1.14, duration: 1 }, 0)
          .to(".lp-hero-cue", { opacity: 0, duration: 0.2 }, 0);
      }

      /* ---------- section headings: letters rise as they enter ---------- */
      gsap.utils.toArray<HTMLElement>(".lp-kin", el).forEach((h) => {
        if (h.closest(".lp-h1")) return;
        const chars = h.querySelectorAll(".kc");
        gsap.fromTo(chars, { yPercent: 112, rotate: 5, opacity: 1, transformOrigin: "0% 100%" },
          { yPercent: 0, rotate: 0, duration: 1.1, ease: "expo.out", stagger: 0.02, scrollTrigger: { trigger: h, start: "top 90%", once: true } });
      });

      /* ---------- definition: the word grows as it crosses the screen ---------- */
      const defWord = el.querySelector(".lp-def-word");
      if (defWord) gsap.fromTo(defWord, { scale: 0.82, transformOrigin: "0% 50%" }, { scale: 1, ease: "none", scrollTrigger: { trigger: defWord, start: "top 95%", end: "top 40%", scrub: true } });

      /* ---------- closing: the field drifts and the headline floats up ---------- */
      const closing = el.querySelector(".lp-closing");
      if (closing) gsap.fromTo(".lp-closing-art-wrap", { yPercent: -10 }, { yPercent: 10, ease: "none", scrollTrigger: { trigger: closing, start: "top bottom", end: "bottom top", scrub: true } });

      /* ---------- footer word ---------- */
      const giant = el.querySelector<HTMLElement>(".lp-giant");
      if (giant) {
        gsap.fromTo(giant, { yPercent: 38, opacity: 0.0 }, { yPercent: 0, opacity: 1, ease: "none", scrollTrigger: { trigger: giant, start: "top 108%", end: "top 62%", scrub: true } });
        const skew = gsap.quickSetter(giant, "skewY", "deg");
        const tick = () => skew(scrollVel.v * 3);
        gsap.ticker.add(tick);
        cleanups.push(() => gsap.ticker.remove(tick));
      }

      /* ---------- pointer-driven: magnetic buttons + tilting panels ---------- */
      if (canHover) {
        const magnets = new Map<HTMLElement, { x: gsap.QuickToFunc; y: gsap.QuickToFunc; ix: gsap.QuickToFunc; iy: gsap.QuickToFunc; inner: HTMLElement | null }>();
        const getMag = (t: HTMLElement) => {
          let m = magnets.get(t);
          if (!m) {
            const inner = t.querySelector<HTMLElement>(".lp-btn-orb");
            m = {
              x: gsap.quickTo(t, "x", { duration: 0.6, ease: "elastic.out(1, 0.5)" }),
              y: gsap.quickTo(t, "y", { duration: 0.6, ease: "elastic.out(1, 0.5)" }),
              ix: inner ? gsap.quickTo(inner, "x", { duration: 0.5, ease: "power3.out" }) : (() => 0) as unknown as gsap.QuickToFunc,
              iy: inner ? gsap.quickTo(inner, "y", { duration: 0.5, ease: "power3.out" }) : (() => 0) as unknown as gsap.QuickToFunc,
              inner,
            };
            magnets.set(t, m);
          }
          return m;
        };
        let magNow: HTMLElement | null = null;
        let tiltNow: HTMLElement | null = null;

        const leaveMag = (t: HTMLElement) => { const m = getMag(t); m.x(0); m.y(0); m.ix(0); m.iy(0); };
        const leaveTilt = (t: HTMLElement) => gsap.to(t, { rotationX: 0, rotationY: 0, duration: 0.9, ease: "power3.out", overwrite: "auto" });

        const move = (e: PointerEvent) => {
          const target = e.target as Element | null;
          const mag = (target?.closest?.(".lp-mag") as HTMLElement | null) ?? null;
          if (mag !== magNow) { if (magNow) leaveMag(magNow); magNow = mag; }
          if (mag) {
            const r = mag.getBoundingClientRect();
            const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
            const m = getMag(mag);
            m.x(dx * 0.22); m.y(dy * 0.3); m.ix(dx * 0.12); m.iy(dy * 0.16);
          }
          const tilt = (target?.closest?.(".lp-tilt") as HTMLElement | null) ?? null;
          if (tilt !== tiltNow) { if (tiltNow) leaveTilt(tiltNow); tiltNow = tilt; }
          if (tilt) {
            const r = tilt.getBoundingClientRect();
            const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
            gsap.to(tilt, { rotationY: px * 9, rotationX: py * -9, transformPerspective: 1000, transformOrigin: "50% 50%", duration: 0.6, ease: "power3.out", overwrite: "auto" });
          }
        };
        const out = (e: PointerEvent) => {
          if (e.relatedTarget) return;
          if (magNow) { leaveMag(magNow); magNow = null; }
          if (tiltNow) { leaveTilt(tiltNow); tiltNow = null; }
        };
        document.addEventListener("pointermove", move, { passive: true });
        document.addEventListener("pointerout", out);
        cleanups.push(() => { document.removeEventListener("pointermove", move); document.removeEventListener("pointerout", out); });
      }
    }, el);

    // Pinned sections change the page's height as fonts and images arrive: re-measure once they have.
    const refresh = () => ScrollTrigger.refresh();
    void document.fonts?.ready.then(refresh);
    window.addEventListener("load", refresh);
    const t = window.setTimeout(refresh, 600);

    return () => {
      window.clearTimeout(t);
      window.removeEventListener("load", refresh);
      cleanups.forEach((c) => c());
      ctx.revert();
    };
  }, [root]);
}
