import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CalendarDays, ChevronLeft, ChevronRight, LineChart } from "lucide-react";
import { computeMetrics, loadTrades, type Trade } from "@/lib/trades";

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

  useEffect(() => {
    setTrades(loadTrades());
    const sync = () => setTrades(loadTrades());
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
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
    const map = new Map<string, { pnl: number; count: number }>();
    for (const t of monthTrades) {
      const d = new Date(t.datetime);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const v = map.get(key) ?? { pnl: 0, count: 0 };
      v.pnl += t.returned;
      v.count += 1;
      map.set(key, v);
    }
    return map;
  }, [monthTrades]);

  const cells = useMemo(() => buildCells(cursor), [cursor]);

  return (
    <div className="relative mx-auto max-w-7xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="icon"
            onClick={() =>
              setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))
            }
            className="border-border/60"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary shadow-[0_0_24px_oklch(0.85_0.22_145/0.25)]">
            <CalendarDays className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{monthLabel}</h1>
          <Button
            variant="outline"
            size="icon"
            onClick={() =>
              setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))
            }
            className="border-border/60"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            className="gap-2 border-border/60"
          >
            <CalendarDays className="h-4 w-4" />
            Today
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden border-border/60 bg-card/80 p-4 backdrop-blur">
        <div className="mb-2 grid grid-cols-7 gap-2 px-1">
          {DAYS.map((d) => (
            <div
              key={d}
              className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground"
            >
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-2">
          {cells.map((c, i) => {
            const key = `${c.date.getFullYear()}-${c.date.getMonth()}-${c.date.getDate()}`;
            const info = byDay.get(key);
            const inMonth = c.inMonth;
            const isToday = sameDay(c.date, new Date());
            const positive = info && info.pnl >= 0;
            const bg = !info
              ? "bg-background/40"
              : positive
                ? "bg-primary/10 border-primary/30"
                : "bg-destructive/10 border-destructive/30";

            return (
              <div
                key={i}
                className={`relative aspect-square rounded-lg border border-border/60 p-2 transition-colors ${bg} ${
                  inMonth ? "" : "opacity-35"
                } ${isToday ? "ring-1 ring-primary/60" : ""}`}
              >
                <div className="flex items-start justify-between">
                  <span
                    className={`text-sm font-semibold tabular-nums ${
                      isToday ? "text-primary" : "text-foreground"
                    }`}
                  >
                    {c.date.getDate()}
                  </span>
                  {info && (
                    <LineChart
                      className={`h-3.5 w-3.5 ${
                        positive ? "text-primary" : "text-destructive"
                      }`}
                    />
                  )}
                </div>
                {info ? (
                  <div className="absolute inset-x-2 bottom-2">
                    <div
                      className={`truncate text-sm font-semibold tabular-nums ${
                        positive ? "text-primary" : "text-destructive"
                      }`}
                    >
                      {fmtMoney(info.pnl)}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {info.count} trade{info.count === 1 ? "" : "s"}
                    </div>
                  </div>
                ) : (
                  <div className="absolute inset-x-2 bottom-2 text-xs text-muted-foreground/40">
                    —
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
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
      ? "border-primary/40 bg-primary/15"
      : tone === "negative"
        ? "border-destructive/40 bg-destructive/15"
        : "border-border/60 bg-background/60"
    : "border-border/60 bg-background/60";
  return (
    <div className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${wrap}`}>
      <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}:
      </span>
      <span className={`font-semibold tabular-nums ${c}`}>{value}</span>
    </div>
  );
}

function buildCells(cursor: Date) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  const cells: { date: Date; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    cells.push({ date: d, inMonth: d.getMonth() === cursor.getMonth() });
  }
  return cells;
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function fmtMoney(n: number) {
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}
