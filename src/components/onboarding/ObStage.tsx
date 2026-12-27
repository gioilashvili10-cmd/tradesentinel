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
const SHOW = [0, 0.4, 0.75, 1, 0.9, 0.75, 0.6, 0.45, 0.3, 0];

export function ObRings({ depth, rushing }: { depth: number; rushing: boolean }) {
  return (
    <div className={`ob-rings ${rushing ? "is-rushing" : ""}`} aria-hidden>
      <svg viewBox="-500 -500 1000 1000" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="ob-lip" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".55" />
            <stop offset=".5" stopColor="#fff" stopOpacity=".06" />
            <stop offset="1" stopColor="#fff" stopOpacity=".28" />
          </linearGradient>
          <linearGradient id="ob-lip-mint" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2fe0a8" stopOpacity=".08" />
            <stop offset="1" stopColor="#2fe0a8" stopOpacity=".9" />
          </linearGradient>
        </defs>
        <g className="ob-turning">
          {SHOW.map((show, n) => {
            const i = depth - 1 + n; // an opening keeps its number as we move past it
            return (
              <g key={i} style={{ transform: `rotate(${i * 17}deg) scale(${(7.2 * Math.pow(0.69, n)).toFixed(3)})`, opacity: show }}>
                <path className="ob-body" d={PATH} vectorEffect="non-scaling-stroke" />
                <path className="ob-lip" d={PATH} vectorEffect="non-scaling-stroke" stroke={`url(#${i % 3 === 0 ? "ob-lip-mint" : "ob-lip"})`} />
              </g>
            );
          })}
        </g>
      </svg>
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
