import { memo, useEffect, useState } from "react";
import { ChevronsLeft, ChevronsRight } from "lucide-react";

/**
 * Soft (neumorphic) docks that grow out of the left and right screen edges, with concave necks and a round knob below
 * (a raised arc at rest, the full button under the pointer). They are the colour of the page itself and only their
 * shadow and highlight draw them. Each carries a small chevron button that slides a card (empty for now) out of its side.
 * Drawn once for the right edge; the left one is its mirror image.
 */
// the body runs a little past the screen edge, so no hairline can open between the two, even mid-animation
const DOCK =
  "M278 0C278 90 228 152 143 153C78 154 0 190 0 290V1290C0 1390 63 1432 138 1434C223 1436 278 1490 278 1585H340V0H278Z";

type Side = "left" | "right";

function Dock({ side }: { side: Side }) {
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
  // one card at a time: opening one side puts the other away
  const [open, setOpen] = useState<Side | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(".sd-card, .sd-toggle")) setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <>
      {(["left", "right"] as const).map((side) => {
        const isOpen = open === side;
        // the arrows point the way the card will move: out into the page, then back to the edge
        const Arrows = (side === "left") === isOpen ? ChevronsLeft : ChevronsRight;
        return (
          <div key={side}>
            <aside id={`sd-card-${side}`} className={`sd-card sd-card-${side} ${isOpen ? "is-open" : ""}`} aria-hidden={!isOpen} />
            <Dock side={side} />
            <button
              type="button"
              className={`sd-toggle sd-toggle-${side}`}
              onClick={() => setOpen(isOpen ? null : side)}
              aria-expanded={isOpen}
              aria-controls={`sd-card-${side}`}
              aria-label={`${isOpen ? "Close" : "Open"} ${side} panel`}
            >
              <Arrows aria-hidden strokeWidth={2} />
            </button>
          </div>
        );
      })}
    </>
  );
});
