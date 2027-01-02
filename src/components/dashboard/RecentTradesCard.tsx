import { TradeImage } from "@/components/journal/TradeImage";
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowDownRight, ArrowUpRight, BarChart3 } from "lucide-react";
import { TradeDetailsModal } from "@/components/journal/TradeDetailsModal";
import { fmtMoney } from "@/lib/format";
import { countsInRR, type Trade } from "@/lib/trades";

const SHOWN = 5;

/**
 * The latest trades as a compact, scannable list: chart thumbnail, instrument + time, side, session,
 * R and P/L, with a thin bar under the P/L that shows its size against the others. Colours come from the theme
 * variables only (primary = win, destructive = loss).
 */
export function RecentTradesCard({ trades }: { trades: Trade[] }) {
  const [details, setDetails] = useState<Trade | null>(null);
  const rows = useMemo(
    () => [...trades].sort((a, b) => +new Date(b.datetime) - +new Date(a.datetime)).slice(0, SHOWN),
    [trades],
  );
  if (!rows.length) return null;
  const maxAbs = Math.max(1, ...rows.map((t) => Math.abs(t.returned)));

  return (
    <section className="dashboard-widget rt-card rounded-2xl p-5 sm:p-6" aria-label="Recent trades">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="dashboard-section-title !px-0">Recent trades</h2>
          <p className="metric-num mt-1 text-[0.6875rem] text-muted-foreground">
            Latest {rows.length} of {trades.length}
          </p>
        </div>
        <Link
          to="/log"
          className="rt-all group inline-flex items-center gap-1.5 rounded-full border border-border/60 px-3 py-1.5 text-xs font-medium text-foreground/85 transition-colors hover:border-primary/50 hover:text-foreground"
        >
          View all
          <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5" />
        </Link>
      </div>

      <div className="mt-4 hidden grid-cols-[4rem_minmax(0,1.3fr)_6rem_minmax(0,1fr)_4.5rem_minmax(0,1fr)] items-center gap-3 px-3 pb-2 text-[0.625rem] font-medium uppercase tracking-[0.16em] text-muted-foreground/80 md:grid">
        <span />
        <span>Trade</span>
        <span>Side</span>
        <span>Session</span>
        <span className="text-right">R</span>
        <span className="text-right">P/L</span>
      </div>

      <ul className="space-y-1.5">
        {rows.map((t, i) => {
          const d = new Date(t.datetime);
          const long = t.direction === "Long";
          const rr = t.risked > 0 && countsInRR(t.status) ? t.returned / t.risked : 0;
          const tone = t.returned > 0 ? "win" : t.returned < 0 ? "loss" : "flat";
          const img = t.chartImages?.[0] ?? t.chartImage;
          return (
            <li key={t.id} className="rt-row" data-tone={tone} style={{ ["--d" as string]: `${i * 70}ms` }}>
              <button
                type="button"
                onClick={() => setDetails(t)}
                className="rt-btn grid w-full grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-3 py-2.5 text-left md:grid-cols-[4rem_minmax(0,1.3fr)_6rem_minmax(0,1fr)_4.5rem_minmax(0,1fr)]"
              >
                <span className="rt-thumb relative block h-9 w-14 overflow-hidden rounded-md border border-border/60 bg-muted/20 md:w-16">
                  {img ? (
                    <TradeImage src={img} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <span className="grid h-full w-full place-items-center text-muted-foreground/60"><BarChart3 className="h-4 w-4" /></span>
                  )}
                </span>

                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold tracking-wide text-foreground">{t.ticker}</span>
                  <span className="metric-num truncate text-[0.6875rem] text-muted-foreground">
                    {d.toLocaleDateString(undefined, { month: "short", day: "2-digit" })} · {d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </span>

                <span className="hidden md:block">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.6875rem] font-semibold ${
                      long ? "border-primary/35 bg-primary/10 text-primary" : "border-destructive/35 bg-destructive/10 text-destructive"
                    }`}
                  >
                    {long ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                    {t.direction}
                  </span>
                </span>

                <span className="hidden min-w-0 md:block">
                  {t.session ? (
                    <span className="inline-flex max-w-full truncate rounded-md border border-border/60 bg-muted/20 px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.session}
                    </span>
                  ) : (
                    <span className="text-muted-foreground/60">·</span>
                  )}
                </span>

                <span
                  className={`metric-num hidden text-right text-xs md:block ${rr > 0 ? "text-primary" : rr < 0 ? "text-destructive" : "text-muted-foreground"}`}
                >
                  {rr ? `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R` : "·"}
                </span>

                <span className="flex min-w-[5.5rem] flex-col items-end gap-1.5">
                  <span
                    className={`metric-num text-sm font-bold ${t.returned > 0 ? "text-primary" : t.returned < 0 ? "text-destructive" : "text-foreground/70"}`}
                  >
                    {fmtMoney(t.returned)}
                  </span>
                  <i className="rt-bar" aria-hidden>
                    <b style={{ width: `${Math.max(6, (Math.abs(t.returned) / maxAbs) * 100)}%` }} />
                  </i>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <TradeDetailsModal trade={details} onClose={() => setDetails(null)} />
    </section>
  );
}
