import { useId } from "react";
import chain from "./chain.png";

/**
 * The chain picture chosen for the Links page (from icons8). It is used as a stencil, so it takes whatever paint it is
 * given and follows the theme like the other menu icons. Draw inside a 24 x 24 svg.
 */
export function ChainShape({ fill }: { fill: string }) {
  const id = `chain-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24" style={{ maskType: "alpha" }}>
        <image href={chain} x="1.6" y="1.6" width="20.8" height="20.8" />
      </mask>
      <rect width="24" height="24" fill={fill} mask={`url(#${id})`} />
    </>
  );
}

export function ChainIcon({ className }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <ChainShape fill="currentColor" />
    </svg>
  );
}
