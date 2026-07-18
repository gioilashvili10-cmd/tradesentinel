import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { History, Plus, Trash2 } from "lucide-react";
import { loadBacktests, saveBacktests, type BacktestSession } from "@/lib/backtests";

export const Route = createFileRoute("/backtest")({
  head: () => ({
    meta: [
      { title: "Backtest — Trade Sentinel" },
      {
        name: "description",
        content: "Log weekend replay sessions, strategies tested, and key lessons learned.",
      },
    ],
  }),
  component: BacktestPage,
});

function dateFmt(s: string) {
  return new Date(s).toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function BacktestPage() {
  const [sessions, setSessions] = useState<BacktestSession[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [strategy, setStrategy] = useState("");
  const [totalTrades, setTotalTrades] = useState("");
  const [winRate, setWinRate] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    setSessions(loadBacktests());
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (hydrated) saveBacktests(sessions);
  }, [sessions, hydrated]);

  const sorted = useMemo(
    () => [...sessions].sort((a, b) => b.datetime.localeCompare(a.datetime)),
    [sessions],
  );

  const aggregate = useMemo(() => {
    const total = sessions.reduce((s, x) => s + x.totalTrades, 0);
    const wr =
      sessions.length === 0
        ? 0
        : sessions.reduce((s, x) => s + x.winRate * x.totalTrades, 0) / Math.max(1, total);
    return { sessionCount: sessions.length, total, wr };
  }, [sessions]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = parseInt(totalTrades, 10);
    const wr = parseFloat(winRate);
    if (!strategy.trim()) return toast.error("Strategy is required");
    if (!Number.isFinite(t) || t <= 0) return toast.error("Enter total replay trades");
    if (!Number.isFinite(wr) || wr < 0 || wr > 100) return toast.error("Win rate must be 0-100");

    setSessions((prev) => [
      {
        id: crypto.randomUUID(),
        datetime: new Date().toISOString(),
        strategy: strategy.trim(),
        totalTrades: t,
        winRate: wr,
        notes: notes.trim() || undefined,
      },
      ...prev,
    ]);
    setStrategy("");
    setTotalTrades("");
    setWinRate("");
    setNotes("");
    toast.success("Session logged");
  }

  return (
    <div className="relative">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-50"
        style={{
          background:
            "radial-gradient(ellipse 60% 60% at 50% 0%, rgba(var(--theme-ui-rgb),0.10), transparent 70%)",
        }}
      />
      <div className="relative mx-auto max-w-5xl px-6 py-10">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md border border-primary/40 bg-primary/10 text-primary">
            <History className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Backtest</h1>
            <p className="text-xs text-muted-foreground">
              Weekend reps. Replay logs. Lessons that compound.
            </p>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-3 gap-3">
          <Card className="border-border/60 bg-card/70 p-4 backdrop-blur">
            <div className="text-[11px] uppercase tracking-widest text-muted-foreground">
              Sessions
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {aggregate.sessionCount}
            </div>
          </Card>
          <Card className="border-border/60 bg-card/70 p-4 backdrop-blur">
            <div className="text-[11px] uppercase tracking-widest text-muted-foreground">
              Replay Trades
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {aggregate.total}
            </div>
          </Card>
          <Card className="border-border/60 bg-card/70 p-4 backdrop-blur">
            <div className="text-[11px] uppercase tracking-widest text-muted-foreground">
              Weighted WR
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-primary">
              {aggregate.wr.toFixed(1)}%
            </div>
          </Card>
        </div>

        <Card className="border-border/60 bg-card/80 p-6 backdrop-blur">
          <h2 className="mb-5 text-base font-semibold">Log Replay Session</h2>
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="strategy">Strategy Tested</Label>
              <Input
                id="strategy"
                placeholder="e.g. NY Open Liquidity Sweep"
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
                maxLength={80}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="total">Total Replay Trades</Label>
              <Input
                id="total"
                type="number"
                inputMode="numeric"
                min="1"
                placeholder="20"
                value={totalTrades}
                onChange={(e) => setTotalTrades(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="wr">Win Rate (%)</Label>
              <Input
                id="wr"
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="0.1"
                placeholder="62.5"
                value={winRate}
                onChange={(e) => setWinRate(e.target.value)}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="notes">Key Takeaways / Lessons</Label>
              <Textarea
                id="notes"
                rows={3}
                maxLength={600}
                placeholder="What worked, what failed, what to refine..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" className="w-full gap-2 font-semibold">
                <Plus className="h-4 w-4" /> Save Session
              </Button>
            </div>
          </form>
        </Card>

        <div className="mt-10 mb-3 flex items-baseline justify-between">
          <h2 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
            Session History
          </h2>
          <span className="text-xs text-muted-foreground">
            {sorted.length} session{sorted.length === 1 ? "" : "s"}
          </span>
        </div>

        {sorted.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border/60 bg-card/40 py-16 text-center text-sm text-muted-foreground">
            No replay sessions logged yet.
          </div>
        ) : (
          <div className="space-y-3">
            {sorted.map((s) => (
              <Card
                key={s.id}
                className="group border-border/60 bg-card/60 p-5 backdrop-blur transition-colors hover:border-primary/40"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-widest text-muted-foreground">
                      {dateFmt(s.datetime)}
                    </div>
                    <div className="mt-1 text-base font-semibold tracking-tight">
                      {s.strategy}
                    </div>
                  </div>
                  <div className="flex items-center gap-5 text-right">
                    <div>
                      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
                        Trades
                      </div>
                      <div className="font-mono text-base font-semibold tabular-nums">
                        {s.totalTrades}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
                        Win Rate
                      </div>
                      <div className="font-mono text-base font-semibold tabular-nums text-primary">
                        {s.winRate.toFixed(1)}%
                      </div>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() =>
                        setSessions((prev) => prev.filter((x) => x.id !== s.id))
                      }
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      aria-label="Delete session"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                {s.notes && (
                  <div className="mt-3 rounded-md border border-border/40 bg-muted/20 p-3 text-xs leading-relaxed text-muted-foreground">
                    {s.notes}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
