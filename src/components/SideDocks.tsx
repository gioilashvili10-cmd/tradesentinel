import { memo } from "react";
import { DockTrackers } from "@/components/DockTrackers";

/** The docks on the left and right screen edges, with their trackers. */
export const SideDocks = memo(function SideDocks() {
  return <DockTrackers />;
});
