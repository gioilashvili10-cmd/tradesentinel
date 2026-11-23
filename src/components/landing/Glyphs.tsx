import { useEffect, useRef, type ReactNode } from "react";
import { prefersReducedMotion } from "./hooks";

/**
 * Bespoke line pictograms for the feature index — drawn as small instruments (gauge, ledger, tally ring…) in
 * 1px technical line so they read as part of the product, not as a stock icon set. Each one has a quiet
 * hover state: strokes redraw themselves, needles and playheads move once.
 */

const ring = (n: number, r0: number, r1: number, cx: number, cy: number, a0: number, a1: number, major = 2) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    const rr = i % major === 0 ? r0 - 2 : r0;
    return <line key={i} className="gl-d" pathLength={1} x1={cx + Math.cos(a) * rr} y1={cy + Math.sin(a) * rr} x2={cx + Math.cos(a) * r1} y2={cy + Math.sin(a) * r1} />;
  });

const GLYPHS: Record<string, ReactNode> = {
  // 01 — gauge with a needle
  gauge: (
    <>
      {ring(8, 20, 24, 32, 44, 180, 360)}
      <path className="gl-d" pathLength={1} d="M8 44A24 24 0 0 1 56 44" />
      <path className="gl-d" pathLength={1} d="M6 50H58" />
      <g className="gl-needle"><line x1="32" y1="44" x2="32" y2="25" /></g>
      <circle cx="32" cy="44" r="2.2" />
    </>
  ),
  // 02 — ledger with a cursor
  ledger: (
    <>
      <path className="gl-d" pathLength={1} d="M18 10V54" />
      {[16, 26, 36, 46].map((y, i) => <path key={y} className="gl-d" pathLength={1} d={`M10 ${y}H${[54, 46, 40, 50][i]}`} />)}
      <circle cx="14" cy="26" r="1.6" />
      <line className="gl-cursor" x1="44" y1="31" x2="44" y2="41" />
    </>
  ),
  // 03 — a month as a dot matrix, a few days lit
  matrix: (
    <>
      {Array.from({ length: 35 }, (_, k) => {
        const i = k % 7, j = Math.floor(k / 7);
        const lit = [3, 9, 10, 17, 18, 19, 24, 31].includes(k);
        const hot = k === 18;
        return <circle key={k} cx={11 + i * 7} cy={13 + j * 9.5} r={hot ? 3 : lit ? 2.3 : 1} className={hot ? "gl-fill" : lit ? "gl-pulse" : "gl-dot"} />;
      })}
    </>
  ),
  // 04 — ranked bars either side of zero
  bars: (
    <>
      <path className="gl-d" pathLength={1} d="M6 34H58" />
      {[[13, -22], [22, -15], [31, -9], [40, 7], [49, 12]].map(([x, h]) => (
        <rect key={x} className="gl-d" pathLength={1} x={x - 3} y={h < 0 ? 34 + h : 34} width="6" height={Math.abs(h)} />
      ))}
    </>
  ),
  // 05 — candles with a playhead
  candles: (
    <>
      {[[14, 12, 46, 22, 34], [28, 20, 52, 30, 42], [42, 8, 40, 14, 26]].map(([x, a, b, c, d]) => (
        <g key={x}><line className="gl-d" pathLength={1} x1={x} y1={a} x2={x} y2={b} /><rect className="gl-d" pathLength={1} x={x - 4} y={c} width="8" height={d - c} /></g>
      ))}
      <g className="gl-play"><line x1="0" y1="6" x2="0" y2="58" strokeDasharray="2 3" /><path d="M-3 4h6l-3 5z" /></g>
    </>
  ),
  // 06 — a tally ring (a streak)
  tally: (
    <>
      {Array.from({ length: 24 }, (_, i) => {
        const a = ((i * 15 - 90) * Math.PI) / 180, on = i < 17;
        return <line key={i} className={on ? "gl-d gl-on" : "gl-d"} pathLength={1} x1={32 + Math.cos(a) * (on ? 17 : 19)} y1={32 + Math.sin(a) * (on ? 17 : 19)} x2={32 + Math.cos(a) * 24} y2={32 + Math.sin(a) * 24} />;
      })}
      <path className="gl-d" pathLength={1} d="M24.5 33l5 5 10-11" />
    </>
  ),
  // 07 — the curve that bends where a decision was made
  bend: (
    <>
      <path d="M6 46H58" strokeDasharray="1 3" />
      <path className="gl-d" pathLength={1} d="M6 46C20 46 24 42 30 35S44 19 58 15" />
      <path className="gl-d" pathLength={1} d="M30 35V9" />
      <path className="gl-d" pathLength={1} d="M30 9h12l-4 4 4 4H30" />
    </>
  ),
  // 08 — a hatched half-disc (engraver's shading)
  hatch: (
    <>
      <circle className="gl-d" pathLength={1} cx="32" cy="32" r="22" />
      {Array.from({ length: 12 }, (_, i) => {
        const x = 12 + i * 1.7 + i * 0.9; // 12 … ~32
        const dx = x - 32, h = Math.sqrt(Math.max(0, 22 * 22 - dx * dx));
        return h > 1 ? <line key={i} className="gl-d" pathLength={1} x1={x} y1={32 - h} x2={x} y2={32 + h} /> : null;
      })}
      <path className="gl-d" pathLength={1} d="M32 10V54" />
    </>
  ),
};

export const GLYPH_KEYS = Object.keys(GLYPHS);

export function Glyph({ name, className = "" }: { name: string; className?: string }) {
  return (
    <svg className={`lp-glyph ${className}`} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden>
      {GLYPHS[name]}
    </svg>
  );
}

