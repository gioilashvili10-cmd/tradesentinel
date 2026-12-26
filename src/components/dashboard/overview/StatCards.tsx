import type { Trade } from "@/lib/trades";
import { compactMoney, money, narrative, profitFactor, riskReward, winRate } from "./dashStats";

const CALLS = 10;

/**
 * The course of the latest reads on the market: each thesis that played out steps the line up, each that did not
 * steps it down, and a compass needle at the end points the way it last went.
 */
function CallTrail({ trades }: { trades: Trade[] }) {
  const calls = trades
    .filter((t) => typeof t.narrativeCorrect === "boolean")
    .sort((a, b) => new Date(a.datetime).getTime() - new Date(b.datetime).getTime())
    .slice(-CALLS)
    .map((t) => t.narrativeCorrect === true);
  const levels = calls.reduce((all, right) => [...all, all[all.length - 1] + (right ? 1 : -1)], [0]);
  const low = Math.min(...levels), span = Math.max(...levels) - low;
  const points = levels.map((v, i) => ({
    x: 5 + (i * 80) / Math.max(1, calls.length),
    y: span ? 40 - ((v - low) / span) * 32 : 24,
  }));
  const end = points[points.length - 1], before = points[points.length - 2] ?? end;
  const heading = (Math.atan2(end.y - before.y, end.x - before.x) * 180) / Math.PI;
  return (
    <div className="db-trail" aria-hidden>
      <svg viewBox="0 0 100 48">
        {calls.length === 0 ? (
          <path className="db-trail-idle" d="M5 24H85" />
        ) : (
          <polyline pathLength={1} points={points.map((p) => `${p.x},${p.y}`).join(" ")} />
        )}
        {calls.map((right, i) => i < calls.length - 1 && (
          <circle key={i} cx={points[i + 1].x} cy={points[i + 1].y} r="2.6" className={right ? "is-right" : "is-wrong"} />
        ))}
        <g transform={`translate(${calls.length ? end.x : 91} ${end.y}) rotate(${calls.length ? heading : 0})`}>
          <path className={calls.length ? (calls[calls.length - 1] ? "is-right" : "is-wrong") : "db-trail-rest"} d="M9 0L-4 -6L-1 0L-4 6Z" />
        </g>
      </svg>
      <span>{calls.length ? `Last ${calls.length} call${calls.length === 1 ? "" : "s"}` : "No calls yet"}</span>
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
        <CallTrail trades={trades} />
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
