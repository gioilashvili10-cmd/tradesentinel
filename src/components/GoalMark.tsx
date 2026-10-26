import type { SVGProps } from "react";

/** Trade Sentinel's own goal mark: a climb that ends in a pennant. Stroke follows currentColor. */
export function GoalMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d="M3 20h18" opacity="0.35" />
      <path d="M4 17l4.5-5 3.5 3L17 8" />
      <path d="M17 8V3.2" />
      <path d="M17 3.2l4 1.6-4 1.6" fill="currentColor" fillOpacity="0.9" />
    </svg>
  );
}
