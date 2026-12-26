import { Compass } from "lucide-react";
import type { Trade } from "@/lib/trades";
import { compactMoney, money, narrative, profitFactor, riskReward, winRate } from "./dashStats";

const TICKS = 40;

/** The compass inside a dial of ticks, filled clockwise from the top as far as the thesis was right. */
function CompassDial({ value }: { value: number | null }) {
  const lit = Math.round(((value ?? 0) / 100) * TICKS);
  return (
    <div className="db-dial" aria-hidden>
      <svg viewBox="0 0 80 80">
        {Array.from({ length: TICKS }, (_, i) => (
          <line key={i} x1="40" y1="3" x2="40" y2="13" transform={`rotate(${(i * 360) / TICKS} 40 40)`} className={i < lit ? "is-on" : undefined} />
        ))}
      </svg>
      <Compass />
    </div>
  );
}

/** The row of four headline statistics. */
export function StatCards({ trades }: { trades: Trade[] }) {
  const pf = profitFactor(trades);
  const wr = winRate(trades);
  const nr = narrative(trades);
  const rr = riskReward(trades);
  const share = pf.win + pf.loss > 0 ? (pf.win / (pf.win + pf.loss)) * 100 : 0;
  const R = 1.45; // ring radius in rem
  const C = 2 * Math.PI * R * 16;

  return (
    <div className="db-stats">
      <section className="premium-card db-card db-stat" aria-label="Profit factor">
        <div>
          <h2>Profit factor</h2>
          <b className="db-value">{pf.value !== null ? pf.value.toFixed(2) : "—"}</b>
          <p>{pf.win || pf.loss ? `Gross ${compactMoney(pf.win)} / ${compactMoney(pf.loss)}` : "No closed trades yet"}</p>
        </div>
        <div className="db-split" aria-hidden>
          <i className="db-split-up" style={{ height: `${share}%` }} />
          {pf.loss > 0 && <i className="db-split-down" style={{ height: `${100 - share}%` }} />}
        </div>
      </section>

      <section className="premium-card db-card db-stat" aria-label="Win rate">
        <div>
          <h2>Win rate</h2>
          <b className="db-value">{wr.value !== null ? `${wr.value.toFixed(1)}%` : "—"}</b>
          <p>
            <span>{wr.wins} / {wr.total} Wins</span>
            {wr.todayTotal > 0 && <span>Today: {wr.todayWins}/{wr.todayTotal} ({Math.round((wr.todayWins / wr.todayTotal) * 100)}%)</span>}
          </p>
        </div>
        <div className="db-ring" aria-hidden>
          <svg viewBox="0 0 56 56">
            <circle cx="28" cy="28" r={R * 16} />
            <circle cx="28" cy="28" r={R * 16} className="db-ring-on" strokeDasharray={`${((wr.value ?? 0) / 100) * C} ${C}`} />
          </svg>
          <span>{wr.value !== null ? `${wr.value.toFixed(1)}%` : "—"}</span>
        </div>
      </section>

      <section className="premium-card db-card db-stat" aria-label="Narrative success">
        <div>
          <h2>Narrative success</h2>
          <b className="db-value">{nr.value !== null ? `${Math.round(nr.value)}%` : "—"}</b>
          <p>
            <span>Thesis Accuracy</span>
            <span>{nr.right}/{nr.total} Trades</span>
          </p>
        </div>
        <CompassDial value={nr.value} />
      </section>

      <section className="premium-card db-card db-stat" aria-label="Average risk to reward">
        <div>
          <h2>Avg risk : reward</h2>
          <b className="db-value">{rr.ratio !== null ? `1 : ${rr.ratio.toFixed(1)}` : "—"}</b>
          <p>
            <span>Avg Win {rr.avgWin !== null ? money(rr.avgWin) : "—"}</span>
            <span>Avg Loss {rr.avgLoss !== null ? money(rr.avgLoss) : "—"}</span>
          </p>
        </div>
        {rr.ratio !== null && <span className="db-chip">1R : {rr.ratio.toFixed(1)}R</span>}
      </section>
    </div>
  );
}
