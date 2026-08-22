import { useMemo, useRef, useState } from "react";
import { toPng } from "html-to-image";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Copy, Download, FileText, Loader2 } from "lucide-react";
import { computeMetrics, type Trade } from "@/lib/trades";
import { fmtMoney } from "@/lib/format";
import { getSession } from "@/lib/auth";
import {
  computeDayStreak,
  loadDisciplineSettings,
  loadReviews,
  loadRules,
} from "@/lib/discipline";
import { RecapCard, type RecapStats } from "./RecapCard";

type Period = "this-week" | "last-week" | "this-month";

const PERIODS: Array<{ id: Period; label: string }> = [
  { id: "this-week", label: "This week" },
  { id: "last-week", label: "Last week" },
  { id: "this-month", label: "This month" },
];

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function periodRange(period: Period): { from: Date; to: Date; label: string; periodLabel: string } {
  const now = new Date();
  if (period === "this-month") {
    const from = new Date(now.getFullYear(), now.getMonth(), 1);
    const to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    return {
      from,
      to,
      label: from.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
      periodLabel: "Monthly",
    };
  }
  const weekStart = startOfDay(now);
  weekStart.setDate(now.getDate() - now.getDay());
  const from = new Date(weekStart);
  if (period === "last-week") from.setDate(from.getDate() - 7);
  const to = new Date(from);
  to.setDate(from.getDate() + 6);
  to.setHours(23, 59, 59, 999);
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return { from, to, label: `${fmt(from)} – ${fmt(to)}`, periodLabel: "Weekly" };
}

function buildStats(trades: Trade[], period: Period): RecapStats {
  const { from, to, label, periodLabel } = periodRange(period);
  const scoped = trades.filter((t) => {
    const d = new Date(t.datetime);
    return !Number.isNaN(d.getTime()) && d >= from && d <= to;
  });
  const m = computeMetrics(scoped);

  // Daily buckets across the range (weeks → 7 days, month → weeks).
  const byDay = new Map<string, number>();
  for (const t of scoped) {
    const d = new Date(t.datetime);
    const key = startOfDay(d).toISOString().slice(0, 10);
    byDay.set(key, (byDay.get(key) ?? 0) + t.returned);
  }

  let bars: Array<{ label: string; value: number }> = [];
  if (periodLabel === "Weekly") {
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(from);
      d.setDate(from.getDate() + i);
      const key = startOfDay(d).toISOString().slice(0, 10);
      bars.push({
        label: d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 3),
        value: byDay.get(key) ?? 0,
      });
    }
  } else {
    const weeks = new Map<number, number>();
    for (const t of scoped) {
      const d = new Date(t.datetime);
      const w = Math.floor((d.getDate() - 1) / 7);
      weeks.set(w, (weeks.get(w) ?? 0) + t.returned);
    }
    bars = Array.from({ length: 5 }, (_, i) => ({ label: `W${i + 1}`, value: weeks.get(i) ?? 0 }))
      .filter((b, i) => i < 4 || b.value !== 0);
  }

  let bestDayLabel = "—";
  let bestDayPnl = 0;
  for (const [key, value] of byDay) {
    if (value > bestDayPnl || bestDayLabel === "—") {
      if (value >= bestDayPnl || bestDayLabel === "—") {
        bestDayPnl = value;
        bestDayLabel = new Date(`${key}T12:00:00`).toLocaleDateString(undefined, {
          weekday: "short",
          day: "numeric",
        });
      }
    }
  }

  const { strictMode } = loadDisciplineSettings();
  const dayStreak = computeDayStreak(trades, loadReviews(), loadRules(), strictMode).current;

  return {
    periodLabel,
    rangeLabel: label,
    netPnl: m.netPnL,
    winRate: m.winRate,
    trades: m.total,
    wins: m.wins,
    losses: m.losses,
    avgRR: m.avgRR,
    bestDayLabel,
    bestDayPnl,
    dayStreak,
    bars,
  };
}