/**
 * The definition, drawn: a point travels a closed orbit, quickening and slowing. Its velocity vector always lies
 * along the tangent — it turns with the path and grows with the speed — and a small arc measures the heading.
 * Driven by one rAF loop writing attributes directly (no React re-renders); paused off-screen; static when motion is reduced.
 */
const CX = 280, CY = 150;
const orbit = (u: number, k = 1) => [
  CX + 210 * k * Math.cos(u) * (1 + 0.07 * Math.cos(2 * u)),
  CY + (92 * Math.sin(u) + 16 * Math.sin(2 * u + 0.6)) * k,
] as const;
// angular rate: slower on the far ends, quicker through the middle, so |v| visibly breathes
const rate = (u: number) => 0.2 * (1 + 0.55 * Math.cos(2 * u + 0.5));
const ringPath = (k: number) => {
  let d = "";
  for (let i = 0; i < 160; i++) { const [x, y] = orbit((i / 160) * Math.PI * 2, k); d += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`; }
  return d + "Z";
};
const RINGS = [1, 0.8, 0.6, 0.4].map((k) => ({ k, d: ringPath(k) }));
const TRAIL = 22;

export function VelocityDiagram() {
  const svg = useRef<SVGSVGElement>(null);
  const body = useRef<SVGGElement>(null);
  const shaft = useRef<SVGPathElement>(null);
  const arc = useRef<SVGPathElement>(null);
  const trail = useRef<SVGGElement>(null);
  const hd = useRef<SVGTextElement>(null);
  const sp = useRef<SVGTextElement>(null);

  useEffect(() => {
    const root = svg.current;
    if (!root) return;
    const still = prefersReducedMotion();
    const dots = Array.from(trail.current?.children ?? []) as SVGCircleElement[];
    let u = 5.2, last = 0, raf = 0, visible = true;
    const hist: (readonly [number, number])[] = [];

    const frame = (dt: number) => {
      u += rate(u) * dt;
      const [x, y] = orbit(u);
      const e = 0.002, [x2, y2] = orbit(u + e);
      const vx = (x2 - x) / e * rate(u), vy = (y2 - y) / e * rate(u);
      const v = Math.hypot(vx, vy), ang = Math.atan2(vy, vx);
      const len = 34 + (v / 70) * 78; // 70 ≈ top speed in px/s
      body.current?.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(ang * 180 / Math.PI).toFixed(2)})`);
      shaft.current?.setAttribute("d", `M0 0H${len.toFixed(1)}M${len.toFixed(1)} 0l-11-5M${len.toFixed(1)} 0l-11 5`);
      // heading arc, measured from the horizontal
      const r = 26, ex = r * Math.cos(ang), ey = r * Math.sin(ang), sweep = ang >= 0 ? 1 : 0;
      arc.current?.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      arc.current?.setAttribute("d", `M${r} 0A${r} ${r} 0 0 ${sweep} ${ex.toFixed(2)} ${ey.toFixed(2)}`);
      hist.unshift([x, y]); if (hist.length > TRAIL * 5) hist.length = TRAIL * 5;
      dots.forEach((c, i) => { const h = hist[Math.min(hist.length - 1, i * 5)]; if (h) { c.setAttribute("cx", h[0].toFixed(1)); c.setAttribute("cy", h[1].toFixed(1)); } });
      const deg = ((ang * 180) / Math.PI + 360) % 360;
      if (hd.current) hd.current.textContent = `DIR ${String(Math.round(deg)).padStart(3, "0")}°`;
      if (sp.current) sp.current.textContent = `SPD ${(v / 58).toFixed(2)}`;
    };

    if (still) { frame(0); return; }
    const loop = (now: number) => { raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (now - last) / 1000); last = now; frame(dt); };
    const start = () => { if (raf || !visible || document.hidden) return; last = performance.now(); raf = requestAnimationFrame(loop); };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    const io = new IntersectionObserver((es) => { visible = es.some((x) => x.isIntersecting); visible ? start() : stop(); });
    io.observe(root);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);
    start();
    return () => { stop(); io.disconnect(); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  return (
    <svg ref={svg} className="lp-veldiag" viewBox="0 0 560 300" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden>
      <path d="M14 150H546M280 14V286" strokeDasharray="1 5" opacity="0.3" />
      {RINGS.map((r, i) => <path key={r.k} d={r.d} opacity={i === 0 ? 0.42 : 0.14 + i * 0.02} strokeDasharray={i === 0 ? undefined : "2 4"} />)}
      <g stroke="none" fill="currentColor" ref={trail}>
        {Array.from({ length: TRAIL }, (_, i) => <circle key={i} r={Math.max(0.5, 2.6 - i * 0.11)} opacity={0.5 * (1 - i / TRAIL)} cx={-10} cy={-10} />)}
      </g>
      <path ref={arc} d="M26 0A26 26 0 0 1 26 0" opacity="0.55" strokeWidth="0.8" />
      <g ref={body}>
        <path ref={shaft} d="M0 0H70M70 0l-11-5M70 0l-11 5" strokeWidth="1.4" />
        <circle r="4" fill="currentColor" stroke="none" />
      </g>
      <g className="lp-mono" fill="currentColor" stroke="none" fontSize="9" letterSpacing="1.6" opacity="0.5">
        <text ref={hd} x="20" y="284">DIR 000°</text>
        <text ref={sp} x="540" y="284" textAnchor="end">SPD 0.00</text>
      </g>
    </svg>
  );
}
