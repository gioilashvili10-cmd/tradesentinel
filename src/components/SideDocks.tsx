import { memo } from "react";
import { DockArt, REST } from "@/components/DockArt";
import { DockTrackers } from "@/components/DockTrackers";

/**
 * The docks that grow out of the left and right screen edges, with soft concave necks. The grab bar beside each pulls
 * out its trackers (DockTrackers).
 */
function Dock({ side }: { side: "left" | "right" }) {
  return (
    <svg className={`sd sd-${side}`} viewBox={`0 0 ${REST.width} ${REST.height}`} aria-hidden focusable="false">
      <DockArt shape={REST} side={side} />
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
