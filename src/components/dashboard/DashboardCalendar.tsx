import { Fragment, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Trade } from "@/lib/trades";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const sgn = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");
function compact(n: number) {
  const a = Math.abs(n);
  const body = a >= 10000 ? `${(a / 1000).toFixed(0)}k` : a >= 1000 ? `${(a / 1000).toFixed(1)}k` : a.toFixed(0);
  return `${sgn(n)}$${body}`;
}
const usd = (n: number) => `${sgn(n)}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const key = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** A compact month view: daily result and trade count, a weekly total on every row, and the month's net. */
export function DashboardCalendar({ trades }: { trades: Trade[] }) {
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });

  const byDay = useMemo(() => {
    const map = new Map<string, { pnl: number; n: number }>();
    for (const t of trades) {
      const k = t.datetime.slice(0, 10);
      const cur = map.get(k) ?? { pnl: 0, n: 0 };
      cur.pnl += t.returned;
      cur.n += 1;
      map.set(k, cur);
    }
    return map;
  }, [trades]);

  const { weeks, net, green, red, count } = useMemo(() => {
    const first = new Date(ym.y, ym.m, 1);
    const days = new Date(ym.y, ym.m + 1, 0).getDate();
    const cells: (number | null)[] = Array(first.getDay()).fill(null);
    for (let d = 1; d <= days; d++) cells.push(d);
    while (cells.length % 7) cells.push(null);
    let net = 0, green = 0, red = 0, count = 0;
    const weeks = [] as { days: (number | null)[]; pnl: number; n: number }[];
    for (let i = 0; i < cells.length; i += 7) {
      const row = cells.slice(i, i + 7);
      let pnl = 0, n = 0;
      for (const d of row) {
        if (!d) continue;
        const v = byDay.get(key(ym.y, ym.m, d));
        if (!v) continue;
        pnl += v.pnl; n += v.n;
        if (v.pnl > 0) green++; else if (v.pnl < 0) red++;
      }
      net += pnl; count += n;
      weeks.push({ days: row, pnl, n });
    }
    return { weeks, net, green, red, count };
  }, [ym, byDay]);

  const title = new Date(ym.y, ym.m, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const step = (dir: number) => setYm((c) => { const d = new Date(c.y, c.m + dir, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const isToday = (d: number) => d === now.getDate() && ym.m === now.getMonth() && ym.y === now.getFullYear();
  const tone = (v: number) => (v > 0 ? "var(--theme-metric-rgb)" : v < 0 ? "var(--theme-neg-rgb)" : "var(--theme-text-rgb)");

  return (
    <div className="dashboard-widget rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="dashboard-section-title !px-0">Trading calendar</h2>
          <div className="mt-1.5 flex items-baseline gap-3">
            <span className={`metric-num text-[1.5rem] font-bold leading-none tabular-nums ${net > 0 ? "neon-pos" : net < 0 ? "neon-neg" : "text-foreground"}`}>{count ? usd(net) : "$0.00"}</span>
            <span className="text-[11px] text-muted-foreground">{count} {count === 1 ? "trade" : "trades"} · {green} green · {red} red</span>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Previous month" onClick={() => step(-1)} className="grid h-8 w-8 place-items-center rounded-lg border border-[rgba(var(--tint-rgb),0.1)] text-muted-foreground transition-colors hover:text-foreground"><ChevronLeft className="h-4 w-4" /></button>
          <span className="min-w-[132px] text-center text-[13px] font-medium text-foreground">{title}</span>
          <button type="button" aria-label="Next month" onClick={() => step(1)} className="grid h-8 w-8 place-items-center rounded-lg border border-[rgba(var(--tint-rgb),0.1)] text-muted-foreground transition-colors hover:text-foreground"><ChevronRight className="h-4 w-4" /></button>
          <Link to="/calendar" className="ml-2 hidden text-[12px] text-muted-foreground transition-colors hover:text-foreground sm:inline">Full calendar →</Link>
        </div>
      </div>

      <div className="mt-5 overflow-x-auto">
        <div className="grid min-w-[520px] grid-cols-[repeat(7,minmax(0,1fr))_minmax(84px,1.1fr)] gap-1.5">
          {WD.map((w) => <div key={w} className="metric-label pb-1 text-center !text-[10px]">{w}</div>)}
          <div className="metric-label pb-1 text-center !text-[10px]">Week</div>
          {weeks.map((w, wi) => (
            <Fragment key={wi}>
              {w.days.map((d, di) => {
                if (!d) return <div key={`${wi}-${di}`} className="min-h-[58px]" />;
                const v = byDay.get(key(ym.y, ym.m, d));
                return (
                  <div
                    key={`${wi}-${di}`}
                    title={v ? `${key(ym.y, ym.m, d)} · ${usd(v.pnl)} · ${v.n} trade${v.n === 1 ? "" : "s"}` : key(ym.y, ym.m, d)}
                    className="relative flex min-h-[58px] flex-col justify-between rounded-lg border p-1.5 transition-colors"
                    style={{
                      borderColor: isToday(d) ? "rgba(var(--theme-ui-rgb), 0.55)" : v ? `rgba(${tone(v.pnl)}, 0.22)` : "rgba(var(--tint-rgb), 0.06)",
                      background: v ? `rgba(${tone(v.pnl)}, 0.09)` : "transparent",
                    }}
                  >
                    <span className="text-[10px] text-muted-foreground">{d}</span>
                    {v && (
                      <span className="flex flex-col items-end leading-tight">
                        <span className="metric-num text-[11px] font-semibold tabular-nums" style={{ color: `rgb(${tone(v.pnl)})` }}>{compact(v.pnl)}</span>
                        <span className="text-[9px] text-muted-foreground">{v.n}t</span>
                      </span>
                    )}
                  </div>
                );
              })}
              <div key={`w-${wi}`} className="flex min-h-[58px] flex-col items-end justify-center rounded-lg px-2 text-right">
                {w.n ? (
                  <>
                    <span className="metric-num text-[12px] font-semibold tabular-nums" style={{ color: `rgb(${tone(w.pnl)})` }}>{compact(w.pnl)}</span>
                    <span className="text-[9px] text-muted-foreground">{w.n} trade{w.n === 1 ? "" : "s"}</span>
                  </>
                ) : <span className="text-[11px] text-muted-foreground/40">—</span>}
              </div>
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}
