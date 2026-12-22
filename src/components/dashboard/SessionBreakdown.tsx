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
    <Card className="dashboard-widget session-card group relative overflow-hidden p-5 sm:p-6">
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
          <p className="text-[0.6875rem] text-muted-foreground">Win rate & net P/L by trading session</p>
        </div>
        {best && (
          <div className="flex items-center gap-2 rounded-md border border-primary/50 bg-primary/10 px-3 py-1.5 shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))]">
            <Zap className="h-4 w-4 text-primary" />
            <div>
              <div className="text-[0.5625rem] font-semibold uppercase tracking-widest text-primary/80">Best Session</div>
              <div className="text-sm font-bold text-foreground">
                {best.session} <span className="metric-num text-xs text-foreground/70">{fmtMoney(best.netPnL)}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="relative mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {stats.map((s, i) => {
          const meta = SESSION_META[s.session];
          const Icon = meta.icon;
          const isBest = best?.session === s.session && s.count > 0;
          const wr = s.winRate;
          const key = s.session.replace(/\s+/g, "-").toLowerCase();
          return (
            <div
              key={s.session}
              className={`session-tile rise-in relative overflow-hidden rounded-xl border p-4 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_0.75rem_2rem_-0.75rem_rgba(var(--theme-ui-rgb),calc(0.4*var(--glow)))] ${
                isBest
                  ? "border-primary/60 bg-primary/[0.08] shadow-[0_0_1.75rem_-0.5rem_rgba(var(--theme-ui-rgb),calc(0.55*var(--glow)))]"
                  : "border-border/60 bg-background/50 hover:border-primary/40"
              }`}
              style={{ animationDelay: `${i * 70}ms` }}
            >
              {isBest && (
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary to-transparent" />
              )}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    data-ambient
                    data-session={key}
                    className={`session-icon relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border ${isBest ? "border-primary/50 bg-primary/15 text-primary" : "border-border/60 bg-background/60 text-muted-foreground"}`}
                  >
                    <span aria-hidden className="session-icon-halo pointer-events-none absolute inset-0 rounded-lg" />
                    {key === "asian" && (
                      <span aria-hidden className="pointer-events-none absolute inset-0">
                        <i className="sparkle sparkle-1" />
                        <i className="sparkle sparkle-2" />
                        <i className="sparkle sparkle-3" />
                      </span>
                    )}
                    {key === "london" && (
                      <span aria-hidden className="pointer-events-none absolute inset-0">
                        <i className="ldn-mist ldn-mist-1" />
                        <i className="ldn-mist ldn-mist-2" />
                        <i className="ldn-mist ldn-mist-3" />
                        <i className="ldn-dawn" />
                        <span className="ldn-horizon" />
                      </span>
                    )}
                    {key === "new-york" && (
                      <span aria-hidden className="ny-rays pointer-events-none absolute inset-0 rounded-lg" />
                    )}
                    {key === "new-york-pm" && (
                      <span aria-hidden className="pointer-events-none absolute inset-0">
                        <i className="pm-dusk" />
                        <i className="pm-star pm-star-1" />
                        <i className="pm-star pm-star-2" />
                        <span className="pm-horizon" />
                      </span>
                    )}
                    {key === "out-of-session" && (
                      <span aria-hidden className="pointer-events-none absolute inset-0">
                        <i className="oos-z oos-z-1">z</i>
                        <i className="oos-z oos-z-2">z</i>
                        <span className="oos-sweep absolute inset-0" />
                      </span>
                    )}
                    <Icon className={`session-icon-glyph relative h-4 w-4 session-anim-${key}`} />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-foreground">{s.session}</div>
                    <div className="text-[0.5625rem] font-semibold uppercase tracking-widest text-muted-foreground">{meta.window}{s.session === "Out of Session" ? "" : " ET"}</div>
                  </div>
                </div>
                {isBest && (
                  <span className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[0.5rem] font-bold uppercase tracking-widest text-primary">Edge</span>
                )}
              </div>

              <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
                <div className="min-w-0">
                  <div className="text-[0.5625rem] font-semibold uppercase tracking-widest text-muted-foreground">net p/l</div>
                  <div className={`metric-num mt-1 whitespace-nowrap text-[1.1rem] font-extrabold leading-none tracking-tight tabular-nums ${s.count === 0 ? "text-muted-foreground" : s.netPnL >= 0 ? "text-primary" : "text-destructive"}`}>
                    {s.count ? fmtMoney(s.netPnL) : "—"}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[0.5625rem] font-semibold uppercase tracking-widest text-muted-foreground">win rate</div>
                  <div className={`metric-num mt-1 text-[1.1rem] font-extrabold leading-none tracking-tight tabular-nums ${s.count === 0 ? "text-muted-foreground" : "text-foreground"}`}>
                    {s.count ? `${wr.toFixed(0)}%` : "—"}
                  </div>
                </div>
              </div>

              {/* win rate bar */}
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-border/40">
                <div
                  className={`h-full rounded-full transition-[width] duration-1000 ease-out ${wr >= 50 ? "bg-primary shadow-[0_0_0.625rem_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]" : "bg-destructive/80"}`}
                  style={{
                    width: mounted && s.count ? `${Math.max(4, wr)}%` : "0%",
                    transitionDelay: `${300 + i * 120}ms`,
                  }}
                />
              </div>

              <div className="mt-2 flex items-center justify-between text-[0.625rem] font-semibold text-muted-foreground">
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
          50% { transform: translate3d(-1.625rem, 0.875rem, 0) scale(1.1); opacity: .62; }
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

        /* --- animated session icons --- */
        .session-icon-halo {
          background: radial-gradient(circle at 50% 50%, rgba(var(--theme-ui-rgb),0.35), transparent 70%);
          opacity: 0;
          animation: iconHalo 4.5s ease-in-out infinite;
          will-change: opacity, transform;
        }
        @keyframes iconHalo {
          0%, 100% { opacity: 0; transform: scale(.7); }
          50% { opacity: .9; transform: scale(1.15); }
        }
        .session-icon-glyph { will-change: transform, opacity; }

        /* Asian — still moon that softly fades in/out, surrounded by twinkling stars */
        .session-anim-asian { animation: moonGlow 4s ease-in-out infinite; }
        @keyframes moonGlow {
          0%, 100% { transform: scale(.92); opacity: .45; }
          50%      { transform: scale(1.08); opacity: 1; }
        }
        /* twinkling stars around the moon */
        .sparkle {
          position: absolute;
          width: 2px; height: 2px;
          border-radius: 624.9375rem;
          background: currentColor;
          box-shadow: 0 0 0.3125rem currentColor;
          opacity: 0;
          animation: twinkle 2.6s ease-in-out infinite;
          will-change: opacity, transform;
        }
        .sparkle-1 { top: 0.25rem;  left: 0.3125rem;  animation-delay: 0s; }
        .sparkle-2 { top: 0.375rem;  right: 0.25rem; animation-delay: .8s; }
        .sparkle-3 { bottom: 0.3125rem; left: 0.625rem; animation-delay: 1.6s; }
        @keyframes twinkle {
          0%, 100% { opacity: 0; transform: scale(.4); }
          45%      { opacity: 1; transform: scale(1.4); }
          70%      { opacity: .2; transform: scale(.7); }
        }

        /* London — foggy dawn: mist rolls through, first light warms up */
        .session-anim-london { animation: ldnDawnGlow 5.5s ease-in-out infinite; }
        @keyframes ldnDawnGlow {
          0%, 100% { transform: scale(.94); opacity: .5; filter: brightness(.8); }
          50%      { transform: scale(1.06); opacity: 1; filter: brightness(1.4); }
        }
        .ldn-mist {
          position: absolute;
          height: 1.5px;
          border-radius: 624.9375rem;
          background: currentColor;
          opacity: 0;
          animation: mistRoll 4.6s linear infinite;
          will-change: transform, opacity;
        }
        .ldn-mist-1 { top: 0.5625rem;  left: -0.5rem; width: 0.5625rem; animation-delay: 0s; }
        .ldn-mist-2 { top: 1rem; left: -0.625rem; width: 0.75rem; animation-delay: 1.5s; }
        .ldn-mist-3 { top: 1.4375rem; left: -0.4375rem; width: 0.4375rem; animation-delay: 3s; }
        @keyframes mistRoll {
          0%   { transform: translateX(0); opacity: 0; }
          25%  { opacity: .55; }
          75%  { opacity: .45; }
          100% { transform: translateX(2.625rem); opacity: 0; }
        }
        .ldn-dawn {
          position: absolute;
          inset: auto 0 -0.375rem 0;
          height: 1rem;
          background: radial-gradient(ellipse at 50% 100%, rgba(var(--theme-ui-rgb),.5), transparent 70%);
          animation: dawnLift 5.5s ease-in-out infinite;
        }
        @keyframes dawnLift {
          0%, 100% { opacity: .15; transform: translateY(0.25rem); }
          50%      { opacity: .75; transform: translateY(0); }
        }
        .ldn-horizon {
          position: absolute;
          left: 0.25rem; right: 0.25rem; bottom: 0.3125rem;
          height: 1px;
          background: currentColor;
          opacity: .35;
        }

        /* New York — sun spins with sweeping rays behind it */
        .session-anim-new-york { animation: sunSpin 10s linear infinite, sunBeat 2.4s ease-in-out infinite; }
        @keyframes sunSpin { to { transform: rotate(360deg); } }
        @keyframes sunBeat { 0%,100% { filter: brightness(.9); } 50% { filter: brightness(1.5); } }
        .ny-rays {
          background: conic-gradient(from 0deg, transparent 0 12%, rgba(var(--theme-ui-rgb),.3) 18%, transparent 26% 50%, rgba(var(--theme-ui-rgb),.3) 68%, transparent 76%);
          animation: raySweep 6s linear infinite;
          opacity: .7;
          will-change: transform;
        }
        @keyframes raySweep { to { transform: rotate(-360deg); } }

        /* New York PM — closing bell: sun cools to dusk, first stars appear */
        .session-anim-new-york-pm { animation: pmCool 6s ease-in-out infinite; }
        @keyframes pmCool {
          0%, 100% { transform: translateY(-1px) scale(1.08); opacity: 1; filter: brightness(1.35) saturate(1.2); }
          55%      { transform: translateY(0.1875rem) scale(.9); opacity: .55; filter: brightness(.75) saturate(.6); }
        }
        .pm-dusk {
          position: absolute;
          inset: 0;
          background: linear-gradient(to bottom, transparent 20%, rgba(var(--theme-ui-rgb),.22) 100%);
          transform: translateY(100%);
          animation: duskFall 6s ease-in-out infinite;
        }
        @keyframes duskFall {
          0%, 100% { transform: translateY(100%); opacity: 0; }
          55%      { transform: translateY(0); opacity: 1; }
        }
        .pm-star {
          position: absolute;
          width: 2px; height: 2px;
          border-radius: 624.9375rem;
          background: currentColor;
          box-shadow: 0 0 0.25rem currentColor;
          opacity: 0;
          animation: pmStar 6s ease-in-out infinite;
        }
        .pm-star-1 { top: 0.3125rem; left: 0.375rem; animation-delay: .3s; }
        .pm-star-2 { top: 0.5rem; right: 0.3125rem; animation-delay: .9s; }
        @keyframes pmStar {
          0%, 30%, 100% { opacity: 0; transform: scale(.4); }
          55%, 70%      { opacity: 1; transform: scale(1.2); }
        }
        .pm-horizon {
          position: absolute;
          left: 0.25rem; right: 0.25rem; bottom: 0.3125rem;
          height: 1px;
          background: currentColor;
          opacity: .3;
        }

        /* Out of Session — market asleep: dim cloud breathing with drifting z's */
        .session-anim-out-of-session { animation: cloudSnooze 6.5s ease-in-out infinite; }
        @keyframes cloudSnooze {
          0%, 100% { transform: translateX(-2px) scale(.94); opacity: .4; }
          50%      { transform: translateX(2px) scale(1.02); opacity: .8; }
        }
        .oos-z {
          position: absolute;
          top: 0.75rem; right: 0.1875rem;
          font-size: 0.4375rem;
          font-weight: 800;
          font-style: normal;
          line-height: 1;
          color: currentColor;
          opacity: 0;
          animation: zFloat 3.4s ease-out infinite;
          will-change: transform, opacity;
        }
        .oos-z-2 { animation-delay: 1.7s; }
        @keyframes zFloat {
          0%   { transform: translate(0, 0.25rem) scale(.6) rotate(-8deg); opacity: 0; }
          30%  { opacity: .85; }
          100% { transform: translate(-0.375rem, -0.625rem) scale(1.1) rotate(10deg); opacity: 0; }
        }
        .oos-sweep {
          background: linear-gradient(100deg, transparent 30%, rgba(255,255,255,.06) 50%, transparent 70%);
          transform: translateX(-120%);
          animation: oosSweep 5s ease-in-out infinite;
        }
        @keyframes oosSweep {
          0%, 20% { transform: translateX(-120%); }
          80%, 100% { transform: translateX(120%); }
        }

        .session-tile:hover .session-icon-glyph,
        .session-tile:hover .sparkle { animation-duration: 2s; }

        @media (prefers-reduced-motion: reduce) {
          .session-orb { animation: none; }
          .session-tile::after { display: none; }
          .session-icon-halo, .session-icon-glyph, .sparkle, .ny-rays, .oos-sweep,
          .ldn-mist, .ldn-dawn, .pm-dusk, .pm-star, .oos-z { animation: none !important; }
        }
      `}</style>
    </Card>
  );
}
