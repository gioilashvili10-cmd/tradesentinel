import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { refreshNews, useNewsFeed } from "@/lib/news-store";

/** The next USD releases from the economic calendar (same feed as the News page). */
export function NewsStream() {
  const { events, status } = useNewsFeed();
  useEffect(() => { void refreshNews(); }, []);
  const from = Date.now() - 3_600_000; // what came out within the hour still matters
  const next = events.filter((e) => !e.holiday && e.ts >= from).sort((a, b) => a.ts - b.ts).slice(0, 4);
  const when = (ts: number) => {
    const d = new Date(ts);
    const clock = d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
    return d.toDateString() === new Date().toDateString() ? clock : `${d.toLocaleDateString("en-US", { weekday: "short" })} ${clock}`;
  };
  return (
    <section className="premium-card db-card db-pad db-news" aria-label="Economic news">
      <div className="db-head">
        <h3>Economic Catalyst &amp; News Stream</h3>
        <Link to="/news" className="db-bell" aria-label="Open news and alerts"><Bell /></Link>
      </div>
      {next.length ? (
        <ul className="db-list">
          {next.map((e) => (
            <li key={e.id}>
              <time>{when(e.ts)}</time>
              <span title={`${e.impact} impact`} className="db-impact" data-impact={e.impact} />
              <p>{e.title}</p>
              <small>{e.actual ? `Actual ${e.actual}` : e.forecast ? `Fcst ${e.forecast}` : e.previous ? `Prev ${e.previous}` : ""}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="db-empty">{status === "error" ? "The calendar is not reachable right now." : status === "ready" ? "No more releases scheduled." : "Fetching the calendar…"}</p>
      )}
    </section>
  );
}
