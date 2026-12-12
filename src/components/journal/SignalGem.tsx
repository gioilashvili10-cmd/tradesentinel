import { GEM, gemPath, tint, withAlpha } from "@/lib/tradeLine";

/**
 * The entry / exit marker of the share-card price line: a faceted diamond ("signal gem") inside a thin ring with
 * four reticle ticks and a soft glow. Centred on (0,0) — the caller translates it onto the point of the line.
 * The canvas export draws the identical shape in shareCanvas.drawGem.
 */
export function SignalGem({ id, r, col, ink, side, px }: { id: string; r: number; col: string; ink: string; side: string; px: (n: number) => number }) {
  const h = GEM.half * r;
  const tw = Math.max(1.3, r * 0.1);
  const ticks: Array<[number, number]> = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-body`} gradientUnits="userSpaceOnUse" x1="0" y1={-h} x2="0" y2={h}>
          <stop offset="0" stopColor={tint(col, 0.42)} />
          <stop offset="0.5" stopColor={col} />
          <stop offset="1" stopColor={tint(col, -0.42)} />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform={`scale(${r * GEM.glow})`}>
          <stop offset="0" stopColor={withAlpha(col, 0.42)} />
          <stop offset="0.45" stopColor={withAlpha(col, 0.14)} />
          <stop offset="1" stopColor={withAlpha(col, 0)} />
        </radialGradient>
      </defs>
      <circle r={r * GEM.glow} fill={`url(#${id}-glow)`} />
      <circle r={r * GEM.ring} fill="none" stroke={withAlpha(col, 0.42)} strokeWidth={Math.max(1, r * 0.06)} />
      {ticks.map(([tx, ty], i) => (
        <line key={i} x1={tx * r * GEM.tickA} y1={ty * r * GEM.tickA} x2={tx * r * GEM.tickB} y2={ty * r * GEM.tickB} stroke={tint(col, 0.25)} strokeWidth={tw} strokeLinecap="round" />
      ))}
      <path d={gemPath(r)} fill={`url(#${id}-body)`} stroke="rgba(255,255,255,0.78)" strokeWidth={Math.max(1.2, r * 0.07)} strokeLinejoin="round" />
      <path d={gemPath(r * 0.72)} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={Math.max(1, r * 0.05)} strokeLinejoin="round" />
      <text textAnchor="middle" dominantBaseline="central" y={px(1)} fill={ink} fontSize={r * 1.1} fontWeight={800} fontFamily="'Plus Jakarta Sans','Inter',system-ui,sans-serif">
        {side}
      </text>
    </g>
  );
}
