import { memo } from "react";

/**
 * Soft (neumorphic) docks that grow out of the left and right screen edges, with concave necks and a round knob below
 * (a raised arc at rest, the full button under the pointer). They are the colour of the page itself and only their
 * shadow and highlight draw them. Empty for now: the icons come later.
 * Drawn once for the right edge; the left one is its mirror image.
 */
// the body runs a little past the screen edge, so no hairline can open between the two, even mid-animation
const DOCK =
  "M278 0C278 90 228 152 143 153C78 154 0 190 0 290V1290C0 1390 63 1432 138 1434C223 1436 278 1490 278 1585H340V0H278Z";

function Dock({ side }: { side: "left" | "right" }) {
  // an SVG filter (not a CSS one) so the small raised parts look the same in every browser
  const lift = `sd-lift-${side}`;
  return (
    <svg className={`sd sd-${side}`} viewBox="0 0 278 1670" aria-hidden focusable="false">
      <defs>
        <filter id={lift} filterUnits="userSpaceOnUse" x="-80" y="1380" width="480" height="380">
          <feDropShadow className="sd-lift-hi" dx="-10" dy="-10" stdDeviation="10" />
          <feDropShadow className="sd-lift-lo" dx="12" dy="16" stdDeviation="14" />
        </filter>
      </defs>
      <g transform={side === "left" ? "matrix(-1 0 0 1 278 0)" : undefined}>
        <path className="sd-body" d={DOCK} />
        <g className="sd-knob">
          <circle className="sd-hit" cx="138" cy="1562" r="104" />
          <path className="sd-arc" d="M123 1487A103 103 0 0 1 226 1590" filter={`url(#${lift})`} />
          <circle className="sd-button" cx="138" cy="1562" r="97" filter={`url(#${lift})`} />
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
