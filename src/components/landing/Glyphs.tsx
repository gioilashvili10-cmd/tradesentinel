import type { ReactNode } from "react";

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
 * The definition, drawn: a point travels a closed path and its velocity vector always lies along the tangent.
 * Plain SVG + SMIL (no script): the arrow turns by itself because the motion path says so, and three ghosts trail behind.
 */
function loopPath(): string {
  const pts: string[] = [];
  const N = 180;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    const x = 280 + 210 * Math.cos(t) * (1 + 0.07 * Math.cos(2 * t));
    const y = 150 + 92 * Math.sin(t) + 16 * Math.sin(2 * t + 0.6);
    pts.push(`${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join("") + "Z";
}
const LOOP = loopPath();

export function VelocityDiagram() {
  const dur = "26s";
  return (
    <svg className="lp-veldiag" viewBox="0 0 560 300" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden>
      <path d="M20 150H540M280 20V280" strokeDasharray="1 5" opacity="0.35" />
      <path d={LOOP} opacity="0.28" />
      {[-1.1, -0.7, -0.35].map((b, i) => (
        <circle key={b} r={2.4 - i * 0.5} fill="currentColor" stroke="none" opacity={0.5 - i * 0.14}>
          <animateMotion dur={dur} repeatCount="indefinite" path={LOOP} begin={`${b}s`} />
        </circle>
      ))}
      <g>
        <animateMotion dur={dur} repeatCount="indefinite" path={LOOP} rotate="auto" />
        <circle r="4" fill="currentColor" stroke="none" />
        <path d="M0 0H96M96 0l-13-6M96 0l-13 6" strokeWidth="1.4" />
        {[12, 24, 36, 48, 60, 72].map((x) => <path key={x} d={`M${x} 0v-4.5`} opacity="0.6" />)}
        <path d="M0-12V12" opacity="0.45" strokeDasharray="2 2" />
      </g>
    </svg>
  );
}
