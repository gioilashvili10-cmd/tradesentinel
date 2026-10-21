import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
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
} from "lucide-react";
import { computeMetrics, countsInRR, loadTrades, type Trade } from "@/lib/trades";

export const Route = createFileRoute("/calendar")({
  head: () => ({
    meta: [
      { title: "Calendar — Trade Sentinel" },
      { name: "description", content: "Monthly PnL calendar of your trading activity." },
    ],
  }),
  component: CalendarPage,
});

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function CalendarPage() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [openDay, setOpenDay] = useState<Date | null>(null);
  const [openWeek, setOpenWeek] = useState<number | null>(null);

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

  const weeks = useMemo(() => buildWeeks(cursor), [cursor]);

  const openInfo = openDay ? byDay.get(dayKey(openDay)) : null;

  const weekInfo = useMemo(() => {
    if (openWeek === null || !weeks[openWeek]) return { trades: [] as Trade[], label: "" };
    const cells = weeks[openWeek];
    const wTrades = cells.flatMap((c) => byDay.get(dayKey(c.date))?.trades ?? []);
    const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return {
      trades: wTrades,
      label: `Week ${openWeek + 1} · ${fmt(cells[0].date)} – ${fmt(cells[6].date)}`,
    };
  }, [openWeek, weeks, byDay]);

  return (
    <div className="relative mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-7xl flex-col px-4 py-5 sm:px-6 sm:py-6 rise-in">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 sm:gap-3">
          <Button
            variant="outline"
            size="icon"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
            className="glass-card h-9 w-9 shrink-0 border-0 bg-transparent hover:text-primary"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary shadow-[0_0_24px_rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))] sm:h-10 sm:w-10">
            <CalendarDays className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{monthLabel}</h1>
          <Button
            variant="outline"
            size="icon"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
            className="glass-card h-9 w-9 shrink-0 border-0 bg-transparent hover:text-primary"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <SummaryPill label="Trades" value={String(monthMetrics.total)} />
          <SummaryPill
            label="P&L"
            value={fmtMoney(monthMetrics.netPnL)}
            tone={monthMetrics.netPnL >= 0 ? "positive" : "negative"}
            filled
          />
          <SummaryPill label="Win" value={`${monthMetrics.winRate.toFixed(0)}%`} />
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const d = new Date();
              setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
            }}
            className="glass-card gap-2 border-0 bg-transparent hover:text-primary"
          >
            <CalendarDays className="h-4 w-4" />
            Today
          </Button>
        </div>
      </div>


      <div key={monthLabel} className="glass-card flex flex-col overflow-hidden p-2 sm:p-3">
        <div className="mb-1.5 grid grid-cols-[repeat(7,minmax(0,1fr))_minmax(0,0.9fr)] gap-1 px-0.5 sm:mb-2 sm:gap-1.5 sm:px-1">
          {DAYS.map((d) => (
            <div
              key={d}
              className="text-center text-[9px] font-semibold uppercase tracking-widest text-muted-foreground sm:text-left sm:text-[10px]"
            >
              <span className="sm:hidden">{d.charAt(0)}</span>
              <span className="hidden sm:inline">{d}</span>
            </div>
          ))}
          <div className="text-center text-[9px] font-semibold uppercase tracking-widest text-primary sm:text-[10px]">
            <span className="sm:hidden">W</span>
            <span className="hidden sm:inline">Week</span>
          </div>
        </div>

        <div className="grid gap-1 sm:gap-1.5">
          {weeks.map((week, wi) => {
            const weekTrades = week.flatMap((c) => byDay.get(dayKey(c.date))?.trades ?? []);
            const weekPnl = weekTrades.reduce((s, t) => s + t.returned, 0);
            const weekWins = weekTrades.filter((t) => t.status === "Win").length;
            const weekClosed = weekTrades.filter((t) => countsInRR(t.status)).length;
            const weekWr = weekClosed ? (weekWins / weekClosed) * 100 : 0;

            return (
              <div
                key={wi}
                className="grid min-h-0 grid-cols-[repeat(7,minmax(0,1fr))_minmax(0,0.9fr)] gap-1 sm:gap-1.5"
              >
                {week.map((c, i) => {
                  const key = dayKey(c.date);
                  const info = byDay.get(key);
                  const inMonth = c.inMonth;
                  const isToday = sameDay(c.date, new Date());
                  const flat = !!info && Math.abs(info.pnl) < 0.005;
                  const positive = !!info && info.pnl > 0;
                  const tone = !info ? "is-empty" : flat ? "has-flat" : positive ? "has-pos" : "has-neg";

                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => info && setOpenDay(c.date)}
                      disabled={!info}
                      style={{ animationDelay: `${(wi * 7 + i) * 12}ms` }}
                      className={`cal-cell cal-pop group relative flex min-h-[76px] min-w-0 flex-col p-2 text-left sm:min-h-[112px] sm:p-3 ${tone} ${
                        inMonth ? "" : "opacity-30"
                      } ${isToday ? "is-today" : ""} ${info ? "cursor-pointer" : "cursor-default"}`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span
                          className={`text-[11px] font-bold tabular-nums sm:text-[12px] ${
                            isToday
                              ? "text-primary"
                              : info
                                ? "text-foreground/85"
                                : "text-muted-foreground/35"
                          }`}
                        >
                          {c.date.getDate()}
                        </span>
                        {isToday && (
                          <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_8px_rgba(var(--theme-ui-rgb),calc(0.9*var(--glow)))]" />
                        )}
                      </div>
                      {info && (
                        <div className="mt-auto min-w-0">
                          <div
                            className={`metric-num truncate text-[13px] font-extrabold leading-none tabular-nums sm:text-[17px] ${
                              flat ? "text-muted-foreground" : positive ? "text-primary" : "text-destructive"
                            }`}
                          >
                            {fmtCompactMoney(info.pnl)}
                          </div>
                          <div className="mt-1.5 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                            <span className="tabular-nums">{info.count}</span>
                            <span className="hidden sm:inline">trade{info.count === 1 ? "" : "s"}</span>
                            <span className="sm:hidden">T</span>
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={weekTrades.length === 0}
                  onClick={() => weekTrades.length && setOpenWeek(wi)}
                  style={{ animationDelay: `${(wi * 7 + 7) * 12}ms` }}
                  className={`week-cell cal-pop flex min-h-[76px] min-w-0 flex-col justify-center gap-1 p-2 pl-3 text-left sm:min-h-[112px] sm:p-3 sm:pl-4 ${
                    weekTrades.length === 0 ? "is-empty cursor-default" : weekPnl >= 0 ? "is-pos cursor-pointer" : "is-neg cursor-pointer"
                  }`}
                  aria-label={weekTrades.length ? `Open week ${wi + 1} recap` : undefined}
                >
                  {weekTrades.length === 0 ? (
                    <span className="text-[10px] font-semibold text-muted-foreground/30">—</span>
                  ) : (
                    <>
                      <span className="text-[8px] font-semibold uppercase tracking-widest text-muted-foreground/70 sm:text-[9px]">
                        Week {wi + 1}
                      </span>
                      <span
                        className={`metric-num truncate text-[13px] font-extrabold leading-none tabular-nums sm:text-[17px] ${
                          weekPnl >= 0 ? "text-primary" : "text-destructive"
                        }`}
                      >
                        {fmtCompactMoney(weekPnl)}
                      </span>
                      <span className="text-[8px] uppercase tracking-wider text-muted-foreground/70 sm:text-[9px]">
                        {weekTrades.length}T · {weekWr.toFixed(0)}% WR
                      </span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>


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
              style={{ boxShadow: "0 0 20px rgba(var(--theme-ui-rgb),calc(0.3*var(--glow)))" }}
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
                    className={`gap-1 border-0 px-2 py-0.5 text-[10px] uppercase tracking-wider ${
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
                <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Wins</div>
              </div>
              <div>
                <div className="metric-num text-2xl font-extrabold tabular-nums text-destructive">
                  {Math.round(animLosses)}
                </div>
                <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Losses</div>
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
                <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Total P&L</div>
              </div>
            </div>
            <div className="mt-3 space-y-1">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-muted-foreground">
                <span>Win Rate</span>
                <span className="tabular-nums text-foreground">{winRate.toFixed(1)}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-background/60">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary to-primary/60 transition-[width] duration-[900ms] ease-out"
                  style={{
                    width: `${revealed ? Math.max(2, winRate) : 0}%`,
                    boxShadow: "0 0 10px rgba(var(--theme-ui-rgb),calc(0.6*var(--glow)))",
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
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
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
          <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${sideColor}`}>
            {side} {trade.ticker}
          </span>
          {trade.confluences?.[0] && (
            <span className="rounded-md border border-border/60 bg-background/60 px-2 py-0.5 text-[10px] text-muted-foreground">
              {trade.confluences[0]}
            </span>
          )}
          {trade.session && (
            <span className="rounded-md border border-border/60 bg-background/60 px-2 py-0.5 text-[10px] text-muted-foreground">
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
              className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary"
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
      ? "border-primary/40 bg-primary/10 shadow-[0_0_18px_-6px_rgba(var(--theme-ui-rgb),calc(0.45*var(--glow)))]"
      : tone === "negative"
        ? "border-destructive/40 bg-destructive/10 shadow-[0_0_18px_-6px_rgba(239,68,68,0.45)]"
        : "glass-card border-0"
    : "glass-card border-0";
  return (
    <div className={`flex items-center gap-2 rounded-md ${filled ? "border" : ""} px-3 py-2 text-sm ${wrap}`}>
      <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}:
      </span>
      <span className={`font-semibold tabular-nums ${c}`}>{value}</span>
    </div>
  );
}


function buildWeeks(cursor: Date) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  const weeks: { date: Date; inMonth: boolean }[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: { date: Date; inMonth: boolean }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + w * 7 + i);
      week.push({ date: d, inMonth: d.getMonth() === cursor.getMonth() });
    }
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
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}
