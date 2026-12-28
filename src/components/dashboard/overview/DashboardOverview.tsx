import { useEffect, useRef, useState } from "react";
import { onDisciplineChange } from "@/lib/discipline";
import type { Trade } from "@/lib/trades";
import { NewsStream } from "./NewsStream";
import { PlaybookCard } from "./PlaybookCard";
import { PnlTrajectory } from "./PnlTrajectory";
import { RecentList } from "./RecentList";
import { StatCards } from "./StatCards";
import { TraderRadar } from "./TraderRadar";
import { useUnfold } from "./useUnfold";
import "./overview.css";

/** Everything under the big P&L figure: four statistics, then radar / trajectory / playbook, news and recent trades. */
export function DashboardOverview({ trades, still }: { trades: Trade[]; still?: boolean }) {
  const [, redraw] = useState(0);
  useEffect(() => onDisciplineChange(() => redraw((n) => n + 1)), []);
  const wrap = useRef<HTMLDivElement>(null);
  useUnfold(wrap, still);
  return (
    <div className="db-wrap" ref={wrap}>
      <StatCards trades={trades} />
      <div className="db-grid">
        <div className="db-col db-col-a">
          <TraderRadar trades={trades} />
          <NewsStream />
        </div>
        <div className="db-col db-col-b">
          <PnlTrajectory trades={trades} />
          <RecentList trades={trades} />
        </div>
        <div className="db-col db-col-c">
          <PlaybookCard trades={trades} />
        </div>
      </div>
    </div>
  );
}