interface Props {
  trades: Trade[];
  open: boolean;
  onClose: () => void;
}

export function RecapShareDialog({ trades, open, onClose }: Props) {
  const [period, setPeriod] = useState<Period>("this-week");
  const [busy, setBusy] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const stats = useMemo(() => buildStats(trades, period), [trades, period]);

  const sess = getSession();
  const username = sess?.fullName || "Trader";

  const capture = async () => {
    if (!cardRef.current) return null;
    return toPng(cardRef.current, {
      pixelRatio: 2,
      cacheBust: true,
      backgroundColor: "#050708",
      width: 1080,
      height: 1350,
    });
  };

  const fileBase = `tradesentinel-${stats.periodLabel.toLowerCase()}-recap-${Date.now()}`;

  const handleDownload = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const url = await capture();
      if (!url) throw new Error("no image");
      const a = document.createElement("a");
      a.href = url;
      a.download = `${fileBase}.png`;
      a.click();
      toast.success("Recap card downloaded");
    } catch (e) {
      console.error(e);
      toast.error("Couldn't generate the recap image");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyImage = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const url = await capture();
      if (!url) throw new Error("no image");
      const blob = await (await fetch(url)).blob();
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success("Copied!", { description: "Paste it into X or Discord." });
      } catch {
        const a = document.createElement("a");
        a.href = url;
        a.download = `${fileBase}.png`;
        a.click();
        toast.success("Downloaded recap card");
      }
    } catch (e) {
      console.error(e);
      toast.error("Couldn't copy the recap image");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyMarkdown = async () => {
    const lines = [
      `**${stats.periodLabel} recap — ${stats.rangeLabel}**`,
      `\`Net P&L\` ${fmtMoney(stats.netPnl)}`,
      `\`Win rate\` ${stats.winRate.toFixed(0)}% (${stats.wins}W / ${stats.losses}L)`,
      `\`Avg R\` ${stats.avgRR >= 0 ? "+" : ""}${stats.avgRR.toFixed(2)}R`,
      `\`Best day\` ${stats.bestDayLabel} ${fmtMoney(stats.bestDayPnl)}`,
      `\`Discipline\` ${stats.dayStreak} day${stats.dayStreak === 1 ? "" : "s"} following risk rules`,
      `— tracked with tradesentinel.co`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("Snippet copied");
    } catch {
      toast.error("Clipboard blocked by your browser");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92vh] w-[min(96vw,720px)] max-w-none flex-col overflow-hidden border-border/60 bg-card/95 p-0 backdrop-blur-xl sm:rounded-2xl">
        <DialogHeader className="shrink-0 border-b border-border/60 px-5 py-4">
          <DialogTitle className="text-base font-bold tracking-tight">Recap card</DialogTitle>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="mb-4 flex flex-wrap gap-2">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                aria-pressed={period === p.id}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                  period === p.id
                    ? "border-primary/50 bg-primary/15 text-primary"
                    : "border-border/60 bg-card/50 text-muted-foreground hover:text-foreground"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex justify-center">
            <div
              className="overflow-hidden rounded-xl border border-border/60"
              style={{ width: 340, height: 425 }}
            >
              <div style={{ transform: "scale(0.3148)", transformOrigin: "top left" }}>
                <RecapCard
                  ref={cardRef}
                  displayName={username.toUpperCase()}
                  handle={username.toLowerCase().replace(/\s+/g, "")}
                  {...stats}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="shrink-0 border-t border-border/60 px-5 py-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Button onClick={handleCopyImage} disabled={busy} className="bg-primary text-primary-foreground">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" data-loading /> : <Copy className="h-4 w-4" />}
              Copy image
            </Button>
            <Button variant="outline" onClick={handleDownload} disabled={busy} className="border-primary/30 text-primary">
              <Download className="h-4 w-4" /> Download PNG
            </Button>
            <Button variant="ghost" onClick={handleCopyMarkdown}>
              <FileText className="h-4 w-4" /> Copy snippet
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
