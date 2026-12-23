import { memo } from "react";

/**
 * Black docks that grow out of the left and right screen edges, with soft concave necks and a round knob below
 * (a small arc at rest, the full button under the pointer). Empty for now: the icons come later.
 * Drawn once for the right edge; the left one is its mirror image.
 */
const DOCK =
  "M278 0C278 90 228 152 143 153C78 154 0 190 0 290V1290C0 1390 63 1432 138 1434C223 1436 278 1490 278 1585Z";

function Dock({ side }: { side: "left" | "right" }) {
  return (
    <svg className={`sd sd-${side}`} viewBox="0 0 278 1670" aria-hidden focusable="false">
      <g transform={side === "left" ? "matrix(-1 0 0 1 278 0)" : undefined}>
        <path className="sd-body" d={DOCK} />
        <g className="sd-knob">
          <circle className="sd-hit" cx="138" cy="1562" r="104" />
          <path className="sd-arc" d="M123 1487A103 103 0 0 1 226 1590" />
          <circle className="sd-button" cx="138" cy="1562" r="97" />
        </g>
      </g>
    </svg>
  );
}

export const SideDocks = memo(function SideDocks() {
  return (
    <>
      <Dock side="left" />
      <Dock side="right" />
    </>
  );
});
