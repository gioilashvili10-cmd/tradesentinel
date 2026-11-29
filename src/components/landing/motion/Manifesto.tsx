import { memo, useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { reducedMotion } from "./smooth";

/** The statement, as runs of words. `em` runs are the accent. */
const RUNS: { t: string; em?: boolean }[] = [
  { t: "Most traders measure speed: how many trades, how much, how fast." },
  { t: "Essence measures", em: false },
  { t: "direction", em: true },
  { t: "in real R, rule by rule, trade by trade, until the noise is gone and only the edge remains." },
];

/**
 * Pinned reading scene. While the section is held in place, scrolling lights the sentence up word by word, a thin ring
 * behind it turns, and the whole block gently scales — everything scrubbed, so scrolling back un-reads it.
 */
export const Manifesto = memo(function Manifesto() {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || reducedMotion()) return;
    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      const words = gsap.utils.toArray<HTMLElement>(".lp-mw", el);
      const tl = gsap.timeline({
        scrollTrigger: { trigger: el.querySelector(".lp-man-pin"), start: "top top", end: "+=150%", pin: true, scrub: 0.6, anticipatePin: 1 },
      });
      tl.fromTo(".lp-man-ring", { rotate: -40, scale: 0.78, opacity: 0 }, { rotate: 140, scale: 1, opacity: 1, ease: "none", duration: 1 }, 0)
        .fromTo(".lp-man-ring.is-b", { rotate: 60, scale: 1.25 }, { rotate: -100, scale: 0.9, ease: "none", duration: 1 }, 0)
        .fromTo(words, { opacity: 0.12, yPercent: 30 }, { opacity: 1, yPercent: 0, ease: "none", stagger: 0.06, duration: 0.18 }, 0.04)
        .fromTo(".lp-man-body", { scale: 0.94 }, { scale: 1, ease: "none", duration: 1 }, 0)
        .fromTo(".lp-man-bar i", { scaleX: 0 }, { scaleX: 1, ease: "none", duration: 1 }, 0);
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={root} className="lp-man" aria-label="Essence measures direction">
      <div className="lp-man-pin">
        <i className="lp-man-ring" aria-hidden />
        <i className="lp-man-ring is-b" aria-hidden />
        <p className="lp-man-body lp-disp lp-bright">
          {RUNS.map((r, ri) => (
            <span key={ri} className={r.em ? "lp-man-em" : undefined}>
              {r.t.split(" ").map((w, wi) => (
                <span key={wi}>
                  <span className="lp-mw">{w}</span>{" "}
                </span>
              ))}
            </span>
          ))}
        </p>
        <div className="lp-man-bar lp-mono lp-faint"><span>Speed</span><span className="lp-man-track"><i /></span><span>Direction</span></div>
      </div>
    </section>
  );
});
