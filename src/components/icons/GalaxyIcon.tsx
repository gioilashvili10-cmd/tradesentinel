import type { SVGProps } from "react";

/**
 * Galaxy mark: a black hole seen the way the page draws it — the shadow ringed by light, two lensed arcs above and below,
 * and the thin tapered accretion streak crossing in front. Drop-in for a lucide icon (inherits colour and stroke width).
 */
export function GalaxyIcon({ strokeWidth = 1.6, ...props }: SVGProps<SVGSVGElement>) {
  const sw = Number(strokeWidth);
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <g transform="rotate(-12 12 12)">
        <circle cx="12" cy="12" r="5.2" strokeWidth={sw * 0.92} />
        <path d="M6.4 5.4A8.2 8.2 0 0 1 17.6 5.4M6.4 18.6A8.2 8.2 0 0 0 17.6 18.6" strokeWidth={sw * 0.65} opacity={0.5} />
        <path d="M0.6 12Q12 10.5 23.4 12Q12 13.5 0.6 12Z" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}
