import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { reducedMotion, scrollVel } from "./smooth";

const ROWS: { words: string[]; dir: 1 | -1; outline?: boolean }[] = [
  { words: ["Journal", "Replay", "Discipline", "Edge"], dir: -1 },
  { words: ["Log it", "Review it", "Rehearse it", "Repeat"], dir: 1, outline: true },
];

/** A little four-point star between the words. */
const Star = () => (
  <svg className="lp-mq-star" viewBox="0 0 24 24" aria-hidden>
    <path d="M12 0C12.6 7 17 11.4 24 12C17 12.6 12.6 17 12 24C11.4 17 7 12.6 0 12C7 11.4 11.4 7 12 0Z" fill="currentColor" />
  </svg>
);

/**
 * Two huge lines of type that drift on their own, in opposite directions. Scrolling pushes them: the faster you scroll
 * the faster they move (and they follow the scroll direction), and they lean into the movement by skewing.
 */
export function Marquee() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || reducedMotion()) return;
    const ctx = gsap.context(() => {
      const rows = gsap.utils.toArray<HTMLElement>(".lp-mq-track", el);
      const loops = rows.map((row, i) => {
        const dir = ROWS[i]?.dir ?? -1;
        // the track holds three identical copies, so sliding by a third loops seamlessly
        gsap.set(row, { xPercent: dir === -1 ? 0 : -100 / 3 });
        return gsap.to(row, { xPercent: dir === -1 ? -100 / 3 : 0, duration: 34 + i * 8, ease: "none", repeat: -1 });
      });
      const skews = rows.map((r) => gsap.quickSetter(r.parentElement, "skewX", "deg"));
      let heading = 1;
      const tick = () => {
        if (Math.abs(scrollVel.v) > 0.02) heading = scrollVel.v > 0 ? 1 : -1;
        const boost = 1 + scrollVel.abs * 9;
        loops.forEach((l) => l.timeScale(heading * boost));
        skews.forEach((set) => set(scrollVel.v * -7));
      };
      gsap.ticker.add(tick);
      return () => gsap.ticker.remove(tick);
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={root} className="lp-mq" aria-hidden>
      {ROWS.map((r, i) => (
        <div key={i} className={`lp-mq-row ${r.outline ? "is-outline" : ""}`}>
          <div className="lp-mq-track">
            {[0, 1, 2].map((c) => (
              <div key={c} className="lp-mq-set">
                {r.words.map((w) => (
                  <span key={w} className="lp-mq-item">
                    <span className="lp-mq-word lp-disp">{w}</span>
                    <Star />
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
