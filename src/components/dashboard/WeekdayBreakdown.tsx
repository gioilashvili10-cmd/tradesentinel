import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { weekdayBreakdown, type WeekdayStat } from "@/lib/performance";
import type { Trade } from "@/lib/trades";

function money(n: number, sign = true) {
  const a = Math.abs(n);
  const s = a >= 10000 ? Math.round(a).toLocaleString("en-US") : a.toLocaleString("en-US", { maximumFractionDigits: a >= 1000 ? 0 : 2, minimumFractionDigits: 0 });
  return `${sign ? (n > 0 ? "+" : n < 0 ? "−" : "") : n < 0 ? "−" : ""}$${s}`;
}

/** Net P/L and win rate for each trading weekday: one pillar per day, bars growing up from / down to a shared zero line. */
export function WeekdayBreakdown({ trades }: { trades: Trade[] }) {
  const data = useMemo(() => weekdayBreakdown(trades), [trades]);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(r);
  }, []);

  const withData = data.filter((d) => d.count > 0);
  const best: WeekdayStat | null = withData.length ? withData.reduce((a, b) => (b.netPnL > a.netPnL ? b : a)) : null;
  const worst: WeekdayStat | null = withData.length > 1 ? withData.reduce((a, b) => (b.netPnL < a.netPnL ? b : a)) : null;

  // the zero line sits where it has to so every bar fits: all wins → bottom, all losses → top, mixed → between
  const hi = Math.max(0, ...data.map((d) => d.netPnL));
  const lo = Math.min(0, ...data.map((d) => d.netPnL));
  const span = hi - lo || 1;
  const zeroPct = hi === 0 && lo === 0 ? 100 : (hi / span) * 100; // distance of the zero line from the top, in %

  return (
    <Card className="dashboard-widget an-card">
      <div className="an-head">
        <div className="an-title">
          <span className="an-eyebrow">Weekday</span>
          <span className="an-sep" />
          <span className="an-sub">Net P/L and win rate by day</span>
        </div>
        <div className="an-flags">
          {best && best.netPnL > 0 && (
            <span className="an-flag an-flag-pos"><i /> Best <b>{best.day}</b> <span className="an-flag-n">{money(best.netPnL)}</span></span>
          )}
          {worst && worst.day !== best?.day && (
            <span className={`an-flag ${worst.netPnL < 0 ? "an-flag-neg" : "an-flag-flat"}`}><i /> Weakest <b>{worst.day}</b> <span className="an-flag-n">{money(worst.netPnL)}</span></span>
          )}
        </div>
      </div>

      <div className="wd-grid" role="list">
        {data.map((d, i) => {
          const pos = d.netPnL > 0, neg = d.netPnL < 0;
          const h = (Math.abs(d.netPnL) / span) * 100;
          const isBest = best?.day === d.day && best.netPnL > 0;
          const isWorst = worst?.day === d.day && worst.netPnL < 0;
          return (
            <div key={d.day} role="listitem" className="wd-col" data-empty={d.count === 0 || undefined} data-best={isBest || undefined} data-worst={isWorst || undefined} style={{ ["--d" as string]: `${i * 70}ms` }}>
              <div className="wd-day">{d.day}</div>
              <div className={`metric-num wd-val ${pos ? "neon-pos" : neg ? "neon-neg" : "gp-flat"}`}>{d.count ? money(d.netPnL) : "—"}</div>
              <div className="wd-well">
                <div className="wd-zero" style={{ top: `${zeroPct}%` }} />
                {d.count > 0 && (pos || neg) && (
                  <div
                    className={`wd-bar ${pos ? "wd-bar-pos" : "wd-bar-neg"}`}
                    style={{ [pos ? "bottom" : "top"]: `${pos ? 100 - zeroPct : zeroPct}%`, height: on ? `${Math.max(h, 1.5)}%` : "0%" }}
                  />
                )}
              </div>
              <div className="wd-rail" aria-hidden><span style={{ width: on ? `${d.winRate}%` : "0%" }} /></div>
              <div className="wd-meta">
                <span className="wd-wr">{d.count ? `${d.winRate.toFixed(0)}%` : "—"}</span>
                <span className="wd-n">{d.count} {d.count === 1 ? "trade" : "trades"}</span>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
