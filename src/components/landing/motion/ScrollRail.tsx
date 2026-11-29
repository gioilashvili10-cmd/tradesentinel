import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { reducedMotion, scrollToId, scrollVel } from "./smooth";

const STOPS: { id: string; label: string }[] = [
  { id: "intro", label: "Intro" },
  { id: "essence", label: "Essence" },
  { id: "story", label: "Story" },
  { id: "product", label: "Product" },
  { id: "features", label: "Index" },
  { id: "pricing", label: "Pricing" },
  { id: "faq", label: "FAQ" },
];

/**
 * A slim rail on the right edge: the fill shows page progress, a percentage counts along, each section has a tick that
 * lights up when you reach it, and the fill's glow and thickness swell with scroll velocity. Hidden on small screens.
 */
export function ScrollRail() {
  const root = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLElement>(null);
  const thumb = useRef<HTMLElement>(null);
  const pct = useRef<HTMLSpanElement>(null);
  const ticks = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    gsap.registerPlugin(ScrollTrigger);
    const calm = reducedMotion();
    const ctx = gsap.context(() => {
      const setFill = gsap.quickSetter(fill.current, "scaleY");
      const setThumbTop = gsap.quickSetter(thumb.current, "top", "%");
      const setThumbS = gsap.quickSetter(thumb.current, "scaleY");
      let tops: number[] = [];

      const layout = () => {
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        tops = STOPS.map((s) => {
          const t = document.getElementById(s.id);
          if (!t) return -1;
          const y = t.getBoundingClientRect().top + window.scrollY;
          return Math.min(1, Math.max(0, y / max));
        });
        STOPS.forEach((_, i) => {
          const b = ticks.current[i];
          if (b) { b.style.top = `${tops[i] * 100}%`; b.style.display = tops[i] < 0 ? "none" : ""; }
        });
      };

      let progress = 0;
      const paint = () => {
        setFill(progress);
        setThumbTop(progress * 100); // the thumb rides the end of the fill
        if (pct.current) pct.current.textContent = String(Math.round(progress * 100)).padStart(2, "0");
        let on = 0;
        tops.forEach((t, i) => { if (t >= 0 && progress + 0.002 >= t) on = i; });
        ticks.current.forEach((b, i) => b?.classList.toggle("is-on", i === on));
      };

      ScrollTrigger.create({
        start: 0,
        end: "max",
        onUpdate: (self) => { progress = self.progress; paint(); },
      });
      // measure once every pin has been laid out (the "refresh" event fires after all triggers are refreshed)
      const onRefreshed = () => { layout(); progress = ScrollTrigger.maxScroll(window) > 0 ? window.scrollY / ScrollTrigger.maxScroll(window) : 0; paint(); };
      ScrollTrigger.addEventListener("refresh", onRefreshed);
      const first = requestAnimationFrame(onRefreshed);

      const off = () => { cancelAnimationFrame(first); ScrollTrigger.removeEventListener("refresh", onRefreshed); };
      if (calm) return off;
      const tick = () => {
        const a = scrollVel.abs;
        setThumbS(1 + a * 5);
        if (thumb.current) thumb.current.style.opacity = String(0.55 + Math.min(0.45, a * 1.2));
      };
      gsap.ticker.add(tick);
      return () => { gsap.ticker.remove(tick); off(); };
    }, el);
    return () => ctx.revert();
  }, []);

  const go = (id: string) => scrollToId(id === "intro" ? null : id, id === "intro" ? 0 : -8);

  return (
    <div ref={root} className="lp-rail">
      <span ref={pct} className="lp-rail-pct lp-mono">00</span>
      <div className="lp-rail-line">
        <i ref={fill} className="lp-rail-fill" />
        <i ref={thumb} className="lp-rail-thumb" />
        {STOPS.map((s, i) => (
          <button key={s.id} ref={(n: HTMLButtonElement | null) => { ticks.current[i] = n; }} type="button" className="lp-rail-tick" onClick={() => go(s.id)} aria-label={`Go to ${s.label}`}>
            <span className="lp-mono">{s.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
