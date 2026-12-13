import { MARK_COLORS, PIN, pinDir, pinPath, tint, withAlpha } from "@/lib/tradeLine";

/**
 * The entry / exit marker of the share-card price line: a map pin whose tip is the point of the line. A sell hangs above
 * its point, a buy sits below it (like the arrows a chart draws over highs and under lows). The head holds the letter in a
 * dark disc. Centred on the anchor (0,0) — the caller translates it onto the point. The canvas export draws the identical
 * shape in shareCanvas.drawPin.
 */
export function SignalPin({ id, r, side }: { id: string; r: number; col?: string; side: string }) {
  // a buy is green and a sell is red, whichever of entry / exit it is
  const col = side === "B" ? MARK_COLORS.entry : MARK_COLORS.exit;
  const R = r * PIN.k;
  const dir = pinDir(side);
  const cy = dir * PIN.d * R;
  const rim = Math.max(1.2, R * 0.08);
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-body`} gradientUnits="userSpaceOnUse" x1="0" y1={cy - R} x2="0" y2={cy + R}>
          <stop offset="0" stopColor={tint(col, 0.4)} />
          <stop offset="0.55" stopColor={col} />
          <stop offset="1" stopColor={tint(col, -0.4)} />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="0" cy={cy} r="1" gradientUnits="userSpaceOnUse" gradientTransform={`translate(0 ${cy}) scale(${R * 2.4}) translate(0 ${-cy})`}>
          <stop offset="0" stopColor={withAlpha(col, 0.4)} />
          <stop offset="0.5" stopColor={withAlpha(col, 0.12)} />
          <stop offset="1" stopColor={withAlpha(col, 0)} />
        </radialGradient>
      </defs>
      <circle cx={0} cy={cy} r={R * 2.4} fill={`url(#${id}-glow)`} />
      <circle r={R * 0.62} fill="none" stroke={withAlpha(col, 0.5)} strokeWidth={Math.max(1, R * 0.07)} />
      <path d={pinPath(R, dir)} fill={`url(#${id}-body)`} stroke="rgba(255,255,255,0.82)" strokeWidth={rim} strokeLinejoin="round" />
      <circle cx={0} cy={cy} r={R * PIN.inner} fill="rgba(7,10,9,0.9)" />
      <text x={0} y={cy} dy="0.02em" textAnchor="middle" dominantBaseline="central" fill={tint(col, 0.5)} fontSize={R * 0.98} fontWeight={800} fontFamily="'Plus Jakarta Sans','Inter',system-ui,sans-serif">
        {side}
      </text>
      <circle r={Math.max(2, R * 0.16)} fill="#ffffff" stroke={col} strokeWidth={Math.max(1, R * 0.07)} />
    </g>
  );
}
