import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Brain, Flame, Sparkles, ShieldCheck, AlertTriangle, Clock, Tag } from "lucide-react";
import { computeMetrics, computeSessionStats, countsInRR, loadTrades, type Trade } from "@/lib/trades";

export const Route = createFileRoute("/insights")({
  head: () => ({
    meta: [
      { title: "AI Insights — Trade Sentinel" },
      { name: "description", content: "Weekly AI-style performance audit of your trades." },
    ],
  }),
  component: Insights,
});

function Insights() {
  const [trades, setTrades] = useState<Trade[]>([]);
  useEffect(() => {
    setTrades(loadTrades());
    const onStorage = () => setTrades(loadTrades());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const report = useMemo(() => buildReport(trades), [trades]);

  return (
    <div className="relative mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex items-center gap-3">
        <div
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary"
          style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))" }}
        >
          <Brain className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">AI Insights</h1>
          <p className="text-xs text-muted-foreground">
            Weekly audit of your edge, leaks, and risk discipline.
          </p>
        </div>
      </div>

      {trades.length < 3 ? (
        <Card className="border-border/60 bg-card/80 p-8 text-center backdrop-blur">
          <Sparkles className="mx-auto h-8 w-8 text-primary" />
          <h2 className="mt-3 text-lg font-semibold">Not enough data yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Log at least 3 trades to unlock your AI performance audit.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <InsightCard
            icon={<Flame className="h-4 w-4" />}
            kicker="Top Leak"
            title={report.topLeak.title}
            body={report.topLeak.body}
            tone="warn"
          />
          <InsightCard
            icon={<Sparkles className="h-4 w-4" />}
            kicker="Best Asset"
            title={report.bestAsset.title}
            body={report.bestAsset.body}
            tone="accent"
          />
          <InsightCard
            icon={
              report.risk.status === "EXCELLENT" ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <AlertTriangle className="h-4 w-4" />
              )
            }
            kicker="Risk Health Check"
            title={
              <span className="flex items-center gap-2">
                <Badge
                  className={
                    report.risk.status === "EXCELLENT"
                      ? "bg-primary/15 text-primary hover:bg-primary/15"
                      : report.risk.status === "WARNING"
                        ? "bg-destructive/15 text-destructive hover:bg-destructive/15"
                        : "bg-muted text-foreground"
                  }
                >
                  {report.risk.status}
                </Badge>
                <span className="text-base">{report.risk.title}</span>
              </span>
            }
            body={report.risk.body}
            tone={report.risk.status === "EXCELLENT" ? "accent" : "warn"}
          />
          <InsightCard
            icon={<Clock className="h-4 w-4" />}
            kicker="Session Edge"
            title={report.session.title}
            body={report.session.body}
            tone="accent"
          />
          <InsightCard
            icon={<Tag className="h-4 w-4" />}
            kicker="Psychology Pattern"
            title={report.psych.title}
            body={report.psych.body}
            tone={report.psych.tone}
          />
          <InsightCard
            icon={<Brain className="h-4 w-4" />}
            kicker="Coach Summary"
            title={report.summary.title}
            body={report.summary.body}
          />
        </div>
      )}
    </div>
  );
}

function InsightCard({
  icon,
  kicker,
  title,
  body,
  tone = "default",
}: {
  icon: React.ReactNode;
  kicker: string;
  title: React.ReactNode;
  body: React.ReactNode;
  tone?: "default" | "accent" | "warn";
}) {
  const ring =
    tone === "accent"
      ? "border-primary/30"
      : tone === "warn"
        ? "border-destructive/30"
        : "border-border/60";
  return (
    <Card className={`relative overflow-hidden ${ring} bg-card/80 p-6 backdrop-blur`}>
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        <span className="text-primary">{icon}</span>
        {kicker}
      </div>
      <div className="mt-2 text-base font-semibold tracking-tight">{title}</div>
      <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</div>
    </Card>
  );
}

