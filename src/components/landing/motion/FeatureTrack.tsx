import { memo, useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Glyph } from "../Glyphs";

export type Feature = { n: string; t: string; d: string; g: string; pro?: boolean };

/** Same query in CSS (styles.css) and here: below it, or with reduced motion, the plain grid is shown instead. */
export const TRACK_QUERY = "(min-width: 900px) and (prefers-reduced-motion: no-preference)";

/**
 * The feature index as a horizontal journey: the section is pinned and vertical scrolling slides a long track of panels
 * sideways. Inside each panel the giant outlined number drifts against the track (parallax via containerAnimation),
 * and the glyph turns and scales as its panel crosses the middle of the screen.
 */
export const FeatureTrack = memo(function FeatureTrack({ items, also }: { items: Feature[]; also?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia();
    mm.add(TRACK_QUERY, () => {
      const ctx = gsap.context(() => {
        const track = el.querySelector<HTMLElement>(".lp-hs-track")!;
        const panels = gsap.utils.toArray<HTMLElement>(".lp-hs-panel", el);
        const dist = () => Math.max(0, track.scrollWidth - window.innerWidth);
        const slide = gsap.to(track, {
          x: () => -dist(),
          ease: "none",
          scrollTrigger: {
            trigger: el.querySelector(".lp-hs-pin"),
            start: "top top",
            end: () => "+=" + dist(),
            pin: true,
            scrub: 0.7,
            invalidateOnRefresh: true,
            anticipatePin: 1,
            onUpdate: (self) => {
              const i = Math.min(items.length, Math.max(1, Math.round(self.progress * (items.length - 1)) + 1));
              if (count.current) count.current.textContent = String(i).padStart(2, "0");
            },
          },
        });
        gsap.to(el.querySelector(".lp-hs-bar i"), { scaleX: 1, ease: "none", scrollTrigger: { trigger: el.querySelector(".lp-hs-pin"), start: "top top", end: () => "+=" + dist(), scrub: true, invalidateOnRefresh: true } });
        panels.forEach((p) => {
          const num = p.querySelector(".lp-hs-num");
          const glyph = p.querySelector(".lp-hs-glyph");
          const card = p.querySelector(".lp-hs-card");
          if (!num || !glyph || !card) return; // the closing panel has no number / card
          const st = { trigger: p, containerAnimation: slide, start: "left right", end: "right left", scrub: true };
          gsap.fromTo(num, { xPercent: 22 }, { xPercent: -22, ease: "none", scrollTrigger: st });
          gsap.fromTo(glyph, { rotate: -24, scale: 0.8 }, { rotate: 24, scale: 1.1, ease: "none", scrollTrigger: st });
          gsap.fromTo(card, { yPercent: 6, opacity: 0.4 }, { yPercent: 0, opacity: 1, ease: "none", scrollTrigger: { ...st, end: "center center" } });
        });
      }, el);
      return () => ctx.revert();
    });
    return () => mm.revert();
  }, [items.length]);

  return (
    <div ref={root} className="lp-hs">
      <div className="lp-hs-pin">
        <div className="lp-hs-top lp-mono lp-faint">
          <span>The index</span>
          <span><span ref={count}>01</span> / {String(items.length).padStart(2, "0")}</span>
        </div>
        <div className="lp-hs-track">
          {items.map((f) => (
            <article key={f.n} className="lp-hs-panel">
              <span className="lp-hs-num lp-disp" aria-hidden>{f.n}</span>
              <div className="lp-hs-card">
                <div className="lp-index-top"><span className="lp-mono lp-faint">{f.n}</span>{f.pro && <span className="lp-mono lp-tag">Pro</span>}</div>
                <div className="lp-hs-glyph"><Glyph name={f.g} /></div>
                <h3 className="lp-disp lp-bright">{f.t}</h3>
                <p className="lp-dim">{f.d}</p>
              </div>
            </article>
          ))}
          <article className="lp-hs-panel lp-hs-end">
            <p className="lp-disp lp-bright">…and the rest.</p>
            {also ? <p className="lp-mono lp-faint lp-hs-also">{also}</p> : null}
          </article>
        </div>
        <div className="lp-hs-bar" aria-hidden><i /></div>
      </div>
    </div>
  );
});
