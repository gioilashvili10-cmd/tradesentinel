import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ShieldAlert, ShieldCheck, TrendingDown, Flame, ChevronRight } from "lucide-react";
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
  const [open, setOpen] = useState(false);
  useEffect(() => onDisciplineChange(() => setVersion((v) => v + 1)), []);

  const { rows, stats, hasData, worstId } = useMemo(() => {
    const rules = loadRules();
    const reviews = loadReviews();
    const { strictMode } = loadDisciplineSettings();
    const breakdown = perRuleBreakdown(trades, reviews, rules);
    const worst = breakdown
      .filter((r) => r.broken > 0 && r.costPerBreak < 0)
      .sort((a, b) => a.costPerBreak - b.costPerBreak)[0];
    return {
      rows: [...breakdown].sort((a, b) => b.breakRate - a.breakRate || b.broken - a.broken),
      stats: computeComplianceStats(trades, reviews, rules, strictMode, timeframe),
      hasData: reviews.length > 0,
      worstId: worst?.rule.id ?? null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trades, timeframe, version]);

  const rate = Math.max(0, Math.min(100, stats.rate));

  const extras = useMemo(() => {
    const totalBreaks = rows.reduce((s, r) => s + r.broken, 0);
    const totalCost = rows.reduce(
      (s, r) => s + (r.costPerBreak < 0 ? r.costPerBreak * r.broken : 0),
      0,
    );
    const criticalBroken = rows.filter((r) => r.rule.isCritical && r.broken > 0).length;
    const best = [...rows].sort((a, b) => a.breakRate - b.breakRate)[0] ?? null;
    return { totalBreaks, totalCost, criticalBroken, best };
  }, [rows]);

  return (
    <Card className="dashboard-widget dsc-sheen group relative overflow-hidden p-4 active:scale-[0.99]">
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 -top-24 h-56 w-56 rounded-full bg-primary/10 blur-3xl"
      />

      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative block w-full text-left"
        aria-label="Open full rule compliance breakdown"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <Ring value={rate} size={56} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <h3 className="truncate text-xs font-semibold uppercase tracking-widest text-foreground/90">
                  Rule Compliance
                </h3>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.625rem] font-medium uppercase tracking-tight">
                <span className="inline-flex items-center gap-1 text-primary">
                  <span className="h-1 w-1 rounded-full bg-primary" />
                  <span className="metric-num tabular-nums">{stats.compliant}</span> clean
                </span>
                <span className="text-foreground/20">/</span>
                <span className="inline-flex items-center gap-1 text-destructive">
                  <span className="h-1 w-1 rounded-full bg-destructive" />
                  <span className="metric-num tabular-nums">{stats.broken}</span> broken
                </span>
                <span className="text-foreground/20">/</span>
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <span className="h-1 w-1 rounded-full bg-muted-foreground" />
                  <span className="metric-num tabular-nums">{stats.unreviewed}</span> unreviewed
                </span>
              </div>
            </div>
          </div>
          <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
        </div>

        {hasData && rows.length > 0 && (
          <div className="mt-4 space-y-2.5">
            {rows.slice(0, 3).map((row) => {
              const broken = row.breakRate > 0;
              return (
                <div key={row.rule.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 flex-1 truncate text-[0.8125rem] text-muted-foreground transition-colors group-hover:text-foreground/85">
                    {row.rule.label}
                  </span>
                  <div className="flex w-28 shrink-0 items-center gap-3">
                    <span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/[0.07]">
                      <span
                        className={`block h-full rounded-full transition-[width] duration-700 ease-out ${
                          broken ? "bg-destructive" : "bg-primary/25"
                        }`}
                        style={{ width: `${Math.max(broken ? 8 : 100, Math.min(100, row.breakRate))}%` }}
                      />
                    </span>
                    <span
                      className={`metric-num w-8 text-right text-[0.6875rem] font-bold tabular-nums ${
                        broken ? "text-destructive" : "text-primary"
                      }`}
                    >
                      {row.breakRate.toFixed(0)}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!hasData && (
          <p className="mt-3 text-[0.6875rem] text-muted-foreground">
            Complete a post-trade checklist to unlock your rule breakdown.
          </p>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-border/40 pt-3">
          <span className="text-[0.5625rem] font-bold uppercase tracking-[0.2em] text-muted-foreground/70">
            {rows.length} rules tracked · tap for detail
          </span>
          <span className="flex gap-0.5">
            <span className="h-1 w-1 animate-pulse rounded-[1px] bg-primary" />
            <span className="h-1 w-1 rounded-[1px] bg-foreground/15" />
            <span className="h-1 w-1 rounded-[1px] bg-foreground/15" />
          </span>
        </div>
      </button>


      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base">Rule Compliance</DialogTitle>
            <DialogDescription className="text-xs">
              Full breakdown of every rule and what breaking it costs you.
            </DialogDescription>
          </DialogHeader>

          <div className="inline-flex overflow-hidden rounded-lg border border-border/60 bg-background/50">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                aria-pressed={timeframe === tf}
                className={`px-2.5 py-1 text-[0.625rem] font-semibold uppercase tracking-wider transition-colors ${
                  timeframe === tf
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tf === "All-Time" ? "All" : tf}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border/60 bg-background/40 p-4">
            <Ring value={rate} />
            <div className="grid min-w-[11.25rem] flex-1 grid-cols-3 gap-2">
              <Mini label="Clean" value={String(stats.compliant)} tone="accent" />
              <Mini label="Broken" value={String(stats.broken)} tone="negative" />
              <Mini label="Unreviewed" value={String(stats.unreviewed)} tone="muted" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Mini label="Total breaks" value={String(extras.totalBreaks)} tone="muted" />
            <Mini
              label="Leaked P&L"
              value={extras.totalCost < 0 ? fmtMoney(extras.totalCost) : "—"}
              tone={extras.totalCost < 0 ? "negative" : "muted"}
            />
            <Mini
              label="Critical broken"
              value={String(extras.criticalBroken)}
              tone={extras.criticalBroken > 0 ? "negative" : "accent"}
            />
            <Mini
              label="Most respected"
              value={extras.best ? `${(100 - extras.best.breakRate).toFixed(0)}%` : "—"}
              tone="accent"
            />
          </div>
          {extras.best && (
            <p className="-mt-1 truncate text-[0.625rem] text-muted-foreground">
              Most respected rule: {extras.best.rule.label}
            </p>
          )}

          <div className="space-y-2.5">
            {rows.map((row, i) => (
              <RuleRow key={row.rule.id} row={row} index={i} worstId={worstId} />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}


type Row = ReturnType<typeof perRuleBreakdown>[number];

function RuleRow({
  row,
  index,
  worstId,
  compact = false,
}: {
  row: Row;
  index: number;
  worstId: string | null;
  compact?: boolean;
}) {
  const costly = row.broken > 0 && row.costPerBreak < 0;
  const isWorst = row.rule.id === worstId;
  return (
    <div
      style={{ animationDelay: `${index * 40}ms` }}
      className={`cal-pop dsc-lift rounded-xl border p-3.5 ${
        isWorst ? "border-destructive/40 bg-destructive/[0.06]" : "border-border/60 bg-background/40"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-semibold tracking-tight text-foreground">
              {row.rule.label}
            </span>
            {row.rule.isCritical && (
              <span className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-1.5 py-[1px] text-[0.5625rem] font-bold uppercase tracking-wider text-destructive">
                <ShieldAlert className="h-2.5 w-2.5" />
                Critical
              </span>
            )}
            {isWorst && (
              <span className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/15 px-1.5 py-[1px] text-[0.5625rem] font-bold uppercase tracking-wider text-destructive">
                <Flame className="h-2.5 w-2.5" />
                Biggest leak
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-2 text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              <span className="metric-num tabular-nums text-primary">{row.followed}</span>
              followed
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
              <span className="metric-num tabular-nums text-destructive">{row.broken}</span>
              broken
            </span>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div
            className={`metric-num text-lg tabular-nums ${
              row.breakRate > 25 ? "neon-neg" : "text-foreground/90"
            }`}
            style={{ fontWeight: 700 }}
          >
            {row.breakRate.toFixed(0)}%
          </div>
          <div className="text-[0.5625rem] uppercase tracking-wider text-muted-foreground">
            break rate
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex h-1.5 overflow-hidden rounded-full bg-foreground/10">
        <div
          className="h-full bg-primary/70 transition-[width] duration-700 ease-out"
          style={{ width: `${Math.max(0, 100 - Math.min(100, row.breakRate))}%` }}
        />
        <div
          className="h-full bg-destructive transition-[width] duration-700 ease-out"
          style={{ width: `${Math.min(100, row.breakRate)}%` }}
        />
      </div>

      {!compact && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <PnLTile label="Avg followed" value={row.avgPnLFollowed} />
          <PnLTile label="Avg broken" value={row.broken ? row.avgPnLBroken : null} />
          <div
            className={`rounded-lg border px-2.5 py-1.5 ${
              costly ? "border-destructive/40 bg-destructive/10" : "border-border/60 bg-background/30"
            }`}
          >
            <div className="text-[0.5625rem] font-semibold uppercase tracking-widest text-muted-foreground">
              Cost / break
            </div>
            <div
              className={`metric-num mt-0.5 inline-flex items-center gap-1 text-sm tabular-nums ${
                costly ? "text-destructive" : "text-foreground/60"
              }`}
            >
              {costly && <TrendingDown className="h-3 w-3" />}
              {costly ? fmtMoney(row.costPerBreak) : "—"}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


function Ring({ value, size = 92 }: { value: number; size?: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const small = size < 70;
  const tone = value >= 80 ? "var(--primary)" : value >= 50 ? "var(--primary)" : "var(--destructive)";
  return (
    <div className="relative shrink-0" style={{ height: size, width: size }}>

      <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--border)" strokeWidth={small ? 5 : 7} opacity={0.5} />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth={small ? 5 : 7}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * value) / 100}
          style={{
            transition: "stroke-dashoffset 900ms cubic-bezier(0.22,1,0.36,1)",
            filter: `drop-shadow(0 0 6px color-mix(in oklab, ${tone} calc(45% * var(--glow)), transparent))`,
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={`metric-num leading-none tabular-nums ${
            small ? "text-[0.8125rem] font-bold text-primary" : "text-xl text-foreground"
          }`}
        >
          {value.toFixed(0)}%
        </span>

        {!small && (
          <span className="mt-1 text-[0.5rem] font-semibold uppercase tracking-widest text-muted-foreground">
            Compliance
          </span>
        )}
      </div>

    </div>
  );
}

function PnLTile({ label, value }: { label: string; value: number | null }) {
  const pos = (value ?? 0) >= 0;
  return (
    <div className="rounded-lg border border-border/60 bg-background/30 px-2.5 py-1.5">
      <div className="truncate text-[0.5625rem] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div
        className={`metric-num mt-0.5 text-sm tabular-nums ${
          value === null ? "text-foreground/50" : pos ? "text-primary" : "text-destructive"
        }`}
      >
        {value === null ? "—" : fmtMoney(value)}
      </div>
    </div>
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
  const border =
    tone === "accent"
      ? "border-primary/25"
      : tone === "negative"
        ? "border-destructive/25"
        : "border-border/60";
  return (
    <div className={`dsc-lift rounded-xl border ${border} bg-background/40 px-3 py-2`}>
      <div className="truncate text-[0.5625rem] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div className={`metric-num mt-0.5 text-lg tabular-nums ${cls}`} style={{ fontWeight: 700 }}>
        {value}
      </div>
    </div>
  );
}