function buildReport(trades: Trade[]) {
  const m = computeMetrics(trades);

  // Top leak — emotion with worst WR
  const byEmotion = new Map<string, { w: number; l: number }>();
  for (const t of trades) {
    if (!t.emotion || !countsInRR(t.status)) continue;
    const e = byEmotion.get(t.emotion) ?? { w: 0, l: 0 };
    if (t.status === "Win") e.w++;
    else e.l++;
    byEmotion.set(t.emotion, e);
  }
  type Leak = { tag: string; wr: number; total: number };
  const leaks: Leak[] = [];
  byEmotion.forEach((v, k) => {
    const total = v.w + v.l;
    if (total < 2) return;
    leaks.push({ tag: k, wr: (v.w / total) * 100, total });
  });
  const leakRef: Leak | null =
    leaks.sort((a, b) => a.wr - b.wr)[0] ?? null;
  const baselineWR = m.winRate;
  const topLeak = leakRef
    ? {
        title: `Trading on "${leakRef.tag}" drags performance`,
        body: `Your Win Rate drops to ${leakRef.wr.toFixed(0)}% on ${leakRef.tag} entries (vs. ${baselineWR.toFixed(0)}% baseline) across ${leakRef.total} trades. Flag these setups and skip them.`,
      }
    : {
        title: "No dominant emotional leak detected",
        body: "Tag more trades with emotional state to surface behavioral patterns.",
      };

  // Best asset
  const byTicker = new Map<string, { trades: Trade[]; rr: number[] }>();
  for (const t of trades) {
    const v = byTicker.get(t.ticker) ?? { trades: [], rr: [] };
    v.trades.push(t);
    if (t.risked > 0 && countsInRR(t.status)) v.rr.push(t.returned / t.risked);
    byTicker.set(t.ticker, v);
  }
  type Best = { ticker: string; avgRR: number; count: number };
  const bests: Best[] = [];
  byTicker.forEach((v, k) => {
    if (!v.rr.length) return;
    const avg = v.rr.reduce((a, b) => a + b, 0) / v.rr.length;
    bests.push({ ticker: k, avgRR: avg, count: v.trades.length });
  });
  const bestRef: Best | null = bests.sort((a, b) => b.avgRR - a.avgRR)[0] ?? null;
  const bestAsset = bestRef
    ? {
        title: `${bestRef.ticker} captures your sharpest R:R`,
        body: `Across ${bestRef.count} executions, ${bestRef.ticker} returns an average ${bestRef.avgRR.toFixed(2)}R — your highest-conviction instrument. Lean into it.`,
      }
    : {
        title: "Insufficient ticker variety",
        body: "Trade multiple instruments to surface your strongest playbook.",
      };

  // Risk health
  const losses = trades.filter((t) => t.status === "Loss");
  const avgLoss = losses.length
    ? losses.reduce((s, t) => s + Math.abs(t.returned), 0) / losses.length
    : 0;
  const worstLoss = Math.abs(m.maxLoss);
  const drift = avgLoss > 0 ? worstLoss / avgLoss : 1;
  const overRisked = losses.filter((t) => Math.abs(t.returned) > t.risked * 1.05).length;

  let status: "EXCELLENT" | "STABLE" | "WARNING" = "EXCELLENT";
  if (overRisked > 0 || drift > 2.5) status = "WARNING";
  else if (drift > 1.6) status = "STABLE";

  const risk = {
    status,
    title:
      status === "EXCELLENT"
        ? "Losses are tight and consistent"
        : status === "STABLE"
          ? "Losses show mild expansion"
          : "Losses are expanding beyond plan",
    body:
      status === "EXCELLENT"
        ? `Worst loss ($${worstLoss.toFixed(2)}) is ${drift.toFixed(2)}× your average — within a healthy band. Keep enforcing stops.`
        : status === "STABLE"
          ? `Your worst loss is ${drift.toFixed(2)}× the average. Watch for creep; re-anchor stops to plan.`
          : `${overRisked} loss${overRisked === 1 ? "" : "es"} exceeded the risk budget. Cut size and review stop placement immediately.`,
  };

  // Session analysis
  const sessions = computeSessionStats(trades).filter((s) => s.count >= 2);
  let session: { title: string; body: string };
  if (sessions.length === 0) {
    session = {
      title: "Tag your trades with a Session",
      body: "Set a Trading Session on each trade to unlock time-of-day edge analysis.",
    };
  } else {
    const best = [...sessions].sort((a, b) => b.winRate - a.winRate)[0];
    const worst = [...sessions].sort((a, b) => a.winRate - b.winRate)[0];
    const delta = best.winRate - baselineWR;
    session = {
      title: `${best.session} session is your sharpest window`,
      body:
        sessions.length > 1
          ? `Your WR climbs to ${best.winRate.toFixed(0)}% during ${best.session} (${delta >= 0 ? "+" : ""}${delta.toFixed(0)} pts vs. baseline) but drops to ${worst.winRate.toFixed(0)}% during ${worst.session}. Concentrate size in ${best.session}; trim or skip ${worst.session}.`
          : `Across ${best.count} trades, ${best.session} runs at ${best.winRate.toFixed(0)}% WR (${best.netPnL >= 0 ? "+" : ""}$${best.netPnL.toFixed(2)} net). Diversify sessions to surface comparative edge.`,
    };
  }

  // Psychology tag analysis
  const tagStats = new Map<string, { w: number; l: number; pnl: number }>();
  for (const t of trades) {
    if (!t.psychTags || !countsInRR(t.status)) continue;
    for (const tag of t.psychTags) {
      const v = tagStats.get(tag) ?? { w: 0, l: 0, pnl: 0 };
      if (t.status === "Win") v.w++; else v.l++;
      v.pnl += t.returned;
      tagStats.set(tag, v);
    }
  }
  type TagRow = { tag: string; wr: number; total: number; pnl: number };
  const tagRows: TagRow[] = [];
  tagStats.forEach((v, tag) => {
    const total = v.w + v.l;
    if (total >= 2) tagRows.push({ tag, wr: (v.w / total) * 100, total, pnl: v.pnl });
  });
  let psych: { title: string; body: string; tone: "default" | "accent" | "warn" };
  if (tagRows.length === 0) {
    psych = {
      title: "Tag trades with psychology",
      body: "Apply tags like #FOMO, #Greed, #RevengeTrade and #Disciplined on every trade to surface behavioral leaks.",
      tone: "default",
    };
  } else {
    const worst = [...tagRows].sort((a, b) => a.wr - b.wr)[0];
    const bestTag = [...tagRows].sort((a, b) => b.wr - a.wr)[0];
    const dropPct = baselineWR - worst.wr;
    psych = {
      title: `${worst.tag} trades bleed your edge`,
      body: `Win rate collapses to ${worst.wr.toFixed(0)}% on ${worst.tag} entries (-${Math.max(0, dropPct).toFixed(0)} pts vs. baseline, ${worst.pnl >= 0 ? "+" : ""}$${worst.pnl.toFixed(2)} net). In contrast, ${bestTag.tag} runs at ${bestTag.wr.toFixed(0)}% WR. Filter out ${worst.tag} setups before clicking.`,
      tone: worst.wr < baselineWR ? "warn" : "accent",
    };
  }

  // Summary
  const summary = {
    title: `${baselineWR.toFixed(0)}% WR · ${m.avgRR.toFixed(2)}R avg · ${m.netPnL >= 0 ? "+" : ""}$${m.netPnL.toFixed(2)} net`,
    body:
      m.netPnL >= 0
        ? "You're net positive. Protect the edge — sizing discipline compounds faster than new setups."
        : "Net negative. Tighten setup criteria and pause discretionary entries until R:R stabilizes above 1.5R.",
  };

  return { topLeak, bestAsset, risk, session, psych, summary };
}
