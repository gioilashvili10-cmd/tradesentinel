import type { SVGProps } from "react";

/** Black hole mark for Galaxy: a lensed ring crossed by a tilted accretion streak. Drop-in for a lucide icon. */
export function GalaxyIcon({ strokeWidth = 1.8, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <circle cx="12" cy="12" r="6.4" />
      <path d="M2 15.6C8.2 13.6 16 10.6 22 8.2" />
    </svg>
  );
}
