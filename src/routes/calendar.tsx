import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Clock,
  Flame,
  Tag as TagIcon,
  FileText,
  Filter,
  Share2,
} from "lucide-react";
import { CalendarShareDialog } from "@/components/calendar/CalendarShareDialog";
import { computeMetrics, countsInRR, loadTrades, tradeStrategy, type Trade } from "@/lib/trades";

export const Route = createFileRoute("/calendar")({
  head: () => ({
    meta: [
      { title: "Calendar — Realm" },
      { name: "description", content: "Monthly PnL calendar of your trading activity." },
    ],
  }),
  component: CalendarPage,
});

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function CalendarPage() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [openDay, setOpenDay] = useState<Date | null>(null);
  const [openWeek, setOpenWeek] = useState<number | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    const load = () => setTrades(loadTrades(true));
    load();
    window.addEventListener("storage", load);
    window.addEventListener("ts-trades-change", load);
    window.addEventListener("ts-accounts-change", load);
    return () => {
      window.removeEventListener("storage", load);
      window.removeEventListener("ts-trades-change", load);
      window.removeEventListener("ts-accounts-change", load);
    };
  }, []);

  const monthLabel = cursor.toLocaleString(undefined, { month: "long", year: "numeric" });

  const monthTrades = useMemo(() => {
    return trades.filter((t) => {
      const d = new Date(t.datetime);
      return d.getFullYear() === cursor.getFullYear() && d.getMonth() === cursor.getMonth();
    });
  }, [trades, cursor]);

  const monthMetrics = useMemo(() => computeMetrics(monthTrades), [monthTrades]);

  const byDay = useMemo(() => {
    const map = new Map<string, { pnl: number; count: number; trades: Trade[] }>();
    for (const t of monthTrades) {
      const d = new Date(t.datetime);
      const key = dayKey(d);
      const v = map.get(key) ?? { pnl: 0, count: 0, trades: [] };
      v.pnl += t.returned;
      v.count += 1;
      v.trades.push(t);
      map.set(key, v);
    }
    return map;
  }, [monthTrades]);

  /* weekends only take space when something was actually traded on them */
  const cols = useMemo(() => (monthTrades.some((t) => { const g = new Date(t.datetime).getDay(); return g === 0 || g === 6; }) ? 7 : 5), [monthTrades]);
  /* a month that starts on a weekend would otherwise open with an empty row */
  const weeks = useMemo(() => buildWeeks(cursor).filter((w) => w.slice(0, cols).some((c) => c.inMonth)), [cursor, cols]);
  const { greenDays, redDays, dayWinRate } = useMemo(() => {
    let g = 0, r = 0;
    byDay.forEach((v) => { if (v.pnl > 0.005) g++; else if (v.pnl < -0.005) r++; });
    return { greenDays: g, redDays: r, dayWinRate: g + r ? (g / (g + r)) * 100 : null };
  }, [byDay]);

  /* the month's biggest day, for the size bar under each amount */
  const peak = useMemo(() => Math.max(0, ...Array.from(byDay.values(), (v) => Math.abs(v.pnl))), [byDay]);

  const openInfo = openDay ? byDay.get(dayKey(openDay)) : null;

  const weekInfo = useMemo(() => {
    if (openWeek === null || !weeks[openWeek]) return { trades: [] as Trade[], label: "" };
    const cells = weeks[openWeek];
    const wTrades = cells.flatMap((c) => byDay.get(dayKey(c.date))?.trades ?? []);
    const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return {
      trades: wTrades,
      label: `Week ${openWeek + 1} · ${fmt(cells[0].date)} – ${fmt(cells[cells.length - 1].date)}`,
    };
  }, [openWeek, weeks, byDay]);

  return (
    <div className="cj relative mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-6xl flex-col px-4 py-6 sm:px-6 sm:py-8 rise-in">
      <section className="cj-panel cj-hero">
      <div className="cj-topbar">
        <span className="cj-mono cj-dim">P&amp;L Calendar</span>
        <div className="cj-nav">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
            className="cj-icon-btn"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
            className="cj-icon-btn"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const d = new Date();
              setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
            }}
            className="cj-today cj-mono"
          >
            Today
          </button>
          <button type="button" onClick={() => setShareOpen(true)} className="cj-today cj-mono" aria-label="Share this month as an image" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Share2 className="h-3.5 w-3.5" /> Share
          </button>
        </div>
      </div>

      <div className="cj-head">
        <div>
          <h1 className="cj-title">
            {cursor.toLocaleString(undefined, { month: "long" })} <span className="cj-year">{cursor.getFullYear()}</span>
          </h1>
          <div className="cj-statline">
            <span className="cj-stat"><i className="cj-dot is-pos" /><b className="cj-strong">{greenDays}</b> green day{greenDays === 1 ? "" : "s"}</span>
            <span className="cj-stat"><i className="cj-dot is-neg" /><b className="cj-strong">{redDays}</b> red day{redDays === 1 ? "" : "s"}</span>
            <span className="cj-stat"><b className="cj-strong">{dayWinRate === null ? "—" : `${dayWinRate.toFixed(0)}%`}</b> day win rate</span>
          </div>
        </div>
        <div className="cj-net">
          <span className="cj-mono cj-dim">Net P&amp;L</span>
          <span className={`cj-net-val ${monthMetrics.netPnL > 0 ? "is-pos" : monthMetrics.netPnL < 0 ? "is-neg" : ""}`}>{fmtMoney(monthMetrics.netPnL)}</span>
        </div>
      </div>

      </section>

      <section className="cj-panel cj-sheet">
      <div key={monthLabel} className={`cj-board ${cols === 7 ? "is-wide" : ""}`} style={{ "--cols": cols } as CSSProperties}>
        <div className="cj-row cj-dow">
          {DAYS.slice(0, cols).map((d) => (
            <span key={d} className="cj-mono cj-dim">{d}</span>
          ))}
          <span className="cj-mono cj-dim">Week</span>
        </div>

        {weeks.map((week, wi) => {
          const cells = week.slice(0, cols);
          const weekTrades = week.flatMap((c) => byDay.get(dayKey(c.date))?.trades ?? []);
          const weekPnl = weekTrades.reduce((sum, t) => sum + t.returned, 0);

          return (
            <div key={wi} className="cj-row">
              {cells.map((c, i) => {
                if (!c.inMonth) return <div key={i} className="cj-void" aria-hidden />;
                const info = byDay.get(dayKey(c.date));
                const isToday = sameDay(c.date, new Date());
                const flat = !!info && Math.abs(info.pnl) < 0.005;
                const positive = !!info && info.pnl > 0;
                const future = !info && c.date > new Date();
                const tone = !info ? (future ? "is-empty is-future" : "is-empty") : flat ? "is-flat" : positive ? "is-pos" : "is-neg";
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => info && setOpenDay(c.date)}
                    disabled={!info}
                    style={{ animationDelay: `${(wi * 7 + i) * 14}ms` }}
                    className={`cj-cell cal-pop ${tone} ${isToday ? "is-today" : ""}`}
                  >
                    <span className="cj-day">{c.date.getDate()}</span>
                    {info && (
                      <span className="cj-cellbody">
                        <span className="cj-amt">
                          <span className="cj-full">{fmtMoney(info.pnl)}</span>
                          <span className="cj-short">{fmtCompactMoney(info.pnl)}</span>
                        </span>
                        <span className="cj-mono cj-dim cj-small">
                          {info.count}<span className="cj-long"> trade{info.count === 1 ? "" : "s"}</span><span className="cj-tiny">T</span>
                        </span>
                        <span className="cj-meter" aria-hidden><i style={{ width: flat || !peak ? "0%" : `${Math.max(12, (Math.abs(info.pnl) / peak) * 100)}%` }} /></span>
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                disabled={weekTrades.length === 0}
                onClick={() => weekTrades.length && setOpenWeek(wi)}
                style={{ animationDelay: `${(wi * 7 + 7) * 14}ms` }}
                className={`cj-week cal-pop ${weekTrades.length === 0 ? "is-empty" : weekPnl >= 0 ? "is-pos" : "is-neg"}`}
                aria-label={weekTrades.length ? `Open week ${wi + 1} recap` : undefined}
              >
                <span className="cj-mono cj-dim cj-tiny-label">Week {wi + 1}</span>
                <span className="cj-weekamt">
                  {weekTrades.length === 0 ? "—" : (
                    <>
                      <span className="cj-full">{fmtMoney(weekPnl)}</span>
                      <span className="cj-short">{fmtCompactMoney(weekPnl)}</span>
                    </>
                  )}
                </span>
                {weekTrades.length > 0 && <span className="cj-mono cj-faint cj-tiny-label">{weekTrades.length} trade{weekTrades.length === 1 ? "" : "s"}</span>}
              </button>
            </div>
          );
        })}
      </div>

      <div className="cj-foot cj-mono cj-dim">
        <span>{byDay.size} trading day{byDay.size === 1 ? "" : "s"} · {monthTrades.length} trade{monthTrades.length === 1 ? "" : "s"}</span>
      </div>
      </section>

      <TradesModal
        open={!!(openDay && openInfo)}
        badge={openDay ? String(openDay.getDate()) : ""}
        title={
          openDay
            ? openDay.toLocaleDateString(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })
            : ""
        }
        trades={openInfo?.trades ?? []}
        onClose={() => setOpenDay(null)}
      />

      <TradesModal
        open={openWeek !== null && weekInfo.trades.length > 0}
        badge={openWeek !== null ? `W${openWeek + 1}` : ""}
        title={weekInfo.label}
        trades={weekInfo.trades}
        groupByDay
        onClose={() => setOpenWeek(null)}
      />

      <CalendarShareDialog open={shareOpen} onClose={() => setShareOpen(false)} cursor={cursor} monthTrades={monthTrades} />
    </div>
  );
}

/** Smoothly counts a value up from 0 when `active` flips true. */
function useCountUp(target: number, active: boolean, duration = 900) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!active) {
      setValue(0);
      return;
    }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(target * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, active, duration]);
  return value;
}


