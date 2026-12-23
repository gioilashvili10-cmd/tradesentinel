import { memo } from "react";

/**
 * Black docks that grow out of the left and right screen edges, with soft concave necks and a round knob below
 * (a small arc at rest, the full button under the pointer). Empty for now: the icons come later.
 * Drawn once for the right edge; the left one is its mirror image.
 */
const RIM =
  "M278 0C278 90 228 152 143 153C78 154 0 190 0 290V1290C0 1390 63 1432 138 1434C223 1436 278 1490 278 1585";
// the black runs a little past the screen edge, so no hairline can open between the two, even mid-animation
const DOCK = `${RIM}H340V0H278Z`;
// the brighter patch that travels under the edge: a long faint tail, a middle and a short head
const COMET = ["sd-tail", "sd-mid", "sd-head"];

function Dock({ side }: { side: "left" | "right" }) {
  return (
    <svg className={`sd sd-${side}`} viewBox="0 0 278 1670" aria-hidden focusable="false">
      <g transform={side === "left" ? "matrix(-1 0 0 1 278 0)" : undefined}>
        {/* everything here lies UNDER the black shape, so only the light that spills past its edge is seen */}
        <g className="sd-under">
          <path className="sd-shade" d={DOCK} />
          <g className="sd-steady">
            <path className="sd-bloom" d={RIM} />
            <path className="sd-edge" d={RIM} />
          </g>
          <g className="sd-travel">
            {COMET.map((part) => (
              <path key={part} className={`sd-comet ${part}`} d={RIM} pathLength={100} />
            ))}
          </g>
        </g>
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
