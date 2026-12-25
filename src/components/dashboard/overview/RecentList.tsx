import { Link } from "@tanstack/react-router";
import type { Trade } from "@/lib/trades";
import { money, MONTHS } from "./dashStats";

export function RecentList({ trades }: { trades: Trade[] }) {
  const rows = [...trades].sort((a, b) => new Date(b.datetime).getTime() - new Date(a.datetime).getTime()).slice(0, 5);
  const when = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  };
  return (
    <section className="premium-card db-card db-pad db-recent-card" aria-label="Recent trades">
      <div className="db-head">
        <h3>Recent Trades</h3>
        <Link to="/log" className="db-more">View all</Link>
      </div>
      {rows.length ? (
        <ul className="db-list db-recent">
          {rows.map((t) => (
            <li key={t.id}>
              <Link to="/trade/$id" params={{ id: t.id }}>
                <b>{t.ticker}</b>
                <span>{t.direction}</span>
                <time>{when(t.datetime)}</time>
                <em className={t.returned < 0 ? "db-neg" : t.returned > 0 ? "db-pos" : undefined}>{money(t.returned, { signed: true, cents: true })}</em>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="db-empty">Your latest trades appear here once you log one.</p>
      )}
    </section>
  );
}
