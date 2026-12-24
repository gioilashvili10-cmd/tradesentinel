import { memo } from "react";
import { DockArt, REST } from "@/components/DockArt";
import { DockTrackers } from "@/components/DockTrackers";

/**
 * Black docks that grow out of the left and right screen edges, with soft concave necks and a round knob below
 * (a small arc at rest, the full button under the pointer). The « key on each opens its trackers (DockTrackers).
 */
function Dock({ side }: { side: "left" | "right" }) {
  return (
    <svg className={`sd sd-${side}`} viewBox={`0 0 ${REST.width} ${REST.height}`} aria-hidden focusable="false">
      <DockArt shape={REST} side={side} />
      <g className="sd-knob" transform={side === "left" ? `matrix(-1 0 0 1 ${REST.width} 0)` : undefined}>
        <circle className="sd-hit" cx="138" cy="1562" r="104" />
        <path className="sd-arc" d="M123 1487A103 103 0 0 1 226 1590" />
        <circle className="sd-button" cx="138" cy="1562" r="97" />
      </g>
    </svg>
  );
}

export const SideDocks = memo(function SideDocks() {
  return (
    <>
      <Dock side="left" />
      <Dock side="right" />
      <DockTrackers />
    </>
  );
});
