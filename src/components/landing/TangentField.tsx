import { useMemo } from "react";

/**
 * "Tangent field" — the Velocity hero artwork. Static, generative, monochrome.
 * Velocity is a vector that always points along the tangent of the path; here 240 of those vectors are drawn
 * along an inward spiral, long and bright near the head (where the dot is) and short and faint in its wake.
 * Same idea as the logo, drawn as hairlines.
 */
export function TangentField({ className, count = 240, bezel = true }: { className?: string; count?: number; bezel?: boolean }) {
  const { buckets, head } = useMemo(() => {
    const B = 6;
    const parts: string[][] = Array.from({ length: B }, () => []);
    const R0 = 300, R1 = 196;
    const span = Math.PI * 2 * 1.02;
    const th0 = -Math.PI * 0.2;
    let hx = 0, hy = 0;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const a = th0 - t * span;
      const r = R0 - (R0 - R1) * Math.pow(t, 0.9);
      const x = r * Math.cos(a), y = r * Math.sin(a);
      // tangent direction (clockwise on screen)
      const tx = -Math.sin(a), ty = Math.cos(a);
      const len = 14 + 190 * Math.pow(1 - t, 1.6);
      if (i === 0) { hx = x; hy = y; }
      const bucket = Math.min(B - 1, Math.floor((1 - t) * B));
      parts[bucket].push(`M${x.toFixed(1)} ${y.toFixed(1)}l${(tx * len).toFixed(1)} ${(ty * len).toFixed(1)}`);
    }
    return { buckets: parts.map((p) => p.join("")), head: { x: hx, y: hy } };
  }, [count]);

  const ticks = useMemo(() => {
    const out: string[] = [];
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      const major = i % 15 === 0;
      const r0 = 352, r1 = major ? 330 : 342;
      out.push(`M${(r0 * Math.cos(a)).toFixed(1)} ${(r0 * Math.sin(a)).toFixed(1)}L${(r1 * Math.cos(a)).toFixed(1)} ${(r1 * Math.sin(a)).toFixed(1)}`);
    }
    return out.join("");
  }, []);

  return (
    <svg viewBox="-380 -380 760 760" className={className} aria-hidden fill="none" strokeLinecap="round">
      {bezel && (
        <g className="lp-art-bezel">
          <circle r="358" stroke="#fff" strokeOpacity="0.1" strokeWidth="0.8" />
          <path d={ticks} stroke="#fff" strokeOpacity="0.22" strokeWidth="0.8" />
        </g>
      )}
      <g className="lp-art-spin">
        <circle r="300" stroke="#fff" strokeOpacity="0.07" strokeWidth="1" />
        {buckets.map((d, i) => (
          <path key={i} d={d} stroke="#fff" strokeOpacity={0.1 + (0.5 * i) / (buckets.length - 1)} strokeWidth="0.7" />
        ))}
        <circle cx={head.x} cy={head.y} r="26" stroke="#fff" strokeOpacity="0.16" strokeWidth="0.8" />
        <circle cx={head.x} cy={head.y} r="46" stroke="#fff" strokeOpacity="0.07" strokeWidth="0.8" />
        <circle cx={head.x} cy={head.y} r="9" fill="#fff" />
        <circle className="lp-ripple" cx={head.x} cy={head.y} r="12" stroke="#fff" strokeWidth="0.9" />
        <circle className="lp-ripple lp-ripple-b" cx={head.x} cy={head.y} r="12" stroke="#fff" strokeWidth="0.9" />
      </g>
    </svg>
  );
}
