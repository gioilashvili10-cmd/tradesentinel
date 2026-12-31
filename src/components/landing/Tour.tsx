import { useState, type ReactNode } from "react";
import { VisJournal, VisAnalytics, VisReplay, VisDiscipline, VisShare } from "./Visuals";

type Tab = { id: string; label: string; title: ReactNode; body: string; bullets: string[]; pro?: boolean; vis: ReactNode };

const TABS: Tab[] = [
  {
    id: "journal", label: "Realm",
    title: <>Log it like a <em>professional.</em></>,
    body: "A fast entry form built for the way traders actually work, with everything you will want to review later.",
    bullets: ["Entry, exit, size, fees, R:R and P&L on every trade", "Screenshots, notes, and tags for setup, session and emotion", "Futures, forex, stocks, options and crypto", "Unlimited trades and unlimited accounts"],
    vis: <VisJournal />,
  },
  {
    id: "analytics", label: "Analytics",
    title: <>Find the <em>leak.</em></>,
    body: "Every setup, session and mood ranked in real R and real dollars, so what pays and what bleeds stops being a feeling.",
    bullets: ["Equity curve, win rate, profit factor and average R", "Performance by setup, weekday and tag", "Session breakdown (Realm+)", "Weekly and monthly reviews to close the loop"],
    vis: <VisAnalytics />,
  },
  {
    id: "calendar", label: "Calendar",
    title: <>See the month <em>at a glance.</em></>,
    body: "A daily P&L calendar where every green and red square opens the trades behind it.",
    bullets: ["Daily P&L with weekly totals", "Jump from any day straight into its trades", "Share card for your month, on a background you choose", "Dollars or R, your call"],
    vis: <VisShare />,
  },
  {
    id: "replay", label: "Replay", pro: true,
    title: <>Rehearse the <em>edge.</em></>,
    body: "Replay historical markets candle by candle, place trades with a real stop and target, and test an idea before it costs you a cent.",
    bullets: ["Step through historical candles bar by bar", "Place entries with a stop and a target", "Review the result like a live trade", "Practise a setup until it is boring"],
    vis: <VisReplay />,
  },
  {
    id: "discipline", label: "Discipline", pro: true,
    title: <>Hold the <em>line.</em></>,
    body: "Write your rules once. The checklist and the streak keep you honest on the days your discipline usually breaks.",
    bullets: ["Your own pre-session checklist", "Daily check-ins and streaks", "See consistency build over weeks", "Built to be used in under a minute"],
    vis: <VisDiscipline />,
  },
];

export function Tour() {
  const [i, setI] = useState(0);
  const t = TABS[i];
  return (
    <div className="lp-tour">
      <div className="lp-tabs" role="tablist">
        {TABS.map((x, k) => (
          <button key={x.id} role="tab" aria-selected={k === i} className={`lp-tab lp-mono ${k === i ? "is-on" : ""}`} onClick={() => setI(k)}>
            <span className="lp-faint">{String(k + 1).padStart(2, "0")}</span> {x.label}
            {x.pro && <sup>Realm+</sup>}
          </button>
        ))}
      </div>
      <div className="lp-tour-body" key={t.id}>
        <div className="lp-tour-text">
          <h3 className="lp-disp lp-bright">{t.title}</h3>
          <p className="lp-dim">{t.body}</p>
          <ul>
            {t.bullets.map((b) => (
              <li key={b} className="lp-dim"><i aria-hidden />{b}</li>
            ))}
          </ul>
          {t.pro && <p className="lp-mono lp-faint lp-tour-pro">Included in Realm+ · 14-day free trial on the monthly plan</p>}
        </div>
        <div className="lp-stage lp-tilt">
          <i className="lp-corner tl" /><i className="lp-corner tr" /><i className="lp-corner bl" /><i className="lp-corner br" />
          <div className="lp-stage-in">{t.vis}</div>
        </div>
      </div>
    </div>
  );
}
