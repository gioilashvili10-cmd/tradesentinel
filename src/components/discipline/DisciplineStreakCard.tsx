import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarCheck, Flame, Settings2, ShieldAlert, ShieldCheck, Trophy } from "lucide-react";
import { fmtMoney } from "@/lib/format";
import type { Trade } from "@/lib/trades";
import {
  computeComplianceStats,
  computeDayStreak,
  computeStreak,
  loadDisciplineSettings,
  loadReviews,
  loadRules,
  onDisciplineChange,
  type ComplianceState,
} from "@/lib/discipline";

/** Counts up to `target` once mounted. */
function useCountUp(target: number, duration = 700) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const from = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(from + (target - from) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else setValue(target);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}

const DOT_CLASS: Record<ComplianceState, string> = {
  compliant: "bg-primary shadow-[0_0_0.5rem_rgba(var(--theme-ui-rgb),calc(0.9*var(--glow)))]",
  broken: "bg-destructive shadow-[0_0_0.5rem_currentColor]",
  unreviewed: "bg-foreground/15",
};

export function DisciplineStreakCard({ trades }: { trades: Trade[] }) {
  const [version, setVersion] = useState(0);
  useEffect(() => onDisciplineChange(() => setVersion((v) => v + 1)), []);

  const { streak, dayStreak, stats, hasRules } = useMemo(() => {
    const rules = loadRules();
    const reviews = loadReviews();
    const { strictMode } = loadDisciplineSettings();
    return {
      streak: computeStreak(trades, reviews, rules, strictMode),
      dayStreak: computeDayStreak(trades, reviews, rules, strictMode),
      stats: computeComplianceStats(trades, reviews, rules, strictMode, "All-Time"),
      hasRules: rules.some((r) => r.active),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trades, version]);

  const animCurrent = useCountUp(streak.current);
  const clean = streak.current > 0;

  return (
    <div className="premium-card dashboard-widget relative overflow-hidden p-5">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full opacity-70"
        style={{
          background: clean
            ? "radial-gradient(closest-side, rgba(var(--theme-ui-rgb),0.20), transparent 70%)"
            : "radial-gradient(closest-side, rgba(255,77,109,0.12), transparent 70%)",
        }}
      />

      <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="flex min-w-0 items-center gap-2 text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground">
          {clean ? (
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-destructive" />
          )}
          <span className="truncate">Discipline Streak</span>
        </div>
        <Link
          to="/discipline"
          aria-label="Edit discipline rules"
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border/60 bg-background/50 px-2 py-1 text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
        >
          <Settings2 className="h-3 w-3" /> Rules
        </Link>
      </div>

      <div className="relative mt-4 flex items-end gap-3">
        <div
          className={`metric-num text-5xl leading-none tabular-nums ${clean ? "neon-pos" : "neon-neg"}`}
          style={{ fontWeight: 800 }}
        >
          {Math.round(animCurrent)}
        </div>
        <div className="min-w-0 pb-1">
          <div className="text-xs font-semibold text-foreground/80">
            clean trade{streak.current === 1 ? "" : "s"} in a row
          </div>
          <div className="mt-0.5 flex items-center gap-1 text-[0.6875rem] text-muted-foreground">
            <Trophy className="h-3 w-3 shrink-0 text-primary" /> Best:{" "}
            <span className="metric-num tabular-nums text-foreground/90">{streak.best}</span>
          </div>
        </div>
        {clean && (
          <Flame className="ml-auto h-8 w-8 shrink-0 animate-pulse text-primary drop-shadow-[0_0_0.625rem_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]" />
        )}
      </div>

      {/* Day-based streak */}
      <div className="relative mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-background/40 px-3 py-2">
        <CalendarCheck
          className={`h-3.5 w-3.5 shrink-0 ${dayStreak.current > 0 ? "text-primary" : "text-muted-foreground"}`}
        />
        <span className="text-[0.6875rem] text-muted-foreground">
          <span className="metric-num tabular-nums text-foreground/95">{dayStreak.current}</span>{" "}
          day{dayStreak.current === 1 ? "" : "s"} following risk rules
        </span>
        <span className="ml-auto text-[0.625rem] uppercase tracking-wider text-muted-foreground/80">
          Best {dayStreak.best}d
        </span>
      </div>


      {/* Last 20 trades strip */}
      <div className="relative mt-4">
        <div className="mb-1.5 text-[0.625rem] font-semibold uppercase tracking-widest text-muted-foreground">
          {streak.recent.length === 0
            ? "Recent trades"
            : `Last ${streak.recent.length} trade${streak.recent.length === 1 ? "" : "s"}`}
        </div>

        <div className="flex flex-wrap gap-1">
          {streak.recent.length === 0 ? (
            <span className="text-[0.6875rem] text-muted-foreground/70">No trades yet.</span>
          ) : (
            streak.recent.map((state, i) => (
              <span
                key={i}
                title={state}
                className={`h-2.5 w-2.5 rounded-full ${DOT_CLASS[state]}`}
              />
            ))
          )}
        </div>
      </div>

      {/* Compliance summary */}
      <div className="relative mt-4 grid grid-cols-3 gap-2 border-t border-border/50 pt-4">
        <Stat label="Compliance" value={`${stats.rate.toFixed(0)}%`} tone="accent" />
        <Stat
          label="Clean P&L"
          value={fmtMoney(stats.compliantPnL)}
          tone={stats.compliantPnL >= 0 ? "positive" : "negative"}
        />
        <Stat
          label="Broke rules"
          value={fmtMoney(stats.brokenPnL)}
          tone={stats.brokenPnL >= 0 ? "positive" : "negative"}
        />
      </div>

      {!hasRules ? (
        <div className="relative mt-4 rounded-lg border border-dashed border-border/60 bg-background/40 p-3 text-center text-[0.6875rem] text-muted-foreground">
          Create your rule checklist to start a streak.{" "}
          <Link
            to="/discipline"
            className="font-semibold text-primary hover:underline"
          >
            Set it up
          </Link>
        </div>
      ) : (
        !clean &&
        streak.topBrokenRuleLabel && (
          <div className="relative mt-4 rounded-lg border border-destructive/30 bg-destructive/[0.06] p-3 text-[0.6875rem] text-muted-foreground">
            <span className="font-semibold text-destructive">Streak reset.</span> The rule you break
            most often: <span className="font-semibold text-foreground/90">{streak.topBrokenRuleLabel}</span>
          </div>
        )
      )}

      {stats.unreviewed > 0 && (
        <div className="relative mt-2 text-[0.6875rem] text-muted-foreground">
          <span className="metric-num tabular-nums text-foreground/90">{stats.unreviewed}</span>{" "}
          trade{stats.unreviewed === 1 ? "" : "s"} still unreviewed — open one to complete its
          checklist.
        </div>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "accent" | "positive" | "negative";
}) {
  const cls =
    tone === "positive" ? "neon-pos" : tone === "negative" ? "neon-neg" : "text-primary";
  return (
    <div className="min-w-0">
      <div className="truncate text-[0.5625rem] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div className={`metric-num mt-0.5 truncate text-sm tabular-nums ${cls}`} style={{ fontWeight: 700 }}>
        {value}
      </div>
    </div>
  );
}