function TradesModal({
  open,
  badge,
  title,
  trades,
  groupByDay = false,
  onClose,
}: {
  open: boolean;
  badge: string;
  title: string;
  trades: Trade[];
  groupByDay?: boolean;
  onClose: () => void;
}) {
  const wins = trades.filter((t) => t.status === "Win").length;
  const losses = trades.filter((t) => t.status === "Loss").length;
  const pnl = trades.reduce((sum, t) => sum + t.returned, 0);

  const animPnl = useCountUp(pnl, open);
  const animWins = useCountUp(wins, open);
  const animLosses = useCountUp(losses, open);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!open) {
      setRevealed(false);
      return;
    }
    const id = window.setTimeout(() => setRevealed(true), 120);
    return () => window.clearTimeout(id);
  }, [open]);

  const closed = wins + losses;
  const winRate = closed ? (wins / closed) * 100 : 0;
  const positive = pnl >= 0;

  const performer =
    pnl > 0 && winRate >= 70
      ? { label: "High Performer", tone: "amber" as const }
      : winRate >= 50
        ? { label: "Disciplined", tone: "primary" as const }
        : pnl < 0
          ? { label: "Needs Review", tone: "destructive" as const }
          : null;

  const sorted = [...trades].sort(
    (a, b) => new Date(a.datetime).getTime() - new Date(b.datetime).getTime(),
  );

  const groups: Array<{ label: string; pnl: number; trades: Trade[] }> = [];
  if (groupByDay) {
    const map = new Map<string, Trade[]>();
    for (const t of sorted) {
      const d = new Date(t.datetime);
      const key = dayKey(d);
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    for (const [, list] of map) {
      groups.push({
        label: new Date(list[0].datetime).toLocaleDateString(undefined, {
          weekday: "long",
          month: "short",
          day: "numeric",
        }),
        pnl: list.reduce((sum, t) => sum + t.returned, 0),
        trades: list,
      });
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] w-[min(96vw,42rem)] max-w-none overflow-hidden border-border/60 bg-card/95 p-0 backdrop-blur">
        <DialogHeader className="border-b border-border/60 px-4 py-4 sm:px-6">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/15 text-sm font-bold tabular-nums text-primary"
              style={{ boxShadow: "0 0 1.25rem rgba(var(--theme-ui-rgb),calc(0.3*var(--glow)))" }}
            >
              {badge}
            </div>
            <div className="min-w-0">
              <DialogTitle className="truncate text-base font-semibold tracking-tight sm:text-lg">
                {title}
              </DialogTitle>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {trades.length} trade{trades.length === 1 ? "" : "s"}
                </span>
                <span>•</span>
                <span className="tabular-nums">{winRate.toFixed(1)}% win</span>
                {performer && (
                  <Badge
                    variant="outline"
                    className={`gap-1 border-0 px-2 py-0.5 text-[0.625rem] uppercase tracking-wider ${
                      performer.tone === "amber"
                        ? "bg-amber-500/15 text-amber-400"
                        : performer.tone === "primary"
                          ? "bg-primary/15 text-primary"
                          : "bg-destructive/15 text-destructive"
                    }`}
                  >
                    <Flame className="h-3 w-3" />
                    {performer.label}
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          {/* Stats banner */}
          <Card
            className={`cal-pop border p-4 ${
              positive ? "border-primary/30 bg-primary/5" : "border-destructive/30 bg-destructive/5"
            }`}
          >
            <div className="grid grid-cols-3 items-center gap-4">
              <div>
                <div className="metric-num text-2xl font-extrabold tabular-nums text-primary">
                  {Math.round(animWins)}
                </div>
                <div className="text-[0.625rem] uppercase tracking-widest text-muted-foreground">Wins</div>
              </div>
              <div>
                <div className="metric-num text-2xl font-extrabold tabular-nums text-destructive">
                  {Math.round(animLosses)}
                </div>
                <div className="text-[0.625rem] uppercase tracking-widest text-muted-foreground">Losses</div>
              </div>
              <div className="text-right">
                <div
                  className={`metric-num flex items-center justify-end gap-1 text-xl font-extrabold tabular-nums ${
                    positive ? "text-primary" : "text-destructive"
                  }`}
                >
                  <TrendingUp className={`h-4 w-4 ${positive ? "" : "rotate-180"}`} />
                  {fmtMoney(animPnl)}
                </div>
                <div className="text-[0.625rem] uppercase tracking-widest text-muted-foreground">Total P&L</div>
              </div>
            </div>
            <div className="mt-3 space-y-1">
              <div className="flex items-center justify-between text-[0.625rem] uppercase tracking-widest text-muted-foreground">
                <span>Win Rate</span>
                <span className="tabular-nums text-foreground">{winRate.toFixed(1)}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-background/60">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary to-primary/60 transition-[width] duration-[900ms] ease-out"
                  style={{
                    width: `${revealed ? Math.max(2, winRate) : 0}%`,
                    boxShadow: "0 0 0.625rem rgba(var(--theme-ui-rgb),calc(0.6*var(--glow)))",
                  }}
                />
              </div>
            </div>
          </Card>

          {groupByDay ? (
            <div className="space-y-4">
              {groups.map((g, gi) => (
                <div key={g.label} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[0.625rem] font-semibold uppercase tracking-widest text-muted-foreground">
                      {g.label}
                    </span>
                    <span className="h-px flex-1 bg-border/60" />
                    <span
                      className={`metric-num text-xs font-extrabold tabular-nums ${
                        g.pnl >= 0 ? "text-primary" : "text-destructive"
                      }`}
                    >
                      {fmtMoney(g.pnl)}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {g.trades.map((t, i) => (
                      <TradeRow key={t.id} trade={t} index={gi * 2 + i} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Filter className="h-3.5 w-3.5" />
                <span className="rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-primary">
                  All Trades
                </span>
                <span className="rounded-md border border-border/60 bg-background/60 px-2 py-1">By Time</span>
              </div>
              <div className="space-y-2">
                {sorted.map((t, i) => (
                  <TradeRow key={t.id} trade={t} index={i} />
                ))}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TradeRow({ trade, index = 0 }: { trade: Trade; index?: number }) {
  const positive = trade.returned >= 0;
  const side = trade.direction === "Long" ? "BUY" : "SELL";
  const sideColor = trade.direction === "Long" ? "bg-primary/15 text-primary" : "bg-destructive/15 text-destructive";
  const time = new Date(trade.datetime).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <Card
      style={{ animationDelay: `${120 + index * 60}ms` }}
      className={`cal-pop border p-3 transition-transform duration-200 hover:-translate-y-0.5 ${
        positive ? "border-l-4 border-l-primary border-y-border/60 border-r-border/60" : "border-l-4 border-l-destructive border-y-border/60 border-r-border/60"
      } bg-background/40`}
    >

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-md px-2 py-0.5 text-[0.625rem] font-bold uppercase tracking-wider ${sideColor}`}>
            {side} {trade.ticker}
          </span>
          {tradeStrategy(trade) && (
            <span className="rounded-md border border-border/60 bg-background/60 px-2 py-0.5 text-[0.625rem] text-muted-foreground">
              {tradeStrategy(trade)}
            </span>
          )}
          {trade.session && (
            <span className="rounded-md border border-border/60 bg-background/60 px-2 py-0.5 text-[0.625rem] text-muted-foreground">
              {trade.session}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" />
            <span className="tabular-nums">{time}</span>
          </span>
          <span
            className={`text-sm font-bold tabular-nums ${
              positive ? "text-primary" : "text-destructive"
            }`}
          >
            {fmtMoney(trade.returned)}
          </span>
        </div>
      </div>

      {trade.psychTags && trade.psychTags.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <TagIcon className="h-3 w-3 text-muted-foreground" />
          {trade.psychTags.map((tag) => (
            <span
              key={tag}
              className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[0.625rem] text-primary"
            >
              {tag.startsWith("#") ? tag.toLowerCase() : `#${tag.toLowerCase()}`}
            </span>
          ))}
        </div>
      )}

      {trade.notes && (
        <div
          className={`mt-2 flex gap-2 rounded-md border-l-2 p-2 text-xs text-muted-foreground ${
            positive ? "border-l-primary/60 bg-primary/5" : "border-l-destructive/60 bg-destructive/5"
          }`}
        >
          <FileText className="mt-0.5 h-3 w-3 flex-shrink-0" />
          <p className="leading-relaxed">{trade.notes}</p>
        </div>
      )}
    </Card>
  );
}

function SummaryPill({
  label,
  value,
  tone = "default",
  filled,
}: {
  label: string;
  value: string;
  tone?: "default" | "positive" | "negative";
  filled?: boolean;
}) {
  const c =
    tone === "positive" ? "text-primary" : tone === "negative" ? "text-destructive" : "text-foreground";
  const wrap = filled
    ? tone === "positive"
      ? "border-primary/40 bg-primary/10 shadow-[0_0_1.125rem_-0.375rem_rgba(var(--theme-ui-rgb),calc(0.45*var(--glow)))]"
      : tone === "negative"
        ? "border-destructive/40 bg-destructive/10 shadow-[0_0_1.125rem_-0.375rem_rgba(239,68,68,0.45)]"
        : "glass-card border-0"
    : "glass-card border-0";
  return (
    <div className={`flex items-center gap-2 rounded-md ${filled ? "border" : ""} px-3 py-2 text-sm ${wrap}`}>
      <span className="text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}:
      </span>
      <span className={`font-semibold tabular-nums ${c}`}>{value}</span>
    </div>
  );
}


function buildWeeks(cursor: Date) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7)); // weeks start on Monday
  const weeks: { date: Date; inMonth: boolean }[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: { date: Date; inMonth: boolean }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + w * 7 + i);
      week.push({ date: d, inMonth: d.getMonth() === cursor.getMonth() });
    }
    if (week[0].date > last) break;
    weeks.push(week);
  }
  return weeks;
}

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Short form for tight calendar tiles: +$596, -$1.2k. */
function fmtCompactMoney(n: number) {
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (abs >= 10000) return `${sign}$${(abs / 1000).toFixed(0)}k`;
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1)}k`;
  return `${sign}$${Math.round(abs)}`;
}

function fmtMoney(n: number) {
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
