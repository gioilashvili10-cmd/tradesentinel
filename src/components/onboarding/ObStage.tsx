import { useEffect, useRef } from "react";
import { radiusAt } from "@/components/dashboard/overview/intro/outline";

/* What stands behind the questions: the openings of the Realm mark, one inside another, the same passage the opening
   film flies through. Each answered question takes us one opening further in; the film picks up from there. */

const PATH = (() => {
  let d = "";
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2, r = radiusAt(a) * 100;
    d += `${i ? "L" : "M"}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  }
  return `${d}Z`;
})();

// how strongly each opening shows, from the one just passed (index 0) to the farthest
const SHOW = [0, 0.45, 1, 0.85, 0.6, 0.35, 0];

/* Each opening is a layer of its own that is only moved and resized, and only when the question changes: nothing
   here repaints the screen while the person reads, which a modest computer would feel. */
export function ObRings({ depth, rushing }: { depth: number; rushing: boolean }) {
  return (
    <div className={`ob-rings ${rushing ? "is-rushing" : ""}`} aria-hidden>
      {SHOW.map((show, n) => {
        const i = depth - 1 + n; // an opening keeps its number as we move past it
        return (
          <div key={i} className="ob-ringlayer" style={{ transform: `rotate(${i * 17}deg) scale(${(7 * Math.pow(0.63, n)).toFixed(3)})`, opacity: show }}>
            <svg viewBox="-500 -500 1000 1000">
              <path className="ob-body" d={PATH} />
              <path className={`ob-lip ${i % 3 === 0 ? "is-mint" : ""}`} d={PATH} />
            </svg>
          </div>
        );
      })}
    </div>
  );
}

/** The mark that keeps the person company: turns with every step and wobbles when something is picked. */
export function ObGuide({ step, answers }: { step: number; answers: unknown }) {
  const img = useRef<HTMLImageElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    img.current?.animate?.(
      [{ scale: "1 1" }, { scale: "1.24 0.78" }, { scale: "0.9 1.14" }, { scale: "1.05 0.96" }, { scale: "1 1" }],
      { duration: 620, easing: "ease-out" },
    );
  }, [answers]);
  return (
    <div className="ob-guide" aria-hidden>
      <span>
        <img ref={img} src="/logo-mark-light.webp" alt="" draggable={false} style={{ rotate: `${(step - 2) * 120}deg` }} />
      </span>
    </div>
  );
}
