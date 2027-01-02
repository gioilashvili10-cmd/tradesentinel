import { useEffect, useRef, useState } from "react";
import { onDisciplineChange } from "@/lib/discipline";
import type { Trade } from "@/lib/trades";
import { PlaybookCard } from "./PlaybookCard";
import { PnlTrajectory } from "./PnlTrajectory";
import { StatCards } from "./StatCards";
import { TraderRadar } from "./TraderRadar";
import { useUnfold } from "./useUnfold";
import "./overview.css";

/**
 * The statistics page's cards. They are the dashboard's own components, not copies, so whatever Appearance does to them
 * there it does here too.
 */
export function StatisticsOverview({ trades }: { trades: Trade[] }) {
  const [, redraw] = useState(0);
  useEffect(() => onDisciplineChange(() => redraw((n) => n + 1)), []);
  const wrap = useRef<HTMLDivElement>(null);
  useUnfold(wrap, false, false);
  return (
    <div className="db-wrap" ref={wrap}>
      <StatCards trades={trades} />
      <div className="db-grid db-grid-stats">
        <TraderRadar trades={trades} />
        <PnlTrajectory trades={trades} />
        <PlaybookCard trades={trades} />
      </div>
    </div>
  );
}
