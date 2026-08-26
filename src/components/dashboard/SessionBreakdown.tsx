import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { CloudOff, Globe2, Moon, Sun, Sunrise, Sunset, Zap } from "lucide-react";
import { computeSessionStats, type Session, type SessionStat } from "@/lib/trades";
import type { Trade } from "@/lib/trades";
import { fmtMoney } from "@/lib/format";

const SESSION_META: Record<Session, { icon: typeof Sun; window: string }> = {
  Asian: { icon: Moon, window: "20:00 – 00:00" },
  London: { icon: Sunrise, window: "02:00 – 05:00" },
  "New York": { icon: Sun, window: "08:30 – 11:00" },
  "New York PM": { icon: Sunset, window: "13:30 – 16:00" },
  "Out of Session": { icon: CloudOff, window: "Any time" },
};

export function SessionBreakdown({ trades }: { trades: Trade[] }) {
  const stats = useMemo(() => computeSessionStats(trades), [trades]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(t);
  }, []);
  const active = stats.filter((s) => s.count > 0);
  const best: SessionStat | null = active.length
    ? active.reduce((a, b) => (b.netPnL > a.netPnL ? b : a))
    : null;

  return (
    <Card className="session-card group relative overflow-hidden border-primary/25 bg-card/85 p-5 shadow-[0_0_0_1px_rgba(var(--theme-ui-rgb),0.06),0_28px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl transition-all duration-500 hover:border-primary/45">
      <div
        aria-hidden
        className="session-orb pointer-events-none absolute -top-24 right-1/4 h-72 w-72 rounded-full opacity-50 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(var(--theme-ui-rgb),0.4), rgba(var(--theme-ui-rgb),0.1) 40%, transparent 72%)" }}
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent" />

      <div className="relative flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <Globe2 className="h-4 w-4 text-primary" /> Session Breakdown
          </h3>
          <p className="text-[11px] text-muted-foreground">Win rate & net P/L by trading session</p>
        </div>
        {best && (
          <div className="flex items-center gap-2 rounded-md border border-primary/50 bg-primary/10 px-3 py-1.5 shadow-[0_0_18px_rgba(var(--theme-ui-rgb),0.25)]">
            <Zap className="h-4 w-4 text-primary" />
            <div>
              <div className="text-[9px] font-semibold uppercase tracking-widest text-primary/80">Best Session</div>
              <div className="text-sm font-bold text-foreground">
                {best.session} <span className="metric-num text-xs text-foreground/70">{fmtMoney(best.netPnL)}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="relative mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s, i) => {
          const meta = SESSION_META[s.session];
          const Icon = meta.icon;
          const isBest = best?.session === s.session && s.count > 0;
          const wr = s.winRate;
          return (
            <div
              key={s.session}
              className={`session-tile rise-in relative overflow-hidden rounded-xl border p-4 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_12px_32px_-12px_rgba(var(--theme-ui-rgb),0.4)] ${
                isBest
                  ? "border-primary/60 bg-primary/[0.08] shadow-[0_0_28px_-8px_rgba(var(--theme-ui-rgb),0.55)]"
                  : "border-border/60 bg-background/50 hover:border-primary/40"
              }`}
              style={{ animationDelay: `${i * 70}ms` }}
            >
              {isBest && (
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary to-transparent" />
              )}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className={`flex h-8 w-8 items-center justify-center rounded-lg border ${isBest ? "border-primary/50 bg-primary/15 text-primary" : "border-border/60 bg-background/60 text-muted-foreground"}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-foreground">{s.session}</div>
                    <div className="text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">{meta.window} GMT</div>
                  </div>
                </div>
                {isBest && (
                  <span className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[8px] font-bold uppercase tracking-widest text-primary">Edge</span>
                )}
              </div>

              <div className="mt-3 flex items-end justify-between">
                <div className={`metric-num text-xl font-extrabold tracking-tight ${s.count === 0 ? "text-muted-foreground" : s.netPnL >= 0 ? "text-primary" : "text-destructive"}`}>
                  {s.count ? fmtMoney(s.netPnL) : "—"}
                </div>
                <div className="text-right">
                  <div className={`metric-num text-lg font-extrabold ${s.count === 0 ? "text-muted-foreground" : "text-foreground"}`}>
                    {s.count ? `${wr.toFixed(0)}%` : "—"}
                  </div>
                  <div className="text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">win rate</div>
                </div>
              </div>

              {/* win rate bar */}
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border/40">
                <div
                  className={`h-full rounded-full transition-[width] duration-1000 ease-out ${wr >= 50 ? "bg-primary shadow-[0_0_10px_rgba(var(--theme-ui-rgb),0.7)]" : "bg-destructive/80"}`}
                  style={{
                    width: mounted && s.count ? `${Math.max(4, wr)}%` : "0%",
                    transitionDelay: `${300 + i * 120}ms`,
                  }}
                />
              </div>

              <div className="mt-2 flex items-center justify-between text-[10px] font-semibold text-muted-foreground">
                <span className="metric-num">{s.count} trade{s.count === 1 ? "" : "s"}</span>
                <span className="metric-num">
                  <span className="text-primary">{s.wins}W</span> · <span className="text-destructive">{s.losses}L</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <style>{`
        .session-orb { animation: sessionFloat 7s ease-in-out infinite; will-change: transform, opacity; }
        @keyframes sessionFloat {
          0%, 100% { transform: translate3d(0,0,0) scale(1); opacity: .4; }
          50% { transform: translate3d(-26px, 14px, 0) scale(1.1); opacity: .62; }
        }
        /* hover sheen sweep — transform-only, GPU cheap */
        .session-tile::after {
          content: "";
          position: absolute;
          inset: 0;
          background: linear-gradient(105deg, transparent 35%, rgba(var(--theme-ui-rgb), 0.12) 50%, transparent 65%);
          transform: translateX(-120%);
          transition: transform 0.7s ease;
          pointer-events: none;
        }
        .session-tile:hover::after { transform: translateX(120%); }
        @media (prefers-reduced-motion: reduce) {
          .session-orb { animation: none; }
          .session-tile::after { display: none; }
        }
      `}</style>
    </Card>
  );
}
