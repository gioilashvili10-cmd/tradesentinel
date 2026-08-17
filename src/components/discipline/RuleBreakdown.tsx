import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { ShieldAlert, TrendingDown } from "lucide-react";
import { fmtMoney } from "@/lib/format";
import type { Trade } from "@/lib/trades";
import {
  computeComplianceStats,
  loadDisciplineSettings,
  loadReviews,
  loadRules,
  onDisciplineChange,
  perRuleBreakdown,
  type ComplianceTimeframe,
} from "@/lib/discipline";

const TIMEFRAMES: ComplianceTimeframe[] = ["Daily", "Weekly", "Monthly", "All-Time"];

export function RuleBreakdown({ trades }: { trades: Trade[] }) {
  const [version, setVersion] = useState(0);
  const [timeframe, setTimeframe] = useState<ComplianceTimeframe>("All-Time");
  useEffect(() => onDisciplineChange(() => setVersion((v) => v + 1)), []);

  const { rows, stats, hasData } = useMemo(() => {
    const rules = loadRules();
    const reviews = loadReviews();
    const { strictMode } = loadDisciplineSettings();
    return {
      rows: perRuleBreakdown(trades, reviews, rules),
      stats: computeComplianceStats(trades, reviews, rules, strictMode, timeframe),
      hasData: reviews.length > 0,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trades, timeframe, version]);

  return (
    <Card className="border-border/60 bg-card/80 p-5 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-foreground">
            Rule Compliance
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Which broken rule actually costs you money.
          </p>
        </div>
        <div className="inline-flex overflow-hidden rounded-lg border border-border/60 bg-background/50">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setTimeframe(tf)}
              aria-pressed={timeframe === tf}
              className={`px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                timeframe === tf
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tf === "All-Time" ? "All" : tf.slice(0, 1) + tf.slice(1, 3).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Mini label="Compliance" value={`${stats.rate.toFixed(0)}%`} tone="accent" />
        <Mini label="Clean" value={String(stats.compliant)} tone="accent" />
        <Mini label="Broken" value={String(stats.broken)} tone="negative" />
        <Mini label="Unreviewed" value={String(stats.unreviewed)} tone="muted" />
      </div>

      <div className="mt-4 space-y-2">
        {!hasData ? (
          <div className="rounded-lg border border-dashed border-border/60 bg-background/40 p-6 text-center text-xs text-muted-foreground">
            Complete a post-trade checklist to unlock your rule breakdown.
          </div>
        ) : (
          rows.map((row, i) => {
            const costly = row.broken > 0 && row.costPerBreak < 0;
            return (
              <div
                key={row.rule.id}
                style={{ animationDelay: `${i * 30}ms` }}
                className="cal-pop rounded-lg border border-border/60 bg-background/40 p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {row.rule.label}
                      </span>
                      {row.rule.isCritical && (
                        <ShieldAlert className="h-3 w-3 shrink-0 text-destructive" />
                      )}
                    </div>
                    <div className="mt-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                      <span className="metric-num tabular-nums">{row.followed}</span> followed ·{" "}
                      <span className="metric-num tabular-nums">{row.broken}</span> broken
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div
                      className={`metric-num text-sm tabular-nums ${
                        row.breakRate > 25 ? "neon-neg" : "text-foreground/90"
                      }`}
                      style={{ fontWeight: 700 }}
                    >
                      {row.breakRate.toFixed(0)}%
                    </div>
                    <div className="text-[9px] uppercase tracking-wider text-muted-foreground">
                      break rate
                    </div>
                  </div>
                </div>

                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-foreground/10">
                  <div
                    className="h-full rounded-full bg-destructive/80 transition-[width] duration-700 ease-out"
                    style={{ width: `${Math.min(100, row.breakRate)}%` }}
                  />
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted-foreground">
                  <span>
                    Avg when followed:{" "}
                    <span
                      className={`metric-num tabular-nums ${
                        row.avgPnLFollowed >= 0 ? "text-primary" : "text-destructive"
                      }`}
                    >
                      {fmtMoney(row.avgPnLFollowed)}
                    </span>
                  </span>
                  <span>
                    Avg when broken:{" "}
                    <span
                      className={`metric-num tabular-nums ${
                        row.avgPnLBroken >= 0 ? "text-primary" : "text-destructive"
                      }`}
                    >
                      {row.broken ? fmtMoney(row.avgPnLBroken) : "—"}
                    </span>
                  </span>
                  {costly && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 font-semibold text-destructive">
                      <TrendingDown className="h-2.5 w-2.5" />
                      {fmtMoney(row.costPerBreak)} / break
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}

function Mini({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "accent" | "negative" | "muted";
}) {
  const cls =
    tone === "accent"
      ? "text-primary"
      : tone === "negative"
        ? "text-destructive"
        : "text-foreground/70";
  return (
    <div className="rounded-lg border border-border/60 bg-background/40 p-2.5">
      <div className="truncate text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div className={`metric-num mt-0.5 text-lg tabular-nums ${cls}`} style={{ fontWeight: 700 }}>
        {value}
      </div>
    </div>
  );
}
