import { useMemo, useState } from "react";
import type { Trade } from "@/lib/trades";

type Seg = { key: string; label: string; count: number; color: string };

/** Wins, losses and break-evens as one interactive ring. Hover (or focus) a row or an arc to read that slice. */
export function OutcomeDonut({ trades, className }: { trades: Trade[]; className?: string }) {
  const [hot, setHot] = useState<string | null>(null);

  const segs = useMemo<Seg[]>(() => {
    const c = (s: Trade["status"]) => trades.filter((t) => t.status === s).length;
    const list: Seg[] = [
      { key: "win", label: "Winning", count: c("Win"), color: "var(--theme-metric-accent)" },
      { key: "loss", label: "Losing", count: c("Loss"), color: "var(--theme-neg-accent)" },
      { key: "be", label: "Break-even", count: c("Break-Even"), color: "rgba(var(--theme-text-rgb), 0.38)" },
      { key: "part", label: "Partials", count: c("Partials"), color: "rgba(var(--theme-text-rgb), 0.2)" },
    ];
    return list.filter((s) => s.key !== "part" || s.count > 0);
  }, [trades]);

  const total = segs.reduce((s, x) => s + x.count, 0);
  const R = 52, C = 2 * Math.PI * R, GAP = total > 0 && segs.filter((s) => s.count > 0).length > 1 ? 3 : 0;
  let offset = 0;
  const active = segs.find((s) => s.key === hot);
  const pct = (n: number) => (total ? ((n / total) * 100).toFixed(1) : "0.0");

  return (
    <div className={`dashboard-widget flex h-full flex-col rounded-2xl p-5 sm:p-6 ${className ?? ""}`}>
      <div>
        <h2 className="dashboard-section-title !px-0">Performance breakdown</h2>
        <p className="mt-1 text-[0.6875rem] text-muted-foreground">Outcome of every logged trade</p>
      </div>

      <div className="mt-5 flex flex-1 flex-col items-center justify-center gap-6 sm:flex-row lg:flex-col xl:flex-row">
        <div className="relative h-[9.25rem] w-[9.25rem] shrink-0">
          <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90" role="img" aria-label="Trade outcomes">
            <circle cx="64" cy="64" r={R} fill="none" strokeWidth="10" stroke="rgba(var(--tint-rgb), 0.07)" />
            {total > 0 && segs.map((s) => {
              if (!s.count) return null;
              const len = Math.max(0, (s.count / total) * C - GAP);
              const el = (
                <circle
                  key={s.key}
                  cx="64" cy="64" r={R} fill="none"
                  strokeWidth={hot === s.key ? 13 : 10}
                  strokeLinecap="butt"
                  strokeDasharray={`${len} ${C - len}`}
                  strokeDashoffset={-offset}
                  style={{ stroke: s.color, opacity: hot && hot !== s.key ? 0.3 : 1, transition: "stroke-width 160ms ease, opacity 160ms ease", cursor: "pointer" }}
                  onMouseEnter={() => setHot(s.key)}
                  onMouseLeave={() => setHot(null)}
                />
              );
              offset += (s.count / total) * C;
              return el;
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="metric-num text-[1.6rem] font-bold leading-none tabular-nums text-foreground">
              {active ? `${pct(active.count)}%` : total}
            </span>
            <span className="metric-label mt-1.5 !text-[0.625rem]">{active ? active.label : total === 1 ? "trade" : "trades"}</span>
          </div>
        </div>

        <ul className="w-full min-w-0 max-w-[16.25rem] flex-1 divide-y divide-[rgba(var(--tint-rgb),0.07)]">
          {segs.map((s) => (
            <li key={s.key}>
              <button
                type="button"
                onMouseEnter={() => setHot(s.key)}
                onMouseLeave={() => setHot(null)}
                onFocus={() => setHot(s.key)}
                onBlur={() => setHot(null)}
                className="flex w-full items-center gap-3 py-2.5 text-left text-[0.8125rem] transition-colors"
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="flex-1 truncate text-muted-foreground">{s.label}</span>
                <span className="metric-num tabular-nums text-foreground">{s.count}</span>
                <span className="metric-num w-12 text-right text-[0.6875rem] tabular-nums text-muted-foreground">{pct(s.count)}%</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
